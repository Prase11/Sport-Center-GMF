import http from 'node:http'
import https from 'node:https'
import { resolve } from 'node:path'
import { lockDueQuotas } from './admin.js'
import { createApp } from './app.js'
import { ensureCertificates } from './cert.js'
import { sweep } from './checkin.js'
import { createClock } from './clock.js'
import { openDatabase } from './db.js'
import { seedDemo } from './seed.js'

const PORT = Number(process.env.PORT ?? 3000)
const HTTPS_PORT = Number(process.env.HTTPS_PORT ?? 3443)
const local = process.env.GSC_MODE !== 'production'

let app = (_req, res) => { res.statusCode = 503; res.end('GSC Booking sedang disiapkan...') }
const handler = (req, res) => app(req, res)
const listen = (server, port, host) => new Promise((ok, fail) => {
  server.once('error', fail)
  server.listen(port, host, ok)
})

// Port diambil sebelum database dibuka: hanya satu proses boleh memegang folder data.
const web = http.createServer(handler)
try {
  await listen(web, PORT, '127.0.0.1')
} catch (err) {
  console.error(err.code === 'EADDRINUSE'
    ? `Port ${PORT} sudah dipakai. Mungkin aplikasi sudah berjalan di jendela lain.` : err)
  process.exit(1)
}

const db = await openDatabase(resolve(process.env.GSC_DATA ?? 'data/db'))
if (local && !(await db.one(`select 1 as x from accounts limit 1`))) {
  console.log('Menyiapkan data contoh, mohon tunggu...')
  await seedDemo(db)
}
const clock = await createClock(db, { allowSimulation: local })
const tls = ensureCertificates(resolve('certs'))
app = createApp({ db, clock, distDir: resolve('dist'), caFile: tls.caFile })

const secure = https.createServer({ key: tls.key, cert: tls.cert }, handler)
// Kalender menyegarkan diri tiap 10 detik. Sambungan dibiarkan terbuka agar tidak semua orang
// menyambung ulang pada detik yang sama saat window dibuka.
web.keepAliveTimeout = secure.keepAliveTimeout = 65_000
let lan = true
await listen(secure, HTTPS_PORT, '0.0.0.0').catch((err) => { lan = false; console.error('HTTPS tidak bisa dibuka:', err.message) })

async function housekeeping() {
  try {
    await sweep({ db, clock })
    await db.tx((q) => lockDueQuotas(q, { db, clock }))
  } catch (err) { console.error('Tugas berkala gagal:', err) }
}
await housekeeping()
const timer = setInterval(housekeeping, 30_000)

console.log(`\nGSC Booking siap`)
console.log(`  Laptop ini  : http://localhost:${PORT}`)
if (lan) for (const ip of tls.addresses) console.log(`  HP / Wi-Fi  : https://${ip}:${HTTPS_PORT}`)
if (clock.simulated) console.log(`  Jam simulasi: ${clock.now().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB`)
console.log(`  Hentikan dengan Ctrl+C\n`)

let closing = false
async function shutdown() {
  if (closing) return
  closing = true
  clearInterval(timer)
  web.close(); secure.close()
  await db.close()
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
