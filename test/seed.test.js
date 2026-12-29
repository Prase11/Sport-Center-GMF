import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openDb } from '../server/db.js'
import { seedDemo } from '../server/seed.js'
import { wib } from '../server/time.js'

// Tanggal yang rawan: sebelum window dibuka, pergantian tahun, malam hari, dan akhir bulan.
for (const [date, hour] of [['2026-12-14', 14], ['2026-12-15', 7], ['2027-01-01', 0], ['2027-02-28', 23]])
  test(`data contoh bisa dibuat pada ${date} pukul ${hour}`, async () => {
    const db = await openDb()
    const now = wib(date, hour, 30)
    await seedDemo(db, now)
    const c = await db.one(
      `select count(*) filter (where status = 'confirmed' and checkin_to < $1)::int as terlewat,
              count(*) filter (where created_at > $1)::int as masa_depan,
              count(*) filter (where status = 'review')::int as diperiksa from bookings`, [now])
    assert.equal(c.terlewat, 0)
    assert.equal(c.masa_depan, 0)
    assert.equal(c.diperiksa, date.endsWith('-01') ? 0 : 3)
    assert.equal(await db.one(`select 1 as x from settings where key = 'clock_offset'`), undefined)
    await db.close()
  })
