// Mengisi data contoh dari server online sendiri, untuk jaringan yang tidak bisa menyambung ke database.
import { AppError } from './errors.js'
import { SCHEMA } from './schema.js'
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
