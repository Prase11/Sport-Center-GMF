<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { api, post } from '../../api.js'
import Dialog from '../../components/Dialog.vue'
import { STATUS, hours, monthYear, number, shortName, wibDate } from '../../format.js'
import { notify, store } from '../../store.js'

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

const resetting = ref(false)
const typed = ref('')
const busy = ref(false)
const resetError = ref('')
function openReset() { typed.value = ''; resetError.value = ''; resetting.value = true }
async function resetDemo() {
  busy.value = true
  resetError.value = ''
  try {
    const { bookings: removed } = await post('/admin/demo-reset', { confirm: typed.value.trim().toUpperCase() })
    notify(`Data demo direset. ${removed} booking dihapus.`)
    resetting.value = false
    load()
  } catch (err) { resetError.value = err.message } finally { busy.value = false }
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
      <button v-if="store.me.allowSimulation" class="btn danger" type="button" @click="openReset">Reset data demo</button>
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
                <td>{{ b.court_short }}</td><td><span class="badge" :class="STATUS[b.status][1]">{{ STATUS[b.status][0] }}</span></td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-if="!bookings.length" class="empty">Belum ada booking hari ini.</p>
      </section>
    </div>
  </template>
  <Dialog v-if="resetting" title="Reset data demo?" confirm="Hapus semua booking" :busy="busy" :error="resetError" @confirm="resetDemo" @close="resetting = false">
    <p>Semua booking, check-in, dan pembekuan dihapus permanen, untuk semua bulan. Kuota terpakai kembali ke 0.</p>
    <p>Pegawai, akun, dinas, jadwal komunitas, dan pengaturan tetap ada.</p>
    <label class="field">Ketik RESET untuk melanjutkan<input v-model="typed" autocomplete="off" autocapitalize="characters" spellcheck="false" required pattern="\s*[Rr][Ee][Ss][Ee][Tt]\s*" title="Ketik RESET" /></label>
  </Dialog>
</template>

<style scoped>.quota { width: 400px; }</style>
