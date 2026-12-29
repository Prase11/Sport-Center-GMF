// Mengisi data contoh dari server online sendiri, untuk jaringan yang tidak bisa menyambung ke database.
import { hashPassword } from './auth.js'
import { AppError } from './errors.js'
import { SCHEMA } from './schema.js'
import { DEMO_PASSWORD } from './seed-accounts.js'
import { seedDemo } from './seed.js'

const TABLES = [...SCHEMA.matchAll(/create table if not exists (\w+)/g)].map((m) => m[1])
const STALE_MS = 2 * 60_000

/** 'seeded' bila baru diisi, 'exists' bila sudah ada data. Hanya satu server yang mengisi pada satu waktu. */
export async function seedOnline(db, now = new Date()) {
  const mark = (await db.one(`select hash from schema_meta where id = 2`))?.hash
  if (mark === 'done') return 'exists'
  const busy = () => new AppError('SEEDING', 'Data contoh sedang disiapkan. Muat ulang sebentar lagi.', 503)
  const claim = `started:${Date.now()}`
  if (!mark) {
    if (await db.one(`select 1 as x from accounts limit 1`)) return 'exists'
    if (!(await db.one(`insert into schema_meta (id, hash) values (2, $1) on conflict (id) do nothing returning id`, [claim])))
      throw busy()
  } else {
    if (Date.now() - Number(mark.split(':')[1]) < STALE_MS) throw busy()
    if (!(await db.one(`update schema_meta set hash = $1 where id = 2 and hash = $2 returning id`, [claim, mark])))
      throw busy()
    await db.query(`truncate ${TABLES.join(', ')} restart identity cascade`)
  }
  await seedDemo(db, now)
  await db.query(`update schema_meta set hash = 'done' where id = 2`)
  return 'seeded'
}

/**
 * Peserta demo tambahan dari pengaturan server ("nopeg,Nama,Dinas;..."), supaya nama orang tidak ikut masuk kode.
 * Hanya menambah yang belum ada. Passwordnya sama dengan password demo.
 */
export async function addDemoPeople(db, list) {
  let added = 0
  for (const entry of String(list ?? '').split(/[;\n]/)) {
    const [nik, name, dept] = entry.split(',').map((x) => x.trim())
    if (!nik || !name || !dept) continue
    const department = await db.one(`select id from departments where code = upper($1)`, [dept])
    if (!department || await db.one(`select 1 as x from accounts where upper(username) = upper($1)`, [nik])) continue
    const hash = await hashPassword(DEMO_PASSWORD)
    await db.tx(async (q) => {
      const { id } = await q.one(
        `insert into employees (nik, full_name, department_id) values ($1,$2,$3) returning id`, [nik, name, department.id])
      await q.query(
        `insert into accounts (username, password_hash, display_name, roles, employee_id) values ($1,$2,$3,$4,$5)`,
        [nik, hash, name, ['pegawai'], id])
    })
    added++
  }
  return added
}
