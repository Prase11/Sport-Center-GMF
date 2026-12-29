import assert from 'node:assert/strict'
import { fixedClock } from '../server/clock.js'
import { openDb } from '../server/db.js'
import { DEPARTMENTS, seedBase } from '../server/seed-base.js'
import { wib } from '../server/time.js'

/** Database kosong di memori dengan lapangan, jadwal komunitas, dinas, dan empat pegawai. */
export async function setup(at = wib('2026-12-31', 8)) {
  const db = await openDb()
  await seedBase(db)
  const ids = {}
  for (const [nik, dept] of [['A', 'TL'], ['B', 'TL'], ['C', 'TJ'], ['D', 'TX']]) {
    const r = await db.one(
      `insert into employees (nik, full_name, department_id)
       select $1, $2, id from departments where code = $3 returning id`, [nik, `Pegawai ${nik}`, dept])
    ids[nik] = r.id
  }
  const clock = fixedClock(at)
  const ctx = { db, clock, actor: 'Tes' }
  const quota = (code, month = '2027-01') => db.one(
    `select allocated, consumed from department_quotas q join departments d on d.id = q.department_id
      where d.code = $1 and month = $2`, [code, month])
  return { db, clock, ctx, ids, quota }
}

export const book = (employeeId, over = {}) =>
  ({
  employeeId, courtId: 1, date: '2027-01-06', startHour: 19, slots: 2,
  sport: { 1: 'Futsal', 2: 'Tennis', 3: 'Mini Soccer' }[over.courtId ?? 1], ...over,
})

export const fails = (promise, code) =>
  assert.rejects(promise, (e) => { assert.equal(e.code, code, e.stack); return true })

export { DEPARTMENTS, wib }
