import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import request from 'supertest'
import { createBlock, createCommunity, updateDepartment } from '../server/admin.js'
import { createApp } from '../server/app.js'
import { createBooking, rescheduleBooking } from '../server/bookings.js'
import { checkIn, sweep } from '../server/checkin.js'
import { reviewBooking } from '../server/noshow.js'
import { createAuthSeed, DEMO_PASSWORD } from '../server/seed-accounts.js'
import { book, fails, setup, wib } from './helpers.js'

let env, app
const cookies = {}
const call = (who, method, path) => {
  const r = request(app)[method](`/api${path}`)
  return who ? r.set('Cookie', cookies[who]) : r
}

before(async () => {
  env = await setup()
  await createAuthSeed(env.db, Object.entries(env.ids).map(([nik, id]) => ({ nik, id, name: `Pegawai ${nik}` })))
  app = createApp(env)
  for (const username of ['A', 'C', 'petugas', 'admin', 'kebijakan']) {
    const res = await request(app).post('/api/login').send({ username, password: DEMO_PASSWORD }).expect(200)
    cookies[username] = res.headers['set-cookie'][0]
  }
})

test('setiap role hanya masuk ke fiturnya', async () => {
  const matrix = [
    ['get', '/my/summary?month=2027-01', ['A']],
    ['post', '/my/bookings', ['A']],
    ['get', '/gate/today', ['petugas', 'admin']],
    ['post', '/gate/checkin', ['petugas', 'admin']],
    ['get', '/staff/bookings?from=2027-01-01&to=2027-01-31', ['admin', 'kebijakan']],
    ['get', '/staff/report?month=2027-01', ['admin', 'kebijakan']],
    ['get', '/staff/reviews', ['admin', 'kebijakan']],
    ['post', '/admin/blocks', ['admin']],
    ['post', '/admin/bookings/1/cancel', ['admin']],
    ['post', '/admin/bookings/1/flag', ['admin']],
    ['put', '/admin/departments/1', ['admin']],
    ['post', '/admin/demo-reset', ['admin']],
    ['post', '/policy/reviews/1', ['kebijakan']],
    ['post', '/policy/restrictions/1/revoke', ['kebijakan']],
    ['get', '/policy/settings', ['kebijakan']],
    ['get', '/policy/audit', ['kebijakan']],
  ]
  for (const [method, path, allowed] of matrix) {
    assert.equal((await call(null, method, path)).status, 401, path)
    for (const who of ['A', 'petugas', 'admin', 'kebijakan']) {
      const { status } = await call(who, method, path).send(method === 'get' ? undefined : {})
      if (allowed.includes(who)) assert.ok(![401, 403, 500].includes(status), `${who} ${path} → ${status}`)
      else assert.equal(status, 403, `${who} ${path}`)
    }
  }
})

test('alur pegawai sampai petugas, tanpa kebocoran data', async () => {
  const { body: b } = await call('A', 'post', '/my/bookings').send({ courtId: 1, sport: 'Futsal', date: '2027-01-06', startHour: 19, slots: 2 }).expect(201)
  const cal = await call('C', 'get', '/calendar?from=2027-01-04&to=2027-01-10').expect(200)
  // Pegawai lain melihat siapa yang bermain, tetapi tidak kode bookingnya.
  assert.ok(cal.text.includes('Pegawai A') && !cal.text.includes(b.code))
  await call('C', 'get', `/my/bookings/${b.id}`).expect(404)
  await call('C', 'post', `/my/bookings/${b.id}/cancel`).expect(404)
  const lost = await call('C', 'post', '/my/bookings').send({ courtId: 1, sport: 'Futsal', date: '2027-01-06', startHour: 20, slots: 1 }).expect(409)
  assert.equal(lost.body.code, 'SLOT_TAKEN')

  const early = await call('petugas', 'post', '/gate/lookup').send({ code: b.code }).expect(409)
  assert.ok(!early.text.includes('Pegawai A'))
  await env.clock.set(wib('2027-01-06', 18, 52))
  const found = await call('petugas', 'post', '/gate/lookup').send({ code: b.code }).expect(200)
  assert.equal(found.body.employee, 'Pegawai A')
  await call('petugas', 'post', '/gate/checkin').send({ code: b.code, attendee: { type: 'booker' } }).expect(200)
  await call('petugas', 'post', '/gate/checkin').send({ code: b.code, attendee: { type: 'booker' } }).expect(409)

  const log = await call('kebijakan', 'get', `/policy/audit?search=${b.code}`).expect(200)
  assert.deepEqual(log.body.map((x) => x.action), ['booking.check_in', 'booking.create'])
  const file = await call('admin', 'get', '/staff/export?month=2027-01').buffer(true).parse((res, cb) => {
    const chunks = []; res.on('data', (c) => chunks.push(c)); res.on('end', () => cb(null, Buffer.concat(chunks)))
  }).expect(200)
  assert.equal(file.body.subarray(0, 2).toString(), 'PK')
})

test('login salah dibatasi dan input rusak tidak membuat server gagal', async () => {
  const attempt = () => request(app).post('/api/login').send({ username: 'D', password: 'salah' })
  for (let i = 0; i < 8; i++) assert.equal((await attempt()).status, 401)
  assert.equal((await attempt()).status, 429)
  await request(app).post('/api/login').set('Content-Type', 'application/json').send('{rusak').expect(400)
  await call('admin', 'get', '/staff/bookings?from=x&to=y').expect(400)
  await call('admin', 'post', '/admin/bookings/abc/cancel').send({}).expect(400)
  await call('C', 'post', '/my/bookings').send({ courtId: 'x', date: '2027-01-08', startHour: 1.5, slots: -1 }).expect(400)
  await call('A', 'get', '/tidak-ada').expect(404)
})

test('blokir sebagian jam membatalkan booking utuh tanpa sanksi dan tidak mengubah kuota terkunci', async () => {
  const { ctx, ids, db, quota } = await setup()
  const b = await createBooking(ctx, book(ids.A))
  const block = { courtId: 1, dateFrom: '2027-01-06', dateTo: '2027-01-06', startHour: 20, endHour: 21, reason: 'Lampu rusak' }
  await fails(createBlock(ctx, block), 'AFFECTS_BOOKINGS')
  assert.equal((await quota('TL')).consumed, 2)
  assert.equal((await createBlock(ctx, { ...block, confirmCodes: [b.code] })).cancelled, 1)
  assert.deepEqual(await quota('TL'), { allocated: 200, consumed: 0 })
  assert.equal((await db.query(`select 1 from restrictions`)).length, 0)
  await fails(createBooking(ctx, book(ids.C)), 'BLOCKED')
  await createBooking(ctx, book(ids.A, { startHour: 19, slots: 1 }))
})

test('perubahan headcount tidak menyentuh kuota yang terkunci, dan jadwal komunitas menolak bentrok', async () => {
  const { ctx, ids, db, quota } = await setup()
  const tl = await db.one(`select id, name from departments where code = 'TL'`)
  await updateDepartment(ctx, { id: tl.id, name: tl.name, headcount: 1, active: true })
  assert.equal((await quota('TL')).allocated, 200)
  await createBooking(ctx, book(ids.A, { courtId: 2 }))
  const community = { courtId: 2, label: 'Badminton', weekday: 3, startHour: 19, endHour: 21, effectiveFrom: '2027-01-01' }
  await fails(createCommunity(ctx, community), 'HAS_BOOKINGS')
  await createCommunity(ctx, { ...community, effectiveFrom: '2027-02-01' })
  await fails(createCommunity(ctx, { ...community, effectiveFrom: '2027-03-01' }), 'OVERLAP')
})

test('reset data demo mengosongkan booking dan kuota terpakai, hanya untuk admin dan bukan di produksi', async () => {
  const e = await setup()
  await createAuthSeed(e.db, Object.entries(e.ids).map(([nik, id]) => ({ nik, id, name: `Pegawai ${nik}` })))
  const demo = createApp(e)
  const as = {}
  for (const username of ['A', 'petugas', 'admin', 'kebijakan'])
    as[username] = (await request(demo).post('/api/login').send({ username, password: DEMO_PASSWORD }).expect(200)).headers['set-cookie'][0]
  const reset = (who, confirm, target = demo) => request(target).post('/api/admin/demo-reset').set('Cookie', as[who]).send({ confirm })
  const count = async (table) => (await e.db.one(`select count(*)::int as n from ${table}`)).n

  // Satu booking dipindah (menunjuk penggantinya), satu check-in, satu No-Show yang membekukan.
  const old = await createBooking(e.ctx, book(e.ids.A))
  const moved = await rescheduleBooking(e.ctx, { bookingId: old.id, employeeId: e.ids.A, ...book(e.ids.A, { startHour: 17 }) , courtId: 3, sport: 'Mini Soccer' })
  const missed = await createBooking(e.ctx, book(e.ids.C))
  await e.clock.set(wib('2027-01-06', 17, 5))
  await checkIn(e.ctx, { code: moved.code, attendee: { type: 'booker' } })
  await e.clock.set(wib('2027-01-06', 21))
  await sweep(e)
  await reviewBooking(e.ctx, { bookingId: missed.id, decision: 'no_show', reason: 'Tidak datang' })
  assert.equal(await count('restrictions'), 1)
  assert.equal(await count('checkins'), 1)

  for (const who of ['A', 'petugas', 'kebijakan']) await reset(who, 'RESET').expect(403)
  await reset('admin', 'reset').expect(400)
  await reset('admin', undefined).expect(400)
  const production = createApp({ ...e, clock: { ...e.clock, allowSimulation: false } })
  await reset('admin', 'RESET', production).expect(403)
  assert.equal(await count('bookings'), 3)

  const kept = ['employees', 'accounts', 'departments', 'courts', 'community_schedules', 'department_quotas']
  const before = await Promise.all(kept.map(count))
  const audits = await count('audit_log')
  assert.deepEqual((await reset('admin', 'RESET').expect(200)).body, { bookings: 3 })
  for (const table of ['bookings', 'booking_slots', 'checkins', 'restrictions']) assert.equal(await count(table), 0, table)
  assert.deepEqual(await Promise.all(kept.map(count)), before)
  assert.deepEqual(await e.quota('TL'), { allocated: 200, consumed: 0 })
  assert.equal(await count('audit_log'), audits + 1)
  assert.equal((await e.db.one(`select action from audit_log order by id desc limit 1`)).action, 'demo.reset')

  // Pegawai yang tadinya dibekukan bisa booking lagi.
  await createBooking(e.ctx, book(e.ids.C, { date: '2027-01-07' }))
  assert.equal((await e.quota('TJ')).consumed, 2)
})
