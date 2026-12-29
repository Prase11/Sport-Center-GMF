<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { post } from '../../api.js'
import { hours, longDate, longDateTime } from '../../format.js'
import { notify, store } from '../../store.js'

const router = useRouter()
const d = store.draft
if (!d) router.replace('/booking')

const busy = ref(false)
const error = ref('')
const slots = d?.hours.length ?? 0
const start = d?.hours[0] ?? 0
const settings = store.me.settings
const deadline = d && new Date(`${d.date}T${String(start).padStart(2, '0')}:00:00+07:00`).getTime() - settings.cancelHours * 3600_000
const tooLate = computed(() => store.now > deadline)
const left = d ? d.quota.allocated - d.quota.consumed : 0
const back = () => router.push(d?.moving ? { path: '/booking', query: { pindah: d.moving.id } } : '/booking')

async function confirm() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const path = d.moving ? `/my/bookings/${d.moving.id}/reschedule` : '/my/bookings'
    const b = await post(path, { courtId: d.courtId, date: d.date, startHour: start, slots, sport: d.sport })
    store.draft = null
    router.replace(`/booking/berhasil/${b.id}`)
  } catch (err) {
    busy.value = false
    if (err.code === 'SLOT_TAKEN') {
      notify(err.message, 'error')
      store.draft = { ...d, hours: [], courtId: null }
      back()
    } else if (err.code === 'OFFLINE')
      error.value = 'Koneksi terputus, jadi hasilnya belum pasti. Periksa Booking Saya sebelum mencoba lagi.'
    else error.value = err.message
  }
}
</script>

<template>
  <section v-if="d" class="card box">
    <h2 class="card-title">Ringkasan</h2>
    <div class="kv"><span>Lapangan</span><b>{{ d.court }}</b></div>
    <div class="kv"><span>Olahraga</span><b>{{ d.sport }}</b></div>
    <div class="kv"><span>Tanggal</span><b>{{ longDate(d.date) }}</b></div>
    <div class="kv"><span>Jam</span><b>{{ hours(start, start + slots) }}</b></div>
    <div class="kv"><span>Pemesan</span><b>{{ store.me.name }} - {{ store.me.nik }} - {{ d.department }}</b></div>
  </section>
  <section v-if="d" class="card box">
    <h2 class="card-title">Dampak booking</h2>
    <template v-if="d.moving">
      <div class="kv"><span>Menggantikan booking</span><b>{{ d.moving.code }}</b></div>
      <div class="kv"><span>Jatah bulananmu</span><b>Tetap, tidak berkurang lagi</b></div>
      <div class="kv"><span>Kuota dinas {{ d.department }}</span><b>{{ left }} → {{ left + d.moving.slots - slots }} slot</b></div>
    </template>
    <template v-else>
      <div class="kv"><span>Jatah bulananmu</span><b>1 → 0</b></div>
      <div class="kv"><span>Kuota dinas {{ d.department }}</span><b>{{ left }} → {{ left - slots }} slot</b></div>
    </template>
    <div v-if="tooLate" class="alert warn">Jadwal ini kurang dari {{ settings.cancelHours }} jam lagi, jadi booking tidak bisa dibatalkan atau dipindah sendiri.</div>
    <div v-else class="alert">Batas pembatalan: <b>{{ longDateTime(deadline) }}</b></div>
    <p class="note">Tidak check-in dan lapangan tidak dipakai akan membekukan hak booking {{ settings.freezeMonths }} bulan setelah diperiksa admin.</p>
    <div v-if="error" class="alert bad" role="alert">{{ error }} <RouterLink to="/booking/saya">Buka Booking Saya</RouterLink></div>
    <button class="btn primary block" type="button" :disabled="busy" @click="confirm">{{ busy ? 'Memproses…' : 'Konfirmasi booking' }}</button>
    <button class="btn block" type="button" :disabled="busy" @click="back">Kembali</button>
  </section>
</template>

<style scoped>
.box { width: min(560px, 100%); align-self: center; }
</style>
