import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { AppError } from './errors.js'

const derive = promisify(scrypt)
const SESSION_HOURS = 12
const COOKIE = 'gsc_sid'
const MAX_FAILURES = 8
const LOCK_MS = 5 * 60_000

export async function hashPassword(password) {
  const salt = randomBytes(16)
  return `${salt.toString('hex')}:${(await derive(password, salt, 32)).toString('hex')}`
}
async function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(':').map((x) => Buffer.from(x, 'hex'))
  return timingSafeEqual(hash, await derive(password, salt, 32))
}
const DUMMY = `${'00'.repeat(16)}:${'00'.repeat(32)}`

/**
 * Penyedia login sementara. Login GMF/SSO menggantikan fungsi ini: terima kredensial,
 * kembalikan baris `accounts` yang cocok atau null. Sisa aplikasi tidak berubah.
 */
export const localProvider = {
  async verify(db, username, password) {
    const account = await db.one(`select * from accounts where upper(username) = upper($1) and active`, [username])
    const ok = await verifyPassword(password, account?.password_hash ?? DUMMY)
    return ok ? account ?? null : null
  },
}

const tokenHash = (token) => createHash('sha256').update(token).digest('hex')
const readCookie = (req) =>
  (req.headers.cookie ?? '').split(';').map((c) => c.trim()).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1)

export function createAuth(db, provider = localProvider) {
  const failures = new Map()

  const cookie = (req, token, maxAge) =>
    `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${req.secure ? '; Secure' : ''}`

  async function login(req, res) {
    const username = String(req.body?.username ?? '').trim()
    const password = String(req.body?.password ?? '')
    if (!username || !password || password.length > 200)
      throw new AppError('INVALID', 'Isi ID pegawai dan password.', 400)
    const key = `${req.ip}|${username.toUpperCase()}`
    const past = failures.get(key)
    if (past && past.count >= MAX_FAILURES && Date.now() < past.until)
      throw new AppError('LOCKED', 'Terlalu banyak percobaan. Coba lagi dalam 5 menit.', 429)

    const account = await provider.verify(db, username, password)
    if (!account) {
      const count = past && Date.now() < past.until ? past.count + 1 : 1
      if (failures.size > 10_000) failures.clear()
      failures.set(key, { count, until: Date.now() + LOCK_MS })
      throw new AppError('BAD_LOGIN', 'ID pegawai atau password salah.', 401)
    }
    failures.delete(key)
    const token = randomBytes(32).toString('hex')
    await db.query(`delete from sessions where expires_at < now()`)
    await db.query(`insert into sessions (token_hash, account_id, expires_at) values ($1, $2, $3)`,
      [tokenHash(token), account.id, new Date(Date.now() + SESSION_HOURS * 3600_000)])
    res.setHeader('Set-Cookie', cookie(req, token, SESSION_HOURS * 3600))
  }

  async function logout(req, res) {
    const token = readCookie(req)
    if (token) await db.query(`delete from sessions where token_hash = $1`, [tokenHash(token)])
    res.setHeader('Set-Cookie', cookie(req, '', 0))
  }

  async function required(req, _res, next) {
    const token = readCookie(req)
    const user = token && await db.one(
      `select a.id, a.username, a.display_name, a.roles, a.employee_id, e.nik, d.code as department, d.id as department_id
         from sessions s join accounts a on a.id = s.account_id
         left join employees e on e.id = a.employee_id left join departments d on d.id = e.department_id
        where s.token_hash = $1 and s.expires_at > now() and a.active`, [tokenHash(token)])
    if (!user) throw new AppError('UNAUTHENTICATED', 'Sesi berakhir. Silakan login lagi.', 401)
    req.user = user
    next()
  }

  const role = (...allowed) => (req, _res, next) => {
    if (!req.user.roles.some((r) => allowed.includes(r)))
      throw new AppError('FORBIDDEN', 'Anda tidak memiliki akses ke fitur ini.', 403)
    next()
  }

  return { login, logout, required, role }
}
