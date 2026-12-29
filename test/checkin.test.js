import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createBooking } from '../server/bookings.js'
import { checkIn, lookupCode, sweep } from '../server/checkin.js'
import { flagNoShow, reviewBooking, revokeRestriction } from '../server/noshow.js'
import { book, fails, setup, wib } from './helpers.js'

const booker = { type: 'booker' }
const restrictions = (db) => db.query(`select month, status from restrictions order by month`)

async function missed(env) {
  const b = await createBooking(env.ctx, book(env.ids.A))
  await env.clock.set(wib('2027-01-06', 19, 16))
  assert.equal(await sweep(env.ctx), 1)
  return b
}

test('jendela check-in 18.45–19.15 beserta batasnya', async () => {
  const { ctx, clock, ids } = await setup()
  const { code } = await createBooking(ctx, book(ids.A))
  await clock.set(wib('2027-01-06', 18, 44))
  await fails(lookupCode(ctx, code), 'TOO_EARLY')
  await clock.set(wib('2027-01-06', 19, 16))
  await fails(lookupCode(ctx, code), 'TOO_LATE')
  await clock.set(wib('2027-01-05', 19))
  await fails(lookupCode(ctx, code), 'OTHER_DAY')
  await clock.set(wib('2027-01-06', 19, 15))
  assert.equal((await lookupCode(ctx, code)).code, code)
  await clock.set(wib('2027-01-06', 18, 45))
  assert.equal((await lookupCode(ctx, ` ${code.slice(4).toLowerCase()} `)).code, code)
  await fails(lookupCode(ctx, 'GSC-000000'), 'CODE_UNKNOWN')
})

test('dua petugas memindai kode yang sama: yang kedua diberi tahu', async () => {
  const { ctx, clock, ids } = await setup()
  const { code } = await createBooking(ctx, book(ids.A))
  await clock.set(wib('2027-01-06', 18, 52))
  const r = await Promise.allSettled([checkIn(ctx, { code, attendee: booker }), checkIn(ctx, { code, attendee: booker })])
  assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1)
  assert.equal(r.find((x) => x.status === 'rejected').reason.code, 'ALREADY')
})

test('peserta lain check-in: booking terpakai, bukan No-Show', async () => {
  const { ctx, clock, ids, db } = await setup()
  const { code, id } = await createBooking(ctx, book(ids.A))
  await clock.set(wib('2027-01-06', 19))
  await fails(checkIn(ctx, { code, attendee: { type: 'other', value: ' ' } }), 'INVALID')
  const b = await checkIn(ctx, { code, attendee: { type: 'other', value: 'Tamu Dinas' } })
  assert.equal(b.attendee_name, 'Tamu Dinas')
  await clock.set(wib('2027-01-07', 8))
  assert.equal(await sweep(ctx), 0)
  assert.equal((await db.one(`select status from bookings where id = $1`, [id])).status, 'checked_in')
})

test('tanpa check-in: diperiksa dulu, sanksi hanya setelah dikonfirmasi', async () => {
  const env = await setup()
  const b = await missed(env)
  await flagNoShow(env.ctx, { bookingId: b.id, note: 'Lapangan kosong' })
  assert.deepEqual(await restrictions(env.db), [])
  await fails(reviewBooking(env.ctx, { bookingId: b.id, decision: 'no_show', reason: '' }), 'INVALID')
  const r = await reviewBooking(env.ctx, { bookingId: b.id, decision: 'no_show', reason: 'Tidak hadir' })
  assert.deepEqual(r.frozenMonths, ['2027-02'])
  await fails(reviewBooking(env.ctx, { bookingId: b.id, decision: 'no_show', reason: 'x' }), 'NOT_IN_REVIEW')
  await env.clock.set(wib('2027-01-31', 8))
  await fails(createBooking(env.ctx, book(env.ids.A, { date: '2027-02-03' })), 'FROZEN')
  const { id } = await env.db.one(`select id from restrictions`)
  await revokeRestriction(env.ctx, { id, reason: 'Keberatan diterima' })
  await createBooking(env.ctx, book(env.ids.A, { date: '2027-02-03' }))
})

test('pembekuan mundur bila bulan berikutnya sudah ada booking', async () => {
  const env = await setup()
  const b = await missed(env)
  await env.clock.set(wib('2027-01-31', 8))
  await createBooking(env.ctx, book(env.ids.A, { date: '2027-02-03' }))
  const r = await reviewBooking(env.ctx, { bookingId: b.id, decision: 'no_show', reason: 'Tidak hadir' })
  assert.deepEqual(r.frozenMonths, ['2027-03'])
})

test('kendala GSC: tanpa sanksi, kuota dan jatah kembali; hadir susulan tercatat', async () => {
  const env = await setup()
  const b = await missed(env)
  await reviewBooking(env.ctx, { bookingId: b.id, decision: 'excused', gscFault: true, reason: 'Lampu mati' })
  assert.deepEqual(await restrictions(env.db), [])
  assert.equal((await env.quota('TL')).consumed, 0)
  const c = await createBooking(env.ctx, book(env.ids.A, { date: '2027-01-07' }))
  await env.clock.set(wib('2027-01-07', 20))
  await sweep(env.ctx)
  const r = await reviewBooking(env.ctx, { bookingId: c.id, decision: 'attended', reason: 'Bukti foto' })
  assert.equal(r.booking.status, 'checked_in')
  assert.equal(r.booking.late, true)
})
