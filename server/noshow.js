import { audit } from './audit.js'
import { getBooking, releaseBooking } from './bookings.js'
import { recordCheckin } from './checkin.js'
import { AppError, invalid, notFound } from './errors.js'
import { getSettings } from './settings.js'
import { nextMonth, wibParts } from './time.js'

function required(value, message) {
  const text = String(value ?? '').trim()
  if (!text) throw invalid(message)
  return text
}

async function inReview(q, bookingId) {
  await q.query(`select id from bookings where id = $1 for update`, [bookingId])
  const b = await getBooking(q, bookingId)
  if (!b) throw notFound('Booking tidak ditemukan')
  if (b.status !== 'review')
    throw new AppError('NOT_IN_REVIEW', b.status === 'confirmed'
      ? 'Batas check-in belum lewat.' : 'Booking ini tidak sedang menunggu pemeriksaan.')
  return b
}

/** Admin GSC mengajukan No-Show. Sanksi belum berlaku. */
export const flagNoShow = (ctx, { bookingId, note }) => ctx.db.tx(async (q) => {
  const text = required(note, 'Catatan wajib diisi')
  const b = await inReview(q, bookingId)
  await q.query(`update bookings set flag_note = $2, flagged_by = $3 where id = $1`, [bookingId, text, ctx.actor])
  await audit(q, ctx, 'no_show.propose', 'booking', b.code, null, { note: text })
  return getBooking(q, bookingId)
})

/** Membekukan `count` bulan kosong pertama setelah bulan konfirmasi. */
async function freeze(q, ctx, booking, reason, count) {
  await q.query(`select id from employees where id = $1 for update`, [booking.employee_id])
  const months = []
  let month = wibParts(ctx.clock.now()).month
  while (months.length < count) {
    month = nextMonth(month)
    const occupied = await q.one(
      `select 1 as x from bookings where employee_id = $1 and month = $2 and uses_entitlement
       union all
       select 1 from restrictions where employee_id = $1 and month = $2 and status = 'active'`,
      [booking.employee_id, month])
    if (occupied) continue
    await q.query(
      `insert into restrictions (employee_id, booking_id, month, reason, created_by, created_at) values ($1,$2,$3,$4,$5,$6)`,
      [booking.employee_id, booking.id, month, reason, ctx.actor, ctx.clock.now()])
    await audit(q, ctx, 'restriction.create', 'employee', booking.nik, null, { month, booking: booking.code })
    months.push(month)
  }
  return months
}

/** decision: 'no_show' | 'attended' | 'excused' */
export const reviewBooking = (ctx, { bookingId, decision, reason, gscFault = false }) => ctx.db.tx(async (q) => {
  if (!['no_show', 'attended', 'excused'].includes(decision)) throw invalid('Keputusan tidak valid')
  const text = required(reason, 'Alasan wajib diisi')
  const b = await inReview(q, bookingId)
  if (decision === 'attended') await recordCheckin(q, ctx, b, { type: 'booker' }, true)
  else if (decision === 'excused' && gscFault) await releaseBooking(q, ctx, b, 'excused', 'Kendala operasional GSC')
  else await q.query(`update bookings set status = $2 where id = $1`, [bookingId, decision])
  const frozenMonths = decision === 'no_show'
    ? await freeze(q, ctx, b, text, (await getSettings(q)).freezeMonths) : []
  await q.query(`update bookings set reviewed_by = $2, reviewed_at = $3, review_reason = $4 where id = $1`,
    [bookingId, ctx.actor, ctx.clock.now(), text])
  await audit(q, ctx, 'no_show.review', 'booking', b.code, { status: 'review' }, { decision, gscFault, reason: text, frozenMonths })
  return { booking: await getBooking(q, bookingId), frozenMonths }
})

export const revokeRestriction = (ctx, { id, reason }) => ctx.db.tx(async (q) => {
  const text = required(reason, 'Alasan wajib diisi')
  const r = await q.one(
    `update restrictions set status = 'revoked', revoked_by = $2, revoked_at = $3, revoke_reason = $4
      where id = $1 and status = 'active' returning id, month`, [id, ctx.actor, ctx.clock.now(), text])
  if (!r) throw notFound('Pembekuan aktif tidak ditemukan')
  await audit(q, ctx, 'restriction.revoke', 'restriction', id, { status: 'active' }, { status: 'revoked', month: r.month, reason: text })
  return r
})
