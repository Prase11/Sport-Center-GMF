<script setup>
import { computed, onMounted, ref } from 'vue'
import { api, put } from '../../api.js'
import { dateTime, wibDate, clockTime } from '../../format.js'
import { loadMe, notify, store } from '../../store.js'

const items = ref([])
const saved = ref({})
const error = ref('')
const busy = ref(false)
const changes = computed(() => Object.fromEntries(items.value.filter((i) => i.value !== saved.value[i.key]).map((i) => [i.key, i.value])))
const dirty = computed(() => Object.keys(changes.value).length > 0)

async function load() {
  try {
    items.value = await api('/policy/settings')
    saved.value = Object.fromEntries(items.value.map((i) => [i.key, i.value]))
  } catch (err) { error.value = err.message }
}
onMounted(load)
async function save() {
  busy.value = true
  error.value = ''
  try {
    await put('/policy/settings', changes.value)
    notify('Pengaturan disimpan.')
    await Promise.all([load(), loadMe()])
  } catch (err) { error.value = err.message } finally { busy.value = false }
}

const at = ref(`${wibDate(store.now)}T${clockTime(store.now).replace('.', ':')}`)
const clockError = ref('')
async function setClock(value) {
  clockError.value = ''
  try {
    await put('/policy/clock', { at: value && `${value}:00+07:00` })
    await loadMe()
    notify(value ? 'Jam simulasi diubah.' : 'Kembali memakai jam sebenarnya.')
  } catch (err) { clockError.value = err.message }
}
</script>

<template>
  <section class="card">
    <h2 class="card-title">Parameter kebijakan</h2>
    <p class="note">Berlaku untuk booking baru. Booking yang sudah ada dan kuota yang sudah terkunci tidak berubah.</p>
    <form class="stack" @submit.prevent="save">
      <label v-for="i in items" :key="i.key" class="line">
        <span>{{ i.label }}<small class="note">{{ i.min }}–{{ i.max }}, awal {{ i.initial }}</small></span>
        <input v-model.number="i.value" class="input" type="number" :min="i.min" :max="i.max" step="1" required />
      </label>
      <div v-if="error" class="alert bad" role="alert">{{ error }}</div>
      <div><button class="btn primary" :disabled="!dirty || busy">Simpan perubahan</button></div>
    </form>
  </section>
  <section v-if="store.me.allowSimulation" class="card">
    <h2 class="card-title">Jam simulasi (hanya mode lokal)</h2>
    <p>Jam aplikasi sekarang: <b>{{ dateTime(store.now) }} WIB</b></p>
    <p class="note">Untuk mencoba pembukaan window, batas pembatalan, dan No-Show. Memajukan jam bisa memindahkan booking ke "Perlu diperiksa", dan itu tidak kembali saat jam dimundurkan.</p>
    <form class="row" @submit.prevent="setClock(at)">
      <input v-model="at" class="input when" type="datetime-local" aria-label="Waktu simulasi (WIB)" required />
      <button class="btn primary">Pakai waktu ini</button>
      <button v-if="store.me.simulated" class="btn" type="button" @click="setClock(null)">Kembali ke jam sebenarnya</button>
    </form>
    <div v-if="clockError" class="alert bad" role="alert">{{ clockError }}</div>
  </section>
</template>

<style scoped>
.card { max-width: 720px; }
.stack { display: flex; flex-direction: column; gap: 10px; }
.line { display: flex; justify-content: space-between; align-items: center; gap: 16px; }
.line small { display: block; }
.line input { width: 100px; flex: none; }
.when { width: 220px; }
</style>
