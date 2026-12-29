// Penghubung PostgreSQL (dipakai di Vercel) diuji lewat protokol jaringan yang sama dengan server online.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import { localProvider } from '../server/auth.js'
import { createBooking } from '../server/bookings.js'
import { calendar } from '../server/calendar.js'
import { fixedClock } from '../server/clock.js'
import { openPostgres } from '../server/db.js'
import { seedDemo } from '../server/seed.js'
import { seedBase } from '../server/seed-base.js'
import { addDemoPeople, seedOnline } from '../server/seed-online.js'
import { book, fails, wib } from './helpers.js'

const port = 54000 + Math.floor(Math.random() * 1000)
const url = `postgres://postgres@127.0.0.1:${port}/postgres`
let engine
let server
before(async () => {
  engine = await PGlite.create()
  server = new PGLiteSocketServer({ db: engine, port, host: '127.0.0.1', maxConnections: 4 })
  await server.start()
})
after(async () => { await server.stop(); await engine.close() })

test('skema disiapkan sekali dan aman dijalankan ulang oleh server kedua', async () => {
  const first = await openPostgres(url, { max: 1 })
  const second = await openPostgres(url, { max: 1 })
  assert.equal((await second.one(`select count(*)::int as n from schema_meta`)).n, 1)
  await first.close(); await second.close()
})

test('aturan booking berjalan lewat PostgreSQL: slot ganda, jatah ganda, transaksi batal utuh', async () => {
  const db = await openPostgres(url, { reset: true, max: 1 })
  await seedBase(db)
  const ids = {}
  for (const [nik, dept] of [['A', 'TL'], ['B', 'TJ']])
    ids[nik] = (await db.one(
      `insert into employees (nik, full_name, department_id) select $1, $2, id from departments where code = $3 returning id`,
      [nik, `Pegawai ${nik}`, dept])).id
  const ctx = { db, clock: fixedClock(wib('2026-12-31', 8)), actor: 'Tes' }

  const results = await Promise.allSettled([createBooking(ctx, book(ids.A)), createBooking(ctx, book(ids.B))])
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(results.find((r) => r.status === 'rejected').reason.code, 'SLOT_TAKEN')
  assert.equal((await db.one(`select count(*)::int as n from booking_slots where active`)).n, 2)
  // Booking yang gagal tidak meninggalkan kuota terpakai.
  assert.equal((await db.one(`select sum(consumed)::int as n from department_quotas`)).n, 2)

  const loser = results[0].status === 'fulfilled' ? ids.B : ids.A
  await fails(createBooking(ctx, book(loser, { startHour: 19, slots: 1 })), 'SLOT_TAKEN')
  const day = (await calendar(ctx, '2027-01-06', '2027-01-06')).days[0].courts[0].slots.find((s) => s.hour === 19)
  assert.equal(day.state, 'booked')
  assert.ok(day.booker.startsWith('Pegawai'))
  await db.close()
})

test('data contoh lengkap bisa dibuat di PostgreSQL dan login memakai password contoh', async () => {
  const db = await openPostgres(url, { reset: true, max: 1 })
  const result = await seedDemo(db, new Date('2026-12-14T07:30:00Z'))
  assert.ok(result.employees > 100 && result.bookings > 20)
  assert.ok(await localProvider.verify(db, 'D0002', 'gsc12345'))
  assert.equal(await localProvider.verify(db, 'D0002', 'salah'), null)
  await db.close()
})

test('server online mengisi data contoh sendiri sekali saja, dan mengulang bila terputus di tengah', async () => {
  const db = await openPostgres(url, { reset: true, max: 1 })
  const now = new Date('2026-12-14T07:30:00Z')
  const count = async () => (await db.one(`select count(*)::int as n from employees`)).n

  assert.equal(await seedOnline(db, now), 'seeded')
  const total = await count()
  assert.ok(total > 100)
  assert.equal(await seedOnline(db, now), 'exists')

  // Server lain sedang mengisi: jangan ikut mengisi.
  await db.query(`update schema_meta set hash = $1 where id = 2`, [`started:${Date.now()}`])
  await fails(seedOnline(db, now), 'SEEDING')

  // Pengisian lama yang terputus diulang dari bersih.
  await db.query(`update schema_meta set hash = 'started:0' where id = 2`)
  assert.equal(await seedOnline(db, now), 'seeded')
  assert.equal(await count(), total)
  await db.close()
})

test('beberapa peserta demo bisa ditambahkan dari pengaturan server tanpa mengisi ulang data', async () => {
  const db = await openPostgres(url, { reset: true, max: 1 })
  await seedOnline(db, new Date('2026-12-14T07:30:00Z'))
  const list = '900001, Peserta Satu, tl; 900002,Peserta Dua,XX;rusak; D0002,Nama Lain,TL'
  assert.equal(await addDemoPeople(db, list), 1)
  assert.equal(await addDemoPeople(db, list), 0)
  assert.ok(await localProvider.verify(db, '900001', 'gsc12345'))
  assert.equal((await db.one(`select display_name from accounts where username = 'D0002'`)).display_name, 'Budi Santoso')
  await db.close()
})
