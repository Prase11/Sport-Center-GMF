<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { api } from '../../api.js'
import { STATUS, hours, monthYear, number, shortName, wibDate } from '../../format.js'
import { store } from '../../store.js'

const today = computed(() => wibDate(store.now))
const month = computed(() => today.value.slice(0, 7))
const report = ref(null)
const bookings = ref([])
const pending = ref([])
const error = ref('')

async function load() {
  try {
    [report.value, bookings.value, pending.value] = await Promise.all([
      api(`/staff/report?month=${month.value}`),
      api(`/staff/bookings?from=${today.value}&to=${today.value}&status=confirmed,checked_in,review,no_show,excused`),
      api('/staff/reviews'),
    ])
    error.value = ''
  } catch (err) { error.value = err.message }
}
let timer
onMounted(() => { load(); timer = setInterval(() => { if (!document.hidden) load() }, 30_000) })
onUnmounted(() => clearInterval(timer))
</script>

<template>
  <div v-if="error" class="alert bad" role="alert">{{ error }}</div>
  <template v-if="report">
    <div class="stats">
      <div class="card stat"><span class="card-title">Slot kapasitas</span><strong>{{ number(report.quota.capacity) }}</strong><span class="note">{{ monthYear(month) }}</span></div>
      <div class="card stat"><span class="card-title">Slot terpesan</span><strong>{{ number(report.bookedSlots) }}</strong><span class="note">{{ report.rates.utilization ?? 0 }}% dari kapasitas</span></div>
      <div class="card stat"><span class="card-title">Check-in</span><strong>{{ report.rates.checkIn === null ? '–' : `${report.rates.checkIn}%` }}</strong><span class="note">dari booking selesai</span></div>
      <div class="card stat"><span class="card-title">No-Show</span><strong>{{ pending.length }}</strong><span class="note">menunggu konfirmasi</span></div>
    </div>
    <div class="row">
      <RouterLink class="btn primary" :to="{ path: '/admin/jadwal', query: { tab: 'blokir' } }">Blokir jadwal</RouterLink>
      <a class="btn" :href="`/api/staff/export?month=${month}`" download>Export Excel</a>
    </div>
    <div class="split">
      <section class="card quota">
        <h2 class="card-title">Pemakaian kuota dinas</h2>
        <div v-for="d in report.quota.departments.slice(0, 8)" :key="d.id" class="bar-row">
          <b>{{ d.code }}</b>
          <div class="bar"><i :style="{ width: `${d.allocated ? (d.consumed / d.allocated) * 100 : 0}%` }" /></div>
          <span>{{ d.consumed }} / {{ d.allocated }}</span>
        </div>
        <p class="note">Menampilkan 8 dari {{ report.quota.departments.length }} dinas. <RouterLink to="/admin/kuota">Lihat semua</RouterLink></p>
      </section>
      <section class="card grow">
        <h2 class="card-title">Booking hari ini</h2>
        <div class="table-wrap">
          <table class="data">
            <thead><tr><th>Kode</th><th>Pemesan</th><th>Jam</th><th>Lapangan</th><th>Status</th></tr></thead>
            <tbody>
              <tr v-for="b in bookings" :key="b.id">
                <td>{{ b.code }}</td><td>{{ shortName(b.employee_name) }} · {{ b.department }}</td><td>{{ hours(b.start_hour, b.end_hour) }}</td>
                <td>{{ b.court_short }}</td><td>{{ STATUS[b.status][0] }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-if="!bookings.length" class="empty">Belum ada booking hari ini.</p>
      </section>
    </div>
  </template>
</template>

<style scoped>.quota { width: 400px; }</style>
