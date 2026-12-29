import { audit } from './audit.js'
import { getBooking } from './bookings.js'
import { AppError, invalid } from './errors.js'
import { wibParts } from './time.js'

const hm = (d) => {
  const p = wibParts(d)
  return `${String(p.hour).padStart(2, '0')}.${String(p.minute).padStart(2, '0')}`
}

/** Booking yang melewati batas check-in masuk antrean pemeriksaan. Tidak menjatuhkan sanksi. */
export const sweep = (ctx) => ctx.db.tx(async (q) => {
  const rows = await q.query(
    `update bookings set status = 'review' where status = 'confirmed' and checkin_to < $1 returning code`,
    [ctx.clock.now()])
  for (const { code } of rows)
    await audit(q, { ...ctx, actor: 'Sistem' }, 'booking.review', 'booking', code, { status: 'confirmed' }, { status: 'review' })
  return rows.length
})

export function normalizeCode(raw) {
  const text = String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  return `GSC-${text.replace(/^GSC/, '').slice(0, 12)}`
}

/** Menolak dengan pesan jelas, tanpa membocorkan data booking hari lain. */
async function findForCheckin(q, ctx, rawCode) {
  const code = normalizeCode(rawCode)
  const row = await q.one(`select id from bookings where code = $1 for update`, [code])
  if (!row) throw new AppError('CODE_UNKNOWN', `Kode ${code} tidak ditemukan. Periksa lagi kodenya.`, 404)
  const b = await getBooking(q, row.id)
  const now = ctx.clock.now()
  if (b.status.startsWith('cancelled')) throw new AppError('CANCELLED', `Booking ${code} sudah dibatalkan.`)
  if (b.date !== wibParts(now).date) throw new AppError('OTHER_DAY', `Booking ${code} bukan untuk hari ini.`)
  if (b.status === 'checked_in') throw new AppError('ALREADY', `Kode ${code} sudah dipakai check-in pukul ${hm(b.verified_at)}.`)
  const range = `${hm(b.checkin_from)}–${hm(b.checkin_to)}`
  if (now < b.checkin_from)
    throw new AppError('TOO_EARLY', `Belum masuk jendela check-in. Kode ${code} baru bisa dipakai pukul ${range}.`)
  if (now > b.checkin_to)
    throw new AppError('TOO_LATE', `Jendela check-in ${range} sudah lewat. Arahkan pegawai ke Admin GSC.`)
  if (b.status !== 'confirmed') throw new AppError('NOT_ACTIVE', `Booking ${code} sudah tidak aktif.`)
  return b
}

export const lookupCode = (ctx, code) => ctx.db.tx((q) => findForCheckin(q, ctx, code))

/** attendee: {type: 'booker'} atau {type: 'other', value: 'nama atau NIK'} */
export async function recordCheckin(q, ctx, booking, attendee, late = false) {
  let name = booking.employee_name
  let employeeId = booking.employee_id
  if (attendee?.type === 'other') {
    const value = String(attendee.value ?? '').trim()
    if (value.length < 2 || value.length > 100) throw invalid('Isi nama atau NIK peserta yang hadir')
    const match = await q.one(`select id, full_name from employees where upper(nik) = upper($1)`, [value])
    name = match?.full_name ?? value
    employeeId = match?.id ?? null
  } else if (attendee?.type !== 'booker') throw invalid('Pilih siapa yang hadir')
  await q.query(
    `insert into checkins (booking_id, attendee_type, attendee_employee_id, attendee_name, verified_by, verified_at, late)
     values ($1,$2,$3,$4,$5,$6,$7)`,
    [booking.id, attendee.type, employeeId, name, ctx.actor ?? 'Sistem', ctx.clock.now(), late])
  await q.query(`update bookings set status = 'checked_in' where id = $1`, [booking.id])
  await audit(q, ctx, 'booking.check_in', 'booking', booking.code, { status: booking.status },
    { status: 'checked_in', attendee: attendee.type, name, late })
}

export const checkIn = (ctx, { code, attendee }) => ctx.db.tx(async (q) => {
  const b = await findForCheckin(q, ctx, code)
  await recordCheckin(q, ctx, b, attendee)
  return getBooking(q, b.id)
})
