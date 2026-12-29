import { createHash } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import pg from 'pg'
import { SCHEMA } from './schema.js'

/**
 * Satu-satunya tempat yang mengenal mesin database. Bentuk yang dipakai seluruh aplikasi:
 * query(sql, params) -> rows, one(sql, params) -> row, tx(fn), close().
 * Lokal memakai PGlite (folder data/db); online memakai server PostgreSQL lewat DATABASE_URL.
 */
const wrapper = (runner) => ({
  query: async (sql, params = []) => (await runner.query(sql, params)).rows,
  one: async (sql, params = []) => (await runner.query(sql, params)).rows[0],
})

export async function openDb(path) {
  const { PGlite } = await import('@electric-sql/pglite') // tidak dimuat di server online
  if (path) mkdirSync(path, { recursive: true })
  const pglite = await PGlite.create(path)
  await pglite.exec(SCHEMA)
  return {
    ...wrapper(pglite),
    tx: (fn) => pglite.transaction((t) => fn(wrapper(t))),
    close: () => pglite.close(),
  }
}

pg.types.setTypeParser(20, Number) // bigint menjadi angka, sama seperti PGlite

const schemaHash = createHash('sha256').update(SCHEMA).digest('hex')

/** Menyiapkan tabel sekali per versi skema. Kunci advisory mencegah dua server baru menyiapkannya bersamaan. */
async function ensureSchema(pool) {
  const client = await pool.connect()
  try {
    await client.query('begin')
    await client.query('select pg_advisory_xact_lock(727001)')
    await client.query(`create table if not exists schema_meta (id integer primary key, hash text not null)`)
    const { rows } = await client.query(`select hash from schema_meta where id = 1`)
    if (rows[0]?.hash !== schemaHash) {
      await client.query(SCHEMA)
      await client.query(
        `insert into schema_meta (id, hash) values (1, $1) on conflict (id) do update set hash = excluded.hash`, [schemaHash])
    }
    await client.query('commit')
  } catch (err) {
    await client.query('rollback').catch(() => {})
    throw err
  } finally { client.release() }
}

// Hanya tabel buatan aplikasi ini; isi lain di database yang sama tidak disentuh.
const TABLES = [...SCHEMA.matchAll(/create table if not exists (\w+)/g)].map((m) => m[1]).concat('schema_meta')

/** `reset: true` menghapus seluruh tabel aplikasi. Hanya untuk mengisi ulang data contoh. */
export async function openPostgres(url, { reset = false, max = 5 } = {}) {
  const pool = new pg.Pool({ connectionString: url, max, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 15_000 })
  pool.on('error', (err) => console.error('Koneksi database terputus:', err.message))
  if (reset) await pool.query(`drop table if exists ${TABLES.join(', ')} cascade`)
  await ensureSchema(pool)
  return {
    ...wrapper(pool),
    async tx(fn) {
      const client = await pool.connect()
      try {
        await client.query('begin')
        const result = await fn(wrapper(client))
        await client.query('commit')
        return result
      } catch (err) {
        await client.query('rollback').catch(() => {})
        throw err
      } finally { client.release() }
    },
    close: () => pool.end(),
  }
}

/** Server online bila DATABASE_URL ada, selain itu folder lokal. */
export const openDatabase = (dir, options) =>
  process.env.DATABASE_URL ? openPostgres(process.env.DATABASE_URL, options) : openDb(dir)

/** Nama constraint unik yang dilanggar, atau null. */
export const uniqueViolation = (err) => (err?.code === '23505' ? err.constraint || err.message : null)
