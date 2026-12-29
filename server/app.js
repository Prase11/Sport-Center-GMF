import { existsSync } from 'node:fs'
import { join } from 'node:path'
import express from 'express'
import * as admin from './admin.js'
import { createAuth } from './auth.js'
import { BOOKING_SELECT, adminCancelBooking, cancelBooking, createBooking, getBooking, rescheduleBooking } from './bookings.js'
import { calendar } from './calendar.js'
import { checkIn, lookupCode, sweep } from './checkin.js'
import { AppError, invalid, notFound } from './errors.js'
import { flagNoShow, reviewBooking, revokeRestriction } from './noshow.js'
import { quotaFor } from './quota.js'
import { exportExcel, listBookings, monthReport } from './reports.js'
import { windowOpenAt } from './rules.js'
import { SETTING_DEFS, getSettings } from './settings.js'
import { addDays, isDate, isMonth, wibParts } from './time.js'
import { audit } from './audit.js'

const ROLE = { employee: 'pegawai', gate: 'petugas', admin: 'admin', policy: 'kebijakan' }

const idOf = (value) => {
  const n = Number(value)
  if (!Number.isInteger(n) || n < 1 || n > 2_147_483_647) throw invalid('ID tidak valid')
  return n
}
const monthOf = (value) => { if (!isMonth(value)) throw invalid('Bulan tidak valid'); return value }
function rangeOf({ from, to }, maxDays) {
  if (!isDate(from) || !isDate(to) || to < from || addDays(from, maxDays) < to) throw invalid('Rentang tanggal tidak valid')
  return [from, to]
}
/** "Andi Pratama" menjadi "Andi P." untuk daftar petugas. */
const shortName = (name) => {
  const [first, ...rest] = name.split(' ')
  return rest.length ? `${first} ${rest.at(-1)[0]}.` : first
}

export function createApp({ db, clock, distDir, caFile }) {
  const app = express()
  const auth = createAuth(db)
  const ctx = (req) => ({ db, clock, actor: `${req.user.display_name} (${req.user.username})` })

  app.disable('x-powered-by')
  // Di Vercel, alamat pengunjung dan https datang lewat proxy.
  if (process.env.VERCEL) app.set('trust proxy', true)
  app.use((_req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'same-origin',
      'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
    })
    next()
  })

  const api = express.Router()
  api.use(express.json({ limit: '50kb' }))
  api.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next() })

  api.post('/login', async (req, res) => { await auth.login(req, res); res.json({ ok: true }) })
  api.post('/logout', async (req, res) => { await auth.logout(req, res); res.json({ ok: true }) })
  api.use(auth.required)

  // Status "perlu diperiksa" diperbarui paling sering tiap 5 detik, bukan di tiap permintaan.
  // Kuota bulan yang window-nya sudah dibuka dikunci tiap 30 detik. Di server online tidak ada pencatat waktu tetap,
  // jadi tugas ini ikut berjalan saat ada permintaan.
  let lastSweep = 0
  let lastLock = 0
  api.use(async (_req, _res, next) => {
    if (Date.now() - lastSweep > 5000) { lastSweep = Date.now(); await sweep({ db, clock }) }
    if (Date.now() - lastLock > 30_000) { lastLock = Date.now(); await db.tx((q) => admin.lockDueQuotas(q, { db, clock })) }
    next()
  })

  api.get('/me', async (req, res) => {
    const { username, display_name, roles, department, nik } = req.user
    res.json({
      username, name: display_name, roles, department, nik, serverNow: clock.now(),
      simulated: clock.simulated, allowSimulation: clock.allowSimulation, settings: await getSettings(db),
    })
  })

  api.get('/calendar', async (req, res) => {
    const [from, to] = rangeOf(req.query, 45)
    const showBooker = req.user.roles.some((r) => r === ROLE.admin || r === ROLE.policy)
    res.json({ serverNow: clock.now(), ...(await calendar(ctx(req), from, to, { employeeId: req.user.employee_id, showBooker })) })
  })

  // ---- Pegawai ----
  const my = express.Router()
  my.use(auth.role(ROLE.employee))
  const slotInput = (body) => ({ courtId: body?.courtId, date: body?.date, startHour: body?.startHour, slots: body?.slots, sport: body?.sport })
  const mine = async (req) => {
    const b = await getBooking(db, idOf(req.params.id))
    if (b?.employee_id !== req.user.employee_id) throw notFound('Booking tidak ditemukan')
    return b
  }
  my.get('/summary', async (req, res) => {
    const month = monthOf(req.query.month)
    const s = await getSettings(db)
    const employeeId = req.user.employee_id
    const quota = await quotaFor(db, month, s)
    const own = quota.departments.find((d) => d.id === req.user.department_id)
    const used = await db.one(`select id, code from bookings where employee_id = $1 and month = $2 and uses_entitlement`, [employeeId, month])
    const frozen = await db.one(`select reason from restrictions where employee_id = $1 and month = $2 and status = 'active'`, [employeeId, month])
    const second = String(s.window2StartDay).padStart(2, '0')
    res.json({
      month, usedBooking: used ?? null, frozen: frozen ?? null,
      quota: { locked: quota.locked, allocated: own?.allocated ?? 0, consumed: own?.consumed ?? 0 },
      windows: [windowOpenAt(`${month}-01`, s), windowOpenAt(`${month}-${second}`, s)],
    })
  })
  my.get('/bookings', async (req, res) => {
    const restrictions = await db.query(
      `select r.month, r.reason, r.status, r.revoke_reason, b.code from restrictions r join bookings b on b.id = r.booking_id
        where r.employee_id = $1 order by r.month desc`, [req.user.employee_id])
    res.json({
      bookings: await db.query(`${BOOKING_SELECT} where b.employee_id = $1 order by b.starts_at desc, b.id desc limit 100`, [req.user.employee_id]),
      restrictions,
    })
  })
  my.get('/bookings/:id', async (req, res) => res.json(await mine(req)))
  my.post('/bookings', async (req, res) =>
    res.status(201).json(await createBooking(ctx(req), { employeeId: req.user.employee_id, ...slotInput(req.body) })))
  my.post('/bookings/:id/cancel', async (req, res) =>
    res.json(await cancelBooking(ctx(req), { bookingId: idOf(req.params.id), employeeId: req.user.employee_id })))
  my.post('/bookings/:id/reschedule', async (req, res) =>
    res.status(201).json(await rescheduleBooking(ctx(req),
      { bookingId: idOf(req.params.id), employeeId: req.user.employee_id, ...slotInput(req.body) })))
  api.use('/my', my)

  // ---- Petugas (Admin GSC sebagai cadangan) ----
  const gate = express.Router()
  gate.use(auth.role(ROLE.gate, ROLE.admin))
  const gateView = (b) => ({
    code: b.code, status: b.status, employee: b.employee_name, nik: b.nik, department: b.department, court: b.court,
    courtShort: b.court_short, sport: b.sport, date: b.date, startHour: b.start_hour, endHour: b.end_hour, checkinFrom: b.checkin_from,
    checkinTo: b.checkin_to, verifiedAt: b.verified_at, attendee: b.attendee_name,
  })
  gate.get('/today', async (_req, res) => {
    const { date } = wibParts(clock.now())
    const rows = await listBookings(db, { from: date, to: date, status: ['confirmed', 'checked_in', 'review', 'no_show', 'excused'] })
    res.json({ date, bookings: rows.map((b) => ({ ...gateView(b), employee: shortName(b.employee_name), nik: undefined })) })
  })
  gate.post('/lookup', async (req, res) => res.json(gateView(await lookupCode(ctx(req), req.body?.code))))
  gate.post('/checkin', async (req, res) =>
    res.json(gateView(await checkIn(ctx(req), { code: req.body?.code, attendee: req.body?.attendee }))))
  api.use('/gate', gate)

  // ---- Dibaca Admin GSC dan Admin Kebijakan ----
  const staff = express.Router()
  staff.use(auth.role(ROLE.admin, ROLE.policy))
  staff.get('/bookings', async (req, res) => {
    const [from, to] = rangeOf(req.query, 400)
    const status = req.query.status ? String(req.query.status).split(',') : undefined
    res.json(await listBookings(db, { from, to, status, search: String(req.query.search ?? '').trim().slice(0, 60) }))
  })
  staff.get('/report', async (req, res) => res.json(await monthReport(db, monthOf(req.query.month))))
  staff.get('/export', async (req, res) => {
    const month = monthOf(req.query.month)
    const file = await exportExcel(db, month)
    await audit(db, ctx(req), 'report.export', 'report', month)
    res.attachment(`GSC-Booking-${month}.xlsx`)
      .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(file)
  })
  staff.get('/reviews', async (_req, res) => res.json(await db.query(`${BOOKING_SELECT} where b.status = 'review' order by b.starts_at`)))
  staff.get('/restrictions', async (_req, res) => res.json(await db.query(
    `select r.*, e.full_name as employee, e.nik, d.code as department, b.code
       from restrictions r join employees e on e.id = r.employee_id
       join departments d on d.id = e.department_id join bookings b on b.id = r.booking_id
      order by r.status, r.month desc, r.id desc limit 500`)))
  staff.get('/courts', async (_req, res) => res.json(await admin.listCourts(db)))
  api.use('/staff', staff)

  // ---- Admin GSC ----
  const gsc = express.Router()
  gsc.use(auth.role(ROLE.admin))
  gsc.post('/bookings/:id/cancel', async (req, res) =>
    res.json(await adminCancelBooking(ctx(req), { bookingId: idOf(req.params.id), reason: req.body?.reason })))
  gsc.post('/bookings/:id/flag', async (req, res) =>
    res.json(await flagNoShow(ctx(req), { bookingId: idOf(req.params.id), note: req.body?.note })))
  gsc.get('/blocks', async (_req, res) => res.json(await admin.listBlocks(db)))
  gsc.post('/blocks', async (req, res) => res.status(201).json(await admin.createBlock(ctx(req), req.body ?? {})))
  gsc.post('/blocks/:id/lift', async (req, res) => {
    await admin.liftBlock(ctx(req), { id: idOf(req.params.id), reason: req.body?.reason }); res.json({ ok: true })
  })
  gsc.get('/community', async (_req, res) => res.json(await admin.listCommunity(db)))
  gsc.post('/community', async (req, res) => res.status(201).json(await admin.createCommunity(ctx(req), req.body ?? {})))
  gsc.post('/community/:id/end', async (req, res) => {
    await admin.endCommunity(ctx(req), { id: idOf(req.params.id), lastDate: req.body?.lastDate }); res.json({ ok: true })
  })
  gsc.put('/courts/:id', async (req, res) => {
    await admin.updateCourt(ctx(req), { ...req.body, id: idOf(req.params.id) }); res.json({ ok: true })
  })
  gsc.get('/departments', async (_req, res) =>
    res.json(await db.query(`select id, code, name, headcount, active from departments order by headcount desc, code`)))
  gsc.put('/departments/:id', async (req, res) => {
    await admin.updateDepartment(ctx(req), { ...req.body, id: idOf(req.params.id) }); res.json({ ok: true })
  })
  gsc.post('/demo-reset', async (req, res) => res.json(await admin.resetDemo(ctx(req), { confirm: req.body?.confirm })))
  api.use('/admin', gsc)

  // ---- Admin Kebijakan ----
  const policy = express.Router()
  policy.use(auth.role(ROLE.policy))
  policy.post('/reviews/:id', async (req, res) =>
    res.json(await reviewBooking(ctx(req), {
      bookingId: idOf(req.params.id), decision: req.body?.decision, reason: req.body?.reason, gscFault: req.body?.gscFault === true,
    })))
  policy.post('/restrictions/:id/revoke', async (req, res) =>
    res.json(await revokeRestriction(ctx(req), { id: idOf(req.params.id), reason: req.body?.reason })))
  policy.get('/settings', async (_req, res) => {
    const values = await getSettings(db)
    res.json(Object.entries(SETTING_DEFS).map(([key, [initial, min, max, label]]) => ({ key, label, min, max, initial, value: values[key] })))
  })
  policy.put('/settings', async (req, res) => res.json(await admin.updateSettings(ctx(req), req.body)))
  policy.get('/audit', async (req, res) => {
    const before = req.query.before ? idOf(req.query.before) : 2_147_483_647
    const search = `%${String(req.query.search ?? '').trim().slice(0, 60).replace(/[\\%_]/g, '\\$&')}%`
    res.json(await db.query(
      `select * from audit_log where id < $1 and (actor ilike $2 or action ilike $2 or entity_id ilike $2)
        order by id desc limit 50`, [before, search]))
  })
  policy.put('/clock', async (req, res) => {
    if (!clock.allowSimulation) throw new AppError('FORBIDDEN', 'Jam simulasi hanya tersedia di mode lokal.', 403)
    const at = req.body?.at ? new Date(req.body.at) : null
    if (at && Number.isNaN(at.getTime())) throw invalid('Waktu tidak valid')
    const before = clock.now()
    await clock.set(at)
    await audit(db, ctx(req), 'clock.simulate', 'clock', 'local', { at: before }, { at: clock.now(), simulated: clock.simulated })
    await sweep({ db, clock })
    res.json({ serverNow: clock.now(), simulated: clock.simulated })
  })
  api.use('/policy', policy)

  api.use((_req, _res) => { throw notFound('Alamat API tidak ditemukan') })
  app.use('/api', api)

  if (caFile && existsSync(caFile))
    app.get('/gsc-ca.crt', (_req, res) => res.type('application/x-x509-ca-cert').sendFile(caFile))

  if (distDir) {
    app.use('/assets', express.static(join(distDir, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }))
    app.use(express.static(distDir, { setHeaders: (res) => res.set('Cache-Control', 'no-cache') }))
    app.get('/{*path}', (_req, res) => res.set('Cache-Control', 'no-cache').sendFile(join(distDir, 'index.html')))
  }

  app.use((err, _req, res, _next) => {
    if (err instanceof AppError) return res.status(err.status).json({ code: err.code, message: err.message, details: err.details })
    if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ code: 'INVALID', message: 'Permintaan tidak valid.' })
    console.error(err)
    res.status(500).json({ code: 'SERVER', message: 'Terjadi gangguan di server. Coba lagi.' })
  })
  return app
}
