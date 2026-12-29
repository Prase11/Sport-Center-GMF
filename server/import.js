// Mengisi aplikasi dengan data pegawai asli dari Excel Kekuatan Pegawai (kolom Nopeg, Full Name, Unit).
// KHUSUS UJI COBA LOKAL: password setiap pegawai sama dengan nopegnya.
import { existsSync, renameSync } from 'node:fs'
import { connect } from 'node:net'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { hashPassword } from './auth.js'
import { openDb } from './db.js'
import { DEPARTMENTS, seedBase } from './seed-base.js'
import { createAuthSeed } from './seed-accounts.js'

const DEFAULT_FILE = 'Kekuatan Pegawai 30 November 2026.xlsx'
// Pengelompokan ini disimpulkan dari headcount yang cocok persis; perlu dipastikan HC.
const STATIONS = ['HLP', 'JOG', 'PLM', 'BDJ', 'BTH', 'SRG', 'PNK', 'LOP', 'DJJ', 'PKU', 'MDC', 'PDG', 'SOC', 'KOE', 'TKG', 'BTJ', 'SOQ', 'DJB', 'AMQ']
const CODES = DEPARTMENTS.map(([code]) => code).sort((a, b) => b.length - a.length)

/** Kode dinas dari kode unit, atau null bila unit tidak termasuk dinas mana pun. */
export function dinasOf(unit) {
  const u = String(unit ?? '').trim().toUpperCase()
  if (u.startsWith('TB')) return 'TPB'
  if (u.startsWith('DFR')) return 'TA'
  if (STATIONS.includes(u.split(/[-\s/]/)[0])) return 'TL'
  return CODES.find((code) => u.startsWith(code)) ?? null
}

/** Mengisi database kosong. Akun petugas, admin, dan kebijakan tetap memakai password contoh. */
export async function importData(db, rows, onProgress = () => {}) {
  await seedBase(db)
  await createAuthSeed(db, [])
  const departments = new Map((await db.query(`select id, code from departments`)).map((d) => [d.code, d.id]))
  const people = rows.filter((r) => r.nik && r.name && dinasOf(r.unit))
  const BATCH = 100
  for (let i = 0; i < people.length; i += BATCH) {
    const batch = people.slice(i, i + BATCH)
    const hashes = await Promise.all(batch.map((p) => hashPassword(p.nik)))
    await db.tx(async (q) => {
      for (const [n, p] of batch.entries()) {
        const { id } = await q.one(
          `insert into employees (nik, full_name, department_id) values ($1,$2,$3) returning id`,
          [p.nik, p.name, departments.get(dinasOf(p.unit))])
        await q.query(
          `insert into accounts (username, password_hash, display_name, roles, employee_id) values ($1,$2,$3,$4,$5)`,
          [p.nik, hashes[n], p.name, ['pegawai'], id])
      }
    })
    onProgress(i + batch.length, people.length)
  }
  return { imported: people.length, skipped: rows.length - people.length }
}

async function readRows(file) {
  const { default: readXlsxFile } = await import('read-excel-file/node')
  const result = await readXlsxFile(file)
  const table = result[0]?.data ?? result
  const [head, ...body] = table
  const column = (name) => {
    const i = head.findIndex((h) => String(h).trim().toLowerCase() === name.toLowerCase())
    if (i < 0) throw new Error(`Kolom "${name}" tidak ada di file Excel.`)
    return i
  }
  const [nik, name, unit] = ['Nopeg', 'Full Name', 'Unit'].map(column)
  return body.map((r) => ({ nik: String(r[nik] ?? '').trim(), name: String(r[name] ?? '').trim(), unit: r[unit] }))
}

const serverRunning = (port) => new Promise((done) => {
  const socket = connect({ port, host: '127.0.0.1' })
  socket.once('connect', () => { socket.destroy(); done(true) })
  socket.once('error', () => done(false))
})

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const stop = (message) => { console.error(message); process.exit(1) }
  if (process.env.DATABASE_URL) stop('Data pegawai asli hanya boleh dimasukkan ke laptop ini, bukan ke database online.')
  if (process.env.GSC_MODE === 'production') stop('Impor dengan password = nopeg tidak boleh dipakai di mode produksi.')
  if (await serverRunning(Number(process.env.PORT ?? 3000)))
    stop('Aplikasi sedang berjalan. Hentikan dulu (Ctrl+C), lalu ulangi npm run import.')
  const file = resolve(process.argv[2] ?? DEFAULT_FILE)
  if (!existsSync(file)) stop(`File tidak ditemukan: ${file}`)
  const rows = await readRows(file)

  const dir = resolve(process.env.GSC_DATA ?? 'data/db')
  if (existsSync(dir)) {
    const backup = `${dir}-cadangan-${new Date().toISOString().replace(/[:.]/g, '-')}`
    renameSync(dir, backup)
    console.log(`Data lama disimpan di ${backup}`)
  }
  const db = await openDb(dir)
  const result = await importData(db, rows, (done, total) => process.stdout.write(`\rMembuat akun ${done}/${total}...`))
  await db.close()
  console.log(`\nSelesai: ${result.imported} pegawai bisa login (password = nopeg), ${result.skipped} dilewati karena unitnya bukan dinas.`)
}
