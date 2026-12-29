import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cancelBooking, createBooking, rescheduleBooking } from '../server/bookings.js'
import { calendar } from '../server/calendar.js'
import { book, fails, setup, wib } from './helpers.js'

const activeSlots = async (db) => (await db.one(`select count(*)::int as n from booking_slots where active`)).n
const succeeded = (results) => results.filter((r) => r.status === 'fulfilled').length
const errorCode = (results) => results.find((r) => r.status === 'rejected').reason.code

test('dua pegawai memesan slot yang sama serentak: hanya satu berhasil', async () => {
  const { ctx, ids, db } = await setup()
  const r = await Promise.allSettled([createBooking(ctx, book(ids.A)), createBooking(ctx, book(ids.C))])
  assert.equal(succeeded(r), 1)
  assert.equal(errorCode(r), 'SLOT_TAKEN')
  assert.equal(await activeSlots(db), 2)
  assert.equal((await db.one(`select sum(consumed)::int as n from department_quotas`)).n, 2)
})

test('database sendiri menolak slot ganda dan jatah ganda', async () => {
  const { ctx, ids, db } = await setup()
  const mine = await createBooking(ctx, book(ids.A))
  const other = await createBooking(ctx, book(ids.C, { startHour: 12 }))
  await assert.rejects(db.query(
    `insert into booking_slots (booking_id, court_id, usage_date, hour) values ($1, 1, '2027-01-06', 19)`, [other.id]),
  /one_active_booking_per_slot/)
  await assert.rejects(db.query(`update bookings set employee_id = $1 where id = $2`, [ids.C, mine.id]),
    /one_entitlement_per_month/)
})

test('dua jam memakai dua slot kuota dan satu jatah, dibebankan ke dinas pemesan', async () => {
  const { ctx, ids, quota } = await setup()
  const b = await createBooking(ctx, book(ids.A))
  assert.match(b.code, /^GSC-[2-9A-HJ-NP-Z]{6}$/)
  assert.deepEqual(await quota('TL'), { allocated: 200, consumed: 2 })
  assert.equal(b.department, 'TL')
})

test('konfirmasi ditekan dua kali serentak: satu booking', async () => {
  const { ctx, ids, quota } = await setup()
  const r = await Promise.allSettled([createBooking(ctx, book(ids.A)), createBooking(ctx, book(ids.A))])
  assert.equal(succeeded(r), 1)
  assert.equal(errorCode(r), 'LIMIT_REACHED')
  assert.equal((await quota('TL')).consumed, 2)
})

test('booking di Window 1 menutup Window 2, bulan berikutnya terbuka lagi', async () => {
  const { ctx, clock, ids } = await setup()
  await createBooking(ctx, book(ids.A))
  await clock.set(wib('2027-01-15', 8))
  await fails(createBooking(ctx, book(ids.A, { date: '2027-01-20', startHour: 10 })), 'LIMIT_REACHED')
  await clock.set(wib('2027-01-31', 8))
  await createBooking(ctx, book(ids.A, { date: '2027-02-03' }))
})

test('window, masa lalu, durasi, dan jam operasional', async () => {
  const { ctx, clock, ids } = await setup(new Date(wib('2026-12-31', 8).getTime() - 1))
  await fails(createBooking(ctx, book(ids.A)), 'NOT_OPEN')
  await clock.set(wib('2026-12-31', 8))
  await fails(createBooking(ctx, book(ids.A, { date: '2027-01-15' })), 'NOT_OPEN')
  await fails(createBooking(ctx, book(ids.A, { startHour: 12, slots: 3 })), 'TOO_LONG')
  await fails(createBooking(ctx, book(ids.A, { startHour: 20 })), 'OUT_OF_HOURS')
  await fails(createBooking(ctx, book(ids.A, { startHour: 6, slots: 1 })), 'OUT_OF_HOURS')
  await fails(createBooking(ctx, book(ids.A, { date: '2027-02-30' })), 'INVALID')
  await clock.set(wib('2027-01-06', 19))
  await fails(createBooking(ctx, book(ids.A)), 'PAST')
})

test('jadwal komunitas tidak bisa dipesan, termasuk bila hanya beririsan', async () => {
  const { ctx, ids } = await setup()
  await fails(createBooking(ctx, book(ids.A, { startHour: 16 })), 'COMMUNITY')
  await fails(createBooking(ctx, book(ids.A, { startHour: 15 })), 'COMMUNITY')
  await createBooking(ctx, book(ids.A, { startHour: 16, courtId: 2 }))
})

test('kuota tersisa 1 untuk 2 slot: ditolak utuh; kuota terakhir hanya untuk satu orang', async () => {
  const { ctx, ids, db, quota } = await setup()
  await createBooking(ctx, book(ids.C, { startHour: 8, slots: 1 }))
  await db.query(`update department_quotas set consumed = allocated - 1
                   where department_id = (select id from departments where code = 'TL')`)
  await fails(createBooking(ctx, book(ids.B)), 'QUOTA_EMPTY')
  assert.equal(await activeSlots(db), 1)
  const r = await Promise.allSettled([
    createBooking(ctx, book(ids.A, { slots: 1 })), createBooking(ctx, book(ids.B, { slots: 1, startHour: 20 }))])
  assert.equal(succeeded(r), 1)
  assert.equal(errorCode(r), 'QUOTA_EMPTY')
  assert.deepEqual(await quota('TL'), { allocated: 200, consumed: 200 })
})

test('batal tepat di tenggat memulihkan semuanya; setelahnya ditolak', async () => {
  const { ctx, clock, ids, quota } = await setup()
  let b = await createBooking(ctx, book(ids.A))
  await clock.set(new Date(wib('2027-01-05', 19).getTime() + 1))
  await fails(cancelBooking(ctx, { bookingId: b.id, employeeId: ids.A }), 'DEADLINE')
  await clock.set(wib('2027-01-05', 19))
  await fails(cancelBooking(ctx, { bookingId: b.id, employeeId: ids.C }), 'NOT_FOUND')
  b = await cancelBooking(ctx, { bookingId: b.id, employeeId: ids.A })
  assert.equal(b.status, 'cancelled_user')
  assert.equal((await quota('TL')).consumed, 0)
  await fails(cancelBooking(ctx, { bookingId: b.id, employeeId: ids.A }), 'NOT_ACTIVE')
  assert.equal((await quota('TL')).consumed, 0)
  await createBooking(ctx, book(ids.C))
  await createBooking(ctx, book(ids.A, { startHour: 12 }))
})

test('reschedule: beririsan dengan booking sendiri berhasil; bila gagal booking lama tetap', async () => {
  const { ctx, ids, quota, db } = await setup()
  const old = await createBooking(ctx, book(ids.A, { startHour: 12 }))
  await createBooking(ctx, book(ids.C, { startHour: 8 }))
  const move = (over) => rescheduleBooking(ctx, { bookingId: old.id, ...book(ids.A, over) })
  await fails(move({ startHour: 8 }), 'SLOT_TAKEN')
  await fails(move({ date: '2027-02-01' }), 'OTHER_MONTH')
  assert.equal((await db.one(`select status from bookings where id = $1`, [old.id])).status, 'confirmed')
  assert.equal(await activeSlots(db), 4)
  const fresh = await move({ startHour: 13 })
  assert.notEqual(fresh.code, old.code)
  assert.equal((await quota('TL')).consumed, 2)
  assert.equal((await db.one(`select replaced_by from bookings where id = $1`, [old.id])).replaced_by, fresh.id)
})

test('jadwal komunitas tetap tampil dengan namanya', async () => {
  const { ctx, ids } = await setup()
  const c = await calendar(ctx, '2027-01-06', '2027-01-06', { employeeId: ids.C })
  assert.equal(c.days[0].courts[0].slots.find((x) => x.hour === 16).label, 'Futsal')
})

test('olahraga wajib dipilih dan harus tersedia di lapangan itu', async () => {
  const { ctx, ids } = await setup()
  await fails(createBooking(ctx, book(ids.A, { sport: undefined })), 'SPORT')
  await fails(createBooking(ctx, book(ids.A, { sport: 'Tennis' })), 'SPORT')
  assert.equal((await createBooking(ctx, book(ids.A, { sport: 'Basketball' }))).sport, 'Basketball')
  // Lapangan dengan satu olahraga tidak perlu dipilih.
  assert.equal((await createBooking(ctx, book(ids.C, { courtId: 3, sport: undefined }))).sport, 'Mini Soccer')
})

test('jadwal menampilkan nama, nopeg, dinas, dan olahraga pemesan tanpa kode booking', async () => {
  const { ctx, ids } = await setup()
  await createBooking(ctx, book(ids.A))
  const { days } = await calendar(ctx, '2027-01-06', '2027-01-06', { employeeId: ids.C })
  assert.deepEqual(days[0].courts[0].slots.find((s) => s.hour === 19),
    { hour: 19, state: 'booked', booker: 'Pegawai A', nik: 'A', department: 'TL', sport: 'Futsal' })
})
