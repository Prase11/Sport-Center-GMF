// Pintu masuk Vercel: seluruh /api/* dilayani aplikasi Express yang sama dengan versi lokal.
import { createApp } from '../server/app.js'
import { createClock } from '../server/clock.js'
import { openPostgres } from '../server/db.js'

let ready
function boot() {
  ready ??= (async () => {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL belum diisi di pengaturan Vercel.')
    const db = await openPostgres(process.env.DATABASE_URL)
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
    res.end(JSON.stringify({ code: 'SERVER', message: 'Server belum siap. Coba lagi sebentar lagi.' }))
  }
}
