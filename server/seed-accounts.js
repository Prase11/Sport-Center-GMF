import { hashPassword } from './auth.js'

// Di server online, atur GSC_DEMO_PASSWORD agar tidak memakai password contoh yang diketahui umum.
export const DEMO_PASSWORD = process.env.GSC_DEMO_PASSWORD || 'gsc12345'

export async function createAuthSeed(db, employees) {
  const hash = await hashPassword(DEMO_PASSWORD) // satu hash untuk semua akun contoh
  const add = (username, name, roles, employeeId = null) => db.query(
    `insert into accounts (username, password_hash, display_name, roles, employee_id) values ($1,$2,$3,$4,$5)`,
    [username, hash, name, roles, employeeId])
  for (const e of employees) await add(e.nik, e.name, ['pegawai'], e.id)
  await add('petugas', 'Petugas GSC', ['petugas'])
  await add('admin', 'Admin GSC', ['admin'])
  await add('kebijakan', 'Admin Kebijakan', ['kebijakan'])
}
