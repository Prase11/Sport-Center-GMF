import { audit } from './audit.js'
import { BOOKING_SELECT, releaseBooking } from './bookings.js'
import { AppError, invalid, notFound } from './errors.js'
import { ensureQuota, quotaIsDue } from './quota.js'
import { getSettings, saveSettings } from './settings.js'
import { isDate, isoWeekday, nextMonth, wibParts } from './time.js'

const text = (value, label, max = 200) => {
  const t = String(value ?? '').trim()
  if (!t) throw invalid(`${label} wajib diisi`)
  if (t.length > max) throw invalid(`${label} terlalu panjang`)
  return t
}
function hours(start, end) {
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 24 || end <= start)
    throw invalid('Jam selesai harus setelah jam mulai')
}

/**
 * Mengunci kuota bulan yang window-nya sudah dibuka. Dipanggil sebelum perubahan apa pun yang
 * memengaruhi kapasitas, supaya angka yang sudah berlaku tidak ikut berubah.
 */
export async function lockDueQuotas(q, ctx) {
  const s = await getSettings(q)
  const now = ctx.clock.now()
  const month = wibParts(now).month
  for (const m of [month, nextMonth(month)]) if (quotaIsDue(m, s, now)) await ensureQuota(q, m, s, ctx)
}

/**
 * Mengosongkan semua booking beserta check-in dan pembekuannya. Hanya untuk demo.
 * Kuota diubah lebih dulu supaya booking yang sedang diproses ditunggu selesai, lalu ikut terhapus.
 */
export const resetDemo = (ctx, { confirm }) => {
  if (!ctx.clock.allowSimulation) throw new AppError('FORBIDDEN', 'Reset data demo tidak tersedia di mode produksi.', 403)
  if (confirm !== 'RESET') throw invalid('Ketik RESET untuk melanjutkan')
  return ctx.db.tx(async (q) => {
    await q.query(`update department_quotas set consumed = 0`)
    await q.query(`delete from restrictions`)
    await q.query(`delete from checkins`)
    await q.query(`delete from booking_slots`)
    const bookings = (await q.query(`delete from bookings returning id`)).length
    await audit(q, ctx, 'demo.reset', 'demo', 'booking', null, { bookings })
    return { bookings }
  })
}

const change = (ctx, fn) => ctx.db.tx(async (q) => {
  await lockDueQuotas(q, ctx)
  return fn(q)
})

// ---- Blokir ----

export const listBlocks = (q) => q.query(
  `select a.id, a.court_id, coalesce(c.name, 'Semua lapangan') as court, a.date_from::text as date_from,
          a.date_to::text as date_to, a.start_hour, a.end_hour, a.reason, a.created_by, a.created_at, a.lifted_at, a.lift_reason
     from admin_blocks a left join courts c on c.id = a.court_id
    order by a.lifted_at is not null, a.date_from desc, a.id desc limit 200`)

/**
 * Bila ada booking terdampak, balas AFFECTS_BOOKINGS beserta daftarnya. Admin menyetujui dengan mengirim
 * `confirmCodes`; booking baru yang muncul di antaranya membuat persetujuan diminta ulang.
 */
export const createBlock = (ctx, { courtId = null, dateFrom, dateTo, startHour, endHour, reason, confirmCodes = [] }) =>
  change(ctx, async (q) => {
    if (!isDate(dateFrom) || !isDate(dateTo) || dateTo < dateFrom) throw invalid('Rentang tanggal tidak valid')
    if (dateFrom < wibParts(ctx.clock.now()).date) throw invalid('Tanggal mulai sudah lewat')
    hours(startHour, endHour)
    const why = text(reason, 'Alasan')
    // Kunci lapangan agar tidak ada booking baru yang masuk di sela pemeriksaan.
    const courts = await q.query(
      courtId === null ? `select id from courts for update` : `select id from courts where id = $1 for update`,
      courtId === null ? [] : [courtId])
    if (!courts.length) throw notFound('Lapangan tidak ditemukan')

    const affected = await q.query(
      `${BOOKING_SELECT} where b.status = 'confirmed' and exists (
         select 1 from booking_slots bs where bs.booking_id = b.id and bs.active
            and ($1::int is null or bs.court_id = $1) and bs.usage_date between $2::date and $3::date
            and bs.hour >= $4 and bs.hour < $5) order by b.starts_at`, [courtId, dateFrom, dateTo, startHour, endHour])
    if (affected.some((b) => !confirmCodes.includes(b.code)))
      throw new AppError('AFFECTS_BOOKINGS', `${affected.length} booking akan dibatalkan tanpa sanksi.`, 409,
        affected.map((b) => ({
          code: b.code, employee: b.employee_name, department: b.department, court: b.court_short,
          date: b.date, startHour: b.start_hour, endHour: b.end_hour,
        })))
    for (const b of affected) await releaseBooking(q, ctx, b, 'cancelled_admin', why)
    const { id } = await q.one(
      `insert into admin_blocks (court_id, date_from, date_to, start_hour, end_hour, reason, created_by, created_at)
       values ($1,$2::date,$3::date,$4,$5,$6,$7,$8) returning id`,
      [courtId, dateFrom, dateTo, startHour, endHour, why, ctx.actor, ctx.clock.now()])
    await audit(q, ctx, 'block.create', 'block', id, null,
      { courtId, dateFrom, dateTo, startHour, endHour, reason: why, cancelled: affected.map((b) => b.code) })
    return { id, cancelled: affected.length }
  })

export const liftBlock = (ctx, { id, reason }) => change(ctx, async (q) => {
  const why = text(reason, 'Alasan')
  const r = await q.one(
    `update admin_blocks set lifted_at = $2, lift_reason = $3 where id = $1 and lifted_at is null returning id`,
    [id, ctx.clock.now(), why])
  if (!r) throw notFound('Blokir aktif tidak ditemukan')
  await audit(q, ctx, 'block.lift', 'block', id, null, { reason: why })
})

// ---- Jadwal komunitas ----

export const listCommunity = (q) => q.query(
  `select s.id, s.court_id, c.name as court, s.label, s.weekday, s.start_hour, s.end_hour,
          s.effective_from::text as effective_from, s.effective_to::text as effective_to
     from community_schedules s join courts c on c.id = s.court_id
    order by s.effective_to is not null, s.weekday, s.start_hour, s.court_id`)

export const createCommunity = (ctx, { courtId, label, weekday, startHour, endHour, effectiveFrom }) =>
  change(ctx, async (q) => {
    const name = text(label, 'Nama komunitas', 60)
    hours(startHour, endHour)
    if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7) throw invalid('Hari tidak valid')
    if (!isDate(effectiveFrom)) throw invalid('Tanggal mulai berlaku tidak valid')
    if (effectiveFrom < wibParts(ctx.clock.now()).date) throw invalid('Tanggal mulai berlaku sudah lewat')
    if (!await q.one(`select id from courts where id = $1 for update`, [courtId])) throw notFound('Lapangan tidak ditemukan')
    const overlap = await q.one(
      `select label from community_schedules where court_id = $1 and weekday = $2 and start_hour < $4 and end_hour > $3
          and (effective_to is null or effective_to >= $5::date) limit 1`, [courtId, weekday, startHour, endHour, effectiveFrom])
    if (overlap) throw new AppError('OVERLAP', `Bentrok dengan jadwal tetap ${overlap.label}.`)
    const slots = await q.query(
      `select distinct b.code, bs.usage_date::text as date from booking_slots bs join bookings b on b.id = bs.booking_id
        where bs.active and b.status = 'confirmed' and bs.court_id = $1 and bs.hour >= $2 and bs.hour < $3
          and bs.usage_date >= $4::date`, [courtId, startHour, endHour, effectiveFrom])
    const clash = slots.filter((x) => isoWeekday(x.date) === weekday)
    if (clash.length)
      throw new AppError('HAS_BOOKINGS', `Sudah ada booking di jadwal ini (${clash.map((x) => x.code).join(', ')}). Pilih tanggal mulai yang lebih akhir.`)
    const { id } = await q.one(
      `insert into community_schedules (court_id, label, weekday, start_hour, end_hour, effective_from)
       values ($1,$2,$3,$4,$5,$6::date) returning id`, [courtId, name, weekday, startHour, endHour, effectiveFrom])
    await audit(q, ctx, 'community.create', 'community_schedule', id, null, { courtId, label: name, weekday, startHour, endHour, effectiveFrom })
    return { id }
  })

export const endCommunity = (ctx, { id, lastDate }) => change(ctx, async (q) => {
  if (!isDate(lastDate) || lastDate < wibParts(ctx.clock.now()).date) throw invalid('Tanggal terakhir tidak valid')
  const r = await q.one(
    `update community_schedules set effective_to = $2::date
      where id = $1 and effective_to is null and effective_from <= $2::date returning id`, [id, lastDate])
  if (!r) throw notFound('Jadwal aktif tidak ditemukan, atau belum mulai berlaku pada tanggal itu')
  await audit(q, ctx, 'community.end', 'community_schedule', id, null, { lastDate })
})

// ---- Lapangan dan dinas ----

export const listCourts = (q) => q.query(`select id, name, short_name, sports, active from courts order by id`)

export const updateCourt = (ctx, { id, name, sports, active }) => change(ctx, async (q) => {
  const before = await q.one(`select name, sports, active from courts where id = $1 for update`, [id])
  if (!before) throw notFound('Lapangan tidak ditemukan')
  if (typeof active !== 'boolean') throw invalid('Status lapangan tidak valid')
  if (before.active && !active &&
    await q.one(`select 1 as x from bookings where court_id = $1 and status = 'confirmed' limit 1`, [id]))
    throw new AppError('HAS_BOOKINGS', 'Masih ada booking di lapangan ini. Blokir jadwalnya lebih dulu.')
  const after = { name: text(name, 'Nama lapangan', 60), sports: String(sports ?? '').trim().slice(0, 100), active }
  await q.query(`update courts set name = $2, sports = $3, active = $4 where id = $1`, [id, after.name, after.sports, active])
  await audit(q, ctx, 'court.update', 'court', id, before, after)
})

export const updateDepartment = (ctx, { id, name, headcount, active }) => change(ctx, async (q) => {
  const before = await q.one(`select name, headcount, active from departments where id = $1 for update`, [id])
  if (!before) throw notFound('Dinas tidak ditemukan')
  if (!Number.isInteger(headcount) || headcount < 0 || headcount > 100_000) throw invalid('Headcount harus bilangan bulat')
  if (typeof active !== 'boolean') throw invalid('Status dinas tidak valid')
  const after = { name: text(name, 'Nama dinas', 80), headcount, active }
  await q.query(`update departments set name = $2, headcount = $3, active = $4 where id = $1`, [id, after.name, headcount, active])
  await audit(q, ctx, 'department.update', 'department', id, before, after)
})

// ---- Pengaturan ----

export const updateSettings = (ctx, changes) => change(ctx, async (q) => {
  const before = await getSettings(q)
  const after = await saveSettings(q, changes ?? {})
  await audit(q, ctx, 'settings.update', 'settings', 'policy', before, after)
  return after
})
