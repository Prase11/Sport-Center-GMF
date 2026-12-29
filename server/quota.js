import { closureAt, loadClosures } from './availability.js'
import { audit } from './audit.js'
import { allocate, windowOpenAt } from './rules.js'
import { monthDates } from './time.js'

/** Map lapangan aktif ke jumlah slot yang bisa dipesan bulan itu. */
export async function capacityByCourt(q, month, s) {
  const dates = monthDates(month)
  const courts = await q.query(`select id from courts where active order by id`)
  const closures = await loadClosures(q, dates[0], dates.at(-1))
  return new Map(courts.map(({ id }) => {
    let n = 0
    for (const date of dates)
      for (let h = s.operatingStart; h < s.operatingEnd; h++) if (!closureAt(closures, id, date, h)) n++
    return [id, n]
  }))
}

export const monthCapacity = async (q, month, s) =>
  [...(await capacityByCourt(q, month, s)).values()].reduce((a, b) => a + b, 0)

async function compute(q, month, s) {
  const capacity = await monthCapacity(q, month, s)
  const departments = await q.query(`select id, code, name, headcount from departments where active order by id`)
  return { capacity, departments, allocation: allocate(capacity, departments, s.basePercent) }
}

/** Mengunci kuota bulan itu. Setelah terkunci, angka tidak dihitung ulang. Wajib di dalam transaksi. */
export async function ensureQuota(q, month, s, ctx) {
  if (await q.one(`select 1 as ok from quota_months where month = $1`, [month])) return
  const { capacity, allocation } = await compute(q, month, s)
  const won = await q.one(
    `insert into quota_months (month, capacity, base_percent, locked_at) values ($1, $2, $3, $4)
     on conflict do nothing returning month`, [month, capacity, s.basePercent, ctx.clock.now()])
  if (!won) return
  for (const [departmentId, allocated] of allocation)
    await q.query(`insert into department_quotas (month, department_id, allocated) values ($1, $2, $3)`,
      [month, departmentId, allocated])
  await audit(q, { ...ctx, actor: 'Sistem' }, 'quota.lock', 'quota_month', month, null, { capacity, basePercent: s.basePercent })
}

export const quotaIsDue = (month, s, now) => now >= windowOpenAt(`${month}-01`, s)

/** Kuota terkunci, atau perkiraan bila Window 1 belum dibuka. */
export async function quotaFor(q, month, s) {
  const locked = await q.one(`select capacity, base_percent, locked_at from quota_months where month = $1`, [month])
  if (locked) {
    const departments = await q.query(
      `select d.id, d.code, d.name, d.headcount, dq.allocated, dq.consumed
         from department_quotas dq join departments d on d.id = dq.department_id
        where dq.month = $1 order by dq.allocated desc, d.code`, [month])
    return { month, locked: true, capacity: locked.capacity, basePercent: locked.base_percent, lockedAt: locked.locked_at, departments }
  }
  const { capacity, departments, allocation } = await compute(q, month, s)
  return {
    month, locked: false, capacity, basePercent: s.basePercent,
    departments: departments.map((d) => ({ ...d, allocated: allocation.get(d.id), consumed: 0 }))
      .sort((a, b) => b.allocated - a.allocated || (a.code < b.code ? -1 : 1)),
  }
}
