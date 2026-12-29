import assert from 'node:assert/strict'
import { test } from 'node:test'
import { monthCapacity } from '../server/quota.js'
import { allocate, windowOpenAt } from '../server/rules.js'
import { DEFAULTS } from '../server/settings.js'
import { addMonths, daysInMonth, isDate, wib, wibParts } from '../server/time.js'
import { DEPARTMENTS, setup } from './helpers.js'

const departments = DEPARTMENTS.map(([code, headcount], i) => ({ id: i + 1, code, headcount }))

test('waktu WIB, pergantian tahun, dan tahun kabisat', () => {
  assert.equal(wibParts(new Date('2026-12-31T17:00:00Z')).date, '2027-01-01')
  assert.equal(wib('2027-01-06', 19).toISOString(), '2027-01-06T12:00:00.000Z')
  assert.equal(daysInMonth('2028-02'), 29)
  assert.equal(daysInMonth('2027-02'), 28)
  assert.equal(addMonths('2026-12', 1), '2027-01')
  assert.equal(addMonths('2027-01', -1), '2026-12')
  assert.equal(isDate('2027-02-30'), false)
})

test('window dibuka tepat sesuai tanggal', () => {
  const open = (d) => windowOpenAt(d, DEFAULTS).getTime()
  assert.equal(open('2027-01-01'), wib('2026-12-31', 8).getTime())
  assert.equal(open('2027-01-14'), wib('2026-12-31', 8).getTime())
  assert.equal(open('2027-01-15'), wib('2027-01-15', 8).getTime())
  assert.equal(open('2027-01-31'), wib('2027-01-15', 8).getTime())
  assert.equal(open('2028-03-01'), wib('2028-02-29', 8).getTime())
})

test('kuota Januari 2027 sama dengan tabel spec, dan total selalu sama dengan kapasitas', async () => {
  const { db } = await setup()
  const capacity = await monthCapacity(db, '2027-01', DEFAULTS)
  assert.equal(capacity, 1233)
  assert.deepEqual([...allocate(capacity, departments, 30).values()],
    [200, 172, 123, 83, 81, 60, 57, 52, 51, 51, 46, 39, 32, 31, 31, 30, 27, 23, 22, 22])
  for (let i = 0; i < 24; i++) {
    const c = await monthCapacity(db, addMonths('2027-01', i), DEFAULTS)
    assert.equal([...allocate(c, departments, 30).values()].reduce((x, y) => x + y, 0), c)
  }
})

test('audit log tidak bisa diubah atau dihapus', async () => {
  const { db } = await setup()
  await db.query(`insert into audit_log (at, actor, action, entity_type, entity_id) values (now(),'x','x','x','x')`)
  await assert.rejects(db.query(`update audit_log set actor = 'y'`), /hanya bisa ditambah/)
  await assert.rejects(db.query(`delete from audit_log`), /hanya bisa ditambah/)
})
