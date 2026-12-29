import assert from 'node:assert/strict'
import { test } from 'node:test'
import { localProvider } from '../server/auth.js'
import { openDb } from '../server/db.js'
import { dinasOf, importData } from '../server/import.js'

test('kode unit dipetakan ke dinas', () => {
  const cases = { 'TL': 'TL', 'TLN-6': 'TL', 'HLP': 'TL', 'TBI-9': 'TPB', 'TB': 'TPB', 'DFR-1': 'TA', 'TAA-2': 'TA', 'TJK-1': 'TJ', 'GA': null, 'GDPS': null, '': null }
  for (const [unit, dinas] of Object.entries(cases)) assert.equal(dinasOf(unit), dinas, unit)
})

test('impor pegawai: login memakai nopeg sebagai password, unit tanpa dinas dilewati', async () => {
  const db = await openDb()
  const result = await importData(db, [
    { nik: '100001', name: 'Contoh Satu', unit: 'TBI-9' },
    { nik: '100002', name: 'Contoh Dua', unit: 'GA' },
  ])
  assert.deepEqual(result, { imported: 1, skipped: 1 })
  assert.equal((await localProvider.verify(db, '100001', '100001')).roles[0], 'pegawai')
  assert.equal(await localProvider.verify(db, '100001', 'gsc12345'), null)
  assert.equal(await localProvider.verify(db, '100002', '100002'), null)
  assert.ok(await localProvider.verify(db, 'petugas', 'gsc12345'))
  assert.equal((await db.one(`select count(*)::int as n from bookings`)).n, 0)
})
