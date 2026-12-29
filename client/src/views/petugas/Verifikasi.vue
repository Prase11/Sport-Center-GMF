<script setup>
import { onMounted, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { post } from '../../api.js'
import { clockTime, hours } from '../../format.js'

const code = String(useRoute().params.code)
const booking = ref(null)
const rejected = ref('')
const done = ref(null)
const who = ref('booker')
const other = ref('')
const busy = ref(false)
const error = ref('')
const online = ref(navigator.onLine)
const onNet = () => { online.value = navigator.onLine }

async function lookup() {
  error.value = ''
  try { booking.value = await post('/gate/lookup', { code }) } catch (err) {
    if (err.code === 'OFFLINE' || err.status >= 500) error.value = err.message
    else rejected.value = err.message
  }
}
async function checkIn() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const attendee = who.value === 'booker' ? { type: 'booker' } : { type: 'other', value: other.value }
    done.value = await post('/gate/checkin', { code: booking.value.code, attendee })
  } catch (err) {
    if (err.code === 'OFFLINE') error.value = 'Check-in BELUM tercatat karena koneksi terputus. Periksa Wi-Fi, lalu tekan lagi.'
    else if (err.code === 'INVALID' || err.status >= 500) error.value = err.message
    else rejected.value = err.message
  } finally { busy.value = false }
}
onMounted(() => { lookup(); addEventListener('online', onNet); addEventListener('offline', onNet) })
onUnmounted(() => { removeEventListener('online', onNet); removeEventListener('offline', onNet) })
</script>

<template>
  <div class="gate">
    <div v-if="done" class="result" role="status">
      <div class="mark" aria-hidden="true">✓</div>
      <h1>Check-in berhasil</h1>
      <p>{{ done.attendee }} · {{ done.department }}<br />{{ done.courtShort }} · {{ hours(done.startHour, done.endHour) }}<br />Dicatat {{ clockTime(done.verifiedAt) }}</p>
      <div class="foot">
        <RouterLink class="g-btn primary" to="/petugas/scan">Scan berikutnya</RouterLink>
        <RouterLink class="g-btn" to="/petugas">Kembali ke jadwal</RouterLink>
      </div>
    </div>
    <div v-else-if="rejected" class="result" role="alert">
      <div class="mark bad" aria-hidden="true">×</div>
      <h1>Check-in ditolak</h1>
      <p>{{ rejected }}</p>
      <div class="foot">
        <RouterLink class="g-btn primary" to="/petugas/scan">Scan ulang</RouterLink>
        <RouterLink class="g-btn" to="/petugas">Kembali ke jadwal</RouterLink>
      </div>
    </div>
    <template v-else>
      <header><div><h1>Verifikasi check-in</h1><p>Cocokkan dengan ID card</p></div></header>
      <main>
        <template v-if="booking">
          <div class="g-card">
            <div class="top"><span class="code">{{ booking.code }}</span><span class="badge ok">Valid</span></div>
            <div class="kv"><span>Pemesan</span><b>{{ booking.employee }}</b></div>
            <div class="kv"><span>ID pegawai</span><b>{{ booking.nik }}</b></div>
            <div class="kv"><span>Dinas</span><b>{{ booking.department }}</b></div>
            <div class="kv"><span>Lapangan</span><b>{{ booking.court }}</b></div>
            <div class="kv"><span>Olahraga</span><b>{{ booking.sport }}</b></div>
            <div class="kv"><span>Jam</span><b>{{ hours(booking.startHour, booking.endHour) }}</b></div>
            <div class="kv"><span>Jendela check-in</span><b>{{ clockTime(booking.checkinFrom) }}–{{ clockTime(booking.checkinTo) }}</b></div>
          </div>
          <form class="form" @submit.prevent="checkIn">
            <fieldset class="g-card">
              <legend class="sr-only">Siapa yang hadir?</legend>
              <b class="ask" aria-hidden="true">Siapa yang hadir?</b>
              <label class="choice"><input v-model="who" type="radio" value="booker" /> Pemesan sendiri</label>
              <label class="choice"><input v-model="who" type="radio" value="other" /> Peserta lain (isi nama atau NIK)</label>
              <input v-if="who === 'other'" v-model="other" class="code-input plain" aria-label="Nama atau NIK peserta" placeholder="Nama atau NIK peserta" maxlength="100" required />
            </fieldset>
            <div v-if="!online" class="alert bad">Tidak ada koneksi. Check-in belum bisa dicatat.</div>
            <div v-if="error" class="alert bad" role="alert">{{ error }}</div>
            <button class="g-btn primary" :disabled="busy || !online">{{ busy ? 'Mencatat…' : 'Check-in sekarang' }}</button>
          </form>
        </template>
        <template v-else-if="error">
          <div class="alert bad" role="alert">{{ error }}</div>
          <button class="g-btn primary" type="button" @click="lookup">Coba lagi</button>
        </template>
        <p v-else class="empty">Memeriksa kode…</p>
        <RouterLink class="g-btn" to="/petugas">Batal</RouterLink>
      </main>
    </template>
  </div>
</template>

<style scoped>
.form { display: flex; flex-direction: column; gap: 12px; }
fieldset { margin: 0; min-width: 0; }
.ask { font-size: 14px; font-weight: 600; }
.plain { text-transform: none !important; }
</style>
