import { mkdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { SCHEMA } from './schema.js'

/**
 * Satu-satunya tempat yang mengenal PGlite. Untuk pindah ke server PostgreSQL,
 * sediakan objek dengan bentuk yang sama: query(sql, params) -> rows, tx(fn), close().
 */
export async function openDb(path) {
  if (path) mkdirSync(path, { recursive: true })
  const pg = await PGlite.create(path)
  await pg.exec(SCHEMA)
  const wrap = (runner) => ({
    query: async (sql, params = []) => (await runner.query(sql, params)).rows,
    one: async (sql, params = []) => (await runner.query(sql, params)).rows[0],
  })
  return {
    ...wrap(pg),
    tx: (fn) => pg.transaction((t) => fn(wrap(t))),
    close: () => pg.close(),
  }
}

/** Nama constraint unik yang dilanggar, atau null. */
export const uniqueViolation = (err) => (err?.code === '23505' ? err.constraint || err.message : null)
