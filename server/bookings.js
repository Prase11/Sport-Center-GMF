import { randomInt } from 'node:crypto'
import { audit } from './audit.js'
import { closureAt, loadClosures } from './availability.js'
import { uniqueViolation } from './db.js'
import { AppError, invalid, notFound } from './errors.js'
import { ensureQuota } from './quota.js'
import { bookingTimes, windowOpenAt } from './rules.js'
import { getSettings } from './settings.js'
import { isDate } from './time.js'

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ' // tanpa 0/O dan 1/I
const newCode = () => 'GSC-' + Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')

export const BOOKING_SELECT = `
  select b.id, b.code, b.employee_id, b.department_id, b.court_id, b.month, b.usage_date::text as date,
         b.start_hour, b.end_hour, b.sport, b.starts_at, b.ends_at, b.cancel_until, b.checkin_from, b.checkin_to,
         b.status, b.uses_entitlement, b.created_at, b.closed_at, b.close_reason, b.replaced_by,
         b.flag_note, b.flagged_by, b.reviewed_by, b.reviewed_at, b.review_reason,
         e.full_name as employee_name, e.nik, d.code as department, c.name as court, c.short_name as court_short,
         k.verified_at, k.verified_by, k.attendee_type, k.attendee_name, k.late
    from bookings b
    join employees e on e.id = b.employee_id
    join departments d on d.id = b.department_id
    join courts c on c.id = b.court_id
    left join checkins k on k.booking_id = b.id`

export const getBooking = (q, id) => q.one(`${BOOKING_SELECT} where b.id = $1`, [id])

const sportsOf = (text) => text.split(',').map((x) => x.trim()).filter(Boolean)

const slotTaken = () => new AppError('SLOT_TAKEN', 'Slot baru saja diambil. Pilih slot lain.')
const limitReached = () =>
  new AppError('LIMIT_REACHED', 'Jatah booking bulan ini sudah dipakai. Setiap pegawai hanya bisa booking 1 kali per bulan.')

function translate(err) {
  const name = uniqueViolation(err)
  if (name?.includes('one_active_booking_per_slot')) return slotTaken()
  if (name?.includes('one_entitlement_per_month')) return limitReached()
  return err
}
const inTx = (ctx, fn) => ctx.db.tx(fn).catch((err) => { throw translate(err) })

/** Seluruh pemeriksaan dan penyimpanan satu booking. Wajib dipanggil di dalam transaksi. */
async function insertBooking(q, ctx, { employeeId, courtId, date, startHour, slots, sport }) {
  if (!isDate(date)) throw invalid('Tanggal tidak valid')
  if (![courtId, startHour, slots].every(Number.isInteger) || slots < 1) throw invalid('Pilihan slot tidak valid')
  const s = await getSettings(q)
  const month = date.slice(0, 7)
  const endHour = startHour + slots

  if (slots > s.maxSlots) throw new AppError('TOO_LONG', `Maksimal ${s.maxSlots} jam berurutan per booking.`)
  if (startHour < s.operatingStart || endHour > s.operatingEnd)
    throw new AppError('OUT_OF_HOURS', 'Jam di luar jam operasional GSC.')

  // Mengunci baris pegawai membuat dua permintaan dari orang yang sama berjalan bergantian.
  const employee = await q.one(
    `select id, department_id, employment_status from employees where id = $1 for update`, [employeeId])
  if (!employee || employee.employment_status !== 'active')
    throw new AppError('EMPLOYEE_INACTIVE', 'Data pegawai tidak aktif.')

  const now = ctx.clock.now()
  const times = bookingTimes(date, startHour, slots, s)
  if (now >= times.startsAt) throw new AppError('PAST', 'Waktu slot ini sudah lewat.')
  if (now < windowOpenAt(date, s)) throw new AppError('NOT_OPEN', 'Window booking untuk tanggal ini belum dibuka.')

  const frozen = await q.one(
    `select 1 as x from restrictions where employee_id = $1 and month = $2 and status = 'active'`, [employeeId, month])
  if (frozen) throw new AppError('FROZEN', 'Hak booking Anda dibekukan untuk bulan ini karena No-Show.')
  if (await q.one(`select 1 as x from bookings where employee_id = $1 and month = $2 and uses_entitlement`, [employeeId, month]))
    throw limitReached()

  const court = await q.one(`select id, active, sports from courts where id = $1 for share`, [courtId])
  if (!court?.active) throw new AppError('COURT_INACTIVE', 'Lapangan tidak tersedia.')
  // Lapangan dengan satu olahraga tidak perlu dipilih.
  const sports = sportsOf(court.sports)
  const chosen = sport || (sports.length === 1 ? sports[0] : '')
  if (sports.length && !sports.includes(chosen))
    throw new AppError('SPORT', `Pilih olahraga yang tersedia: ${sports.join(', ')}.`)
  const closures = await loadClosures(q, date, date)
  for (let h = startHour; h < endHour; h++) {
    const closed = closureAt(closures, courtId, date, h)
    if (closed?.type === 'community') throw new AppError('COMMUNITY', `Slot ini dipakai jadwal tetap ${closed.label}.`)
    if (closed) throw new AppError('BLOCKED', 'Slot ini sedang ditutup oleh admin.')
  }
  const taken = await q.one(
    `select 1 as x from booking_slots
      where active and court_id = $1 and usage_date = $2::date and hour >= $3 and hour < $4 limit 1`,
    [courtId, date, startHour, endHour])
  if (taken) throw slotTaken()

  await ensureQuota(q, month, s, ctx)
  const quota = await q.one(
    `update department_quotas set consumed = consumed + $3
      where month = $1 and department_id = $2 and consumed + $3 <= allocated returning consumed`,
    [month, employee.department_id, slots])
  if (!quota) {
    const left = await q.one(
      `select allocated - consumed as n from department_quotas where month = $1 and department_id = $2`,
      [month, employee.department_id])
    throw new AppError('QUOTA_EMPTY', left?.n
      ? `Sisa kuota dinas Anda tinggal ${left.n} slot, tidak cukup untuk ${slots} slot.`
      : 'Kuota dinas Anda bulan ini sudah habis.')
  }

  let code
  do code = newCode(); while (await q.one(`select 1 as x from bookings where code = $1`, [code]))
  const { id } = await q.one(
    `insert into bookings (code, employee_id, department_id, court_id, month, usage_date, start_hour, end_hour,
       starts_at, ends_at, cancel_until, checkin_from, checkin_to, status, created_at, sport)
     values ($1,$2,$3,$4,$5,$6::date,$7,$8,$9,$10,$11,$12,$13,'confirmed',$14,$15) returning id`,
    [code, employeeId, employee.department_id, courtId, month, date, startHour, endHour,
      times.startsAt, times.endsAt, times.cancelUntil, times.checkinFrom, times.checkinTo, now, chosen])
  for (let h = startHour; h < endHour; h++)
    await q.query(`insert into booking_slots (booking_id, court_id, usage_date, hour) values ($1,$2,$3::date,$4)`,
      [id, courtId, date, h])
  await audit(q, ctx, 'booking.create', 'booking', code, null, { courtId, date, startHour, endHour, sport: chosen })
  return getBooking(q, id)
}

/** Melepas slot, kuota dinas, dan jatah pegawai. Wajib dipanggil di dalam transaksi. */
export async function releaseBooking(q, ctx, booking, status, reason) {
  await q.query(`update booking_slots set active = false where booking_id = $1`, [booking.id])
  await q.query(`update department_quotas set consumed = consumed - $3 where month = $1 and department_id = $2`,
    [booking.month, booking.department_id, booking.end_hour - booking.start_hour])
  await q.query(
    `update bookings set status = $2, uses_entitlement = false, closed_at = $3, close_reason = $4 where id = $1`,
    [booking.id, status, ctx.clock.now(), reason])
  await audit(q, ctx, `booking.${status}`, 'booking', booking.code, { status: booking.status }, { status, reason })
}

async function ownCancellable(q, ctx, bookingId, employeeId) {
  await q.query(`select id from bookings where id = $1 for update`, [bookingId])
  const b = await getBooking(q, bookingId)
  if (!b || b.employee_id !== employeeId) throw notFound('Booking tidak ditemukan')
  if (b.status !== 'confirmed') throw new AppError('NOT_ACTIVE', 'Booking ini sudah tidak aktif.')
  if (ctx.clock.now() > b.cancel_until)
    throw new AppError('DEADLINE', 'Batas pembatalan sudah lewat. Hubungi Admin GSC bila ada keadaan darurat.')
  return b
}

export const createBooking = (ctx, input) => inTx(ctx, (q) => insertBooking(q, ctx, input))

export const cancelBooking = (ctx, { bookingId, employeeId }) => inTx(ctx, async (q) => {
  const b = await ownCancellable(q, ctx, bookingId, employeeId)
  await releaseBooking(q, ctx, b, 'cancelled_user', 'Dibatalkan pegawai')
  return getBooking(q, bookingId)
})

export const rescheduleBooking = (ctx, { bookingId, employeeId, ...next }) => inTx(ctx, async (q) => {
  const old = await ownCancellable(q, ctx, bookingId, employeeId)
  if (!isDate(next.date)) throw invalid('Tanggal tidak valid')
  if (next.date.slice(0, 7) !== old.month)
    throw new AppError('OTHER_MONTH', 'Jadwal pengganti harus di bulan yang sama.')
  await releaseBooking(q, ctx, old, 'cancelled_user', 'Dipindah jadwal')
  const fresh = await insertBooking(q, ctx, { employeeId, ...next })
  await q.query(`update bookings set replaced_by = $2 where id = $1`, [old.id, fresh.id])
  return fresh
})

export const adminCancelBooking = (ctx, { bookingId, reason }) => inTx(ctx, async (q) => {
  if (!String(reason ?? '').trim()) throw invalid('Alasan wajib diisi')
  await q.query(`select id from bookings where id = $1 for update`, [bookingId])
  const b = await getBooking(q, bookingId)
  if (!b) throw notFound('Booking tidak ditemukan')
  if (b.status !== 'confirmed')
    throw new AppError('NOT_ACTIVE', 'Hanya booking yang belum check-in yang bisa dibatalkan.')
  await releaseBooking(q, ctx, b, 'cancelled_admin', reason.trim())
  return getBooking(q, bookingId)
})
