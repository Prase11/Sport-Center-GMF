<script setup>
import { onMounted, ref, watch } from 'vue'
import { api } from '../../api.js'
import { dateTime } from '../../format.js'

const LABEL = {
  'booking.create': 'Booking dibuat', 'booking.cancelled_user': 'Dibatalkan atau dipindah pegawai', 'booking.cancelled_admin': 'Dibatalkan admin',
  'booking.review': 'Masuk pemeriksaan', 'booking.check_in': 'Check-in', 'booking.excused': 'Dibebaskan (kendala GSC)',
  'no_show.propose': 'No-Show diajukan', 'no_show.review': 'No-Show diputuskan', 'restriction.create': 'Pembekuan dibuat', 'restriction.revoke': 'Pembekuan dicabut',
  'quota.lock': 'Kuota dikunci', 'block.create': 'Blokir dibuat', 'block.lift': 'Blokir dibuka', 'community.create': 'Jadwal komunitas ditambah',
  'community.end': 'Jadwal komunitas diakhiri', 'court.update': 'Lapangan diubah', 'department.update': 'Dinas diubah', 'settings.update': 'Pengaturan diubah',
  'report.export': 'Laporan diekspor', 'clock.simulate': 'Jam simulasi diubah', 'demo.reset': 'Data demo direset',
}
const rows = ref([])
const search = ref('')
const more = ref(false)
const error = ref('')

async function load(append = false) {
  const query = new URLSearchParams({ search: search.value })
  if (append && rows.value.length) query.set('before', rows.value.at(-1).id)
  try {
    const page = await api(`/policy/audit?${query}`)
    rows.value = append ? [...rows.value, ...page] : page
    more.value = page.length === 50
    error.value = ''
  } catch (err) { error.value = err.message }
}
onMounted(() => load())
let typing
watch(search, () => { clearTimeout(typing); typing = setTimeout(() => load(), 300) })

/** Hanya nilai yang berubah, supaya baris mudah dibaca. */
function detail({ before, after }) {
  const show = (v) => (v === null || v === undefined ? '–' : typeof v === 'object' ? JSON.stringify(v) : String(v))
  return Object.entries(after ?? {}).filter(([k, v]) => !before || show(before[k]) !== show(v))
    .map(([k, v]) => (before && k in before ? `${k}: ${show(before[k])} → ${show(v)}` : `${k}: ${show(v)}`)).join(', ')
}
</script>

<template>
  <section class="card">
    <h2 class="card-title">Audit log</h2>
    <label class="field search">Cari<input v-model="search" type="search" placeholder="Nama, tindakan, atau kode booking" /></label>
    <div v-if="error" class="alert bad" role="alert">{{ error }}</div>
    <div class="table-wrap">
      <table class="data">
        <thead><tr><th>Waktu (WIB)</th><th>Pelaku</th><th>Tindakan</th><th>Objek</th><th>Rincian</th></tr></thead>
        <tbody><tr v-for="r in rows" :key="r.id">
          <td class="nowrap">{{ dateTime(r.at) }}</td><td>{{ r.actor }}</td><td>{{ LABEL[r.action] ?? r.action }}</td><td class="nowrap">{{ r.entity_id }}</td><td class="detail">{{ detail(r) }}</td>
        </tr></tbody>
      </table>
    </div>
    <p v-if="!rows.length && !error" class="empty">Tidak ada catatan yang cocok.</p>
    <div v-if="more"><button class="btn" type="button" @click="load(true)">Muat lebih banyak</button></div>
  </section>
</template>

<style scoped>
.search { max-width: 320px; }
.nowrap { white-space: nowrap; }
.detail { color: var(--muted); overflow-wrap: anywhere; min-width: 200px; }
</style>
