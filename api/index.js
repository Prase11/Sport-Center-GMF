// Pintu masuk Vercel: seluruh /api/* dilayani aplikasi Express yang sama dengan versi lokal.
import { createApp } from '../server/app.js'
import { createClock } from '../server/clock.js'
import { openPostgres } from '../server/db.js'
import { AppError } from '../server/errors.js'
import { addDemoPeople, seedOnline } from '../server/seed-online.js'

let ready
function boot() {
  ready ??= (async () => {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL belum diisi di pengaturan Vercel.')
    const db = await openPostgres(process.env.DATABASE_URL)
    // Data contoh diisi sendiri hanya bila password demo sudah diatur, supaya tidak memakai password yang diketahui umum.
    if (process.env.GSC_MODE !== 'production' && process.env.GSC_DEMO_PASSWORD) await seedOnline(db)
    if (process.env.GSC_MODE !== 'production' && process.env.GSC_DEMO_PASSWORD) await addDemoPeople(db, process.env.GSC_DEMO_PEOPLE)
    if (!(await db.one(`select 1 as x from accounts limit 1`)))
      throw new AppError('NO_ACCOUNTS', 'Belum ada akun. Isi GSC_DEMO_PASSWORD di pengaturan Vercel, lalu Redeploy.', 503)
    const clock = await createClock(db, { allowSimulation: process.env.GSC_MODE !== 'production' })
    return createApp({ db, clock })
  })().catch((err) => { ready = undefined; throw err })
  return ready
}

export default async function handler(req, res) {
  try {
    const app = await boot()
    app(req, res)
  } catch (err) {
    console.error(err)
    res.statusCode = 503
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.end(JSON.stringify({ code: 'SERVER', message: err instanceof AppError ? err.message : 'Server belum siap. Coba lagi sebentar lagi.' }))
  }
}
