<script setup>
import { onMounted, reactive, ref } from 'vue'
import { api, post } from '../../../api.js'
import Dialog from '../../../components/Dialog.vue'
import { WEEKDAYS, hour, hours, shortDate, wibDate } from '../../../format.js'
import { notify, store } from '../../../store.js'

const props = defineProps({ courts: { type: Array, required: true } })
const s = store.me.settings
const today = wibDate(store.now)
const form = reactive({ courtId: props.courts[0].id, label: '', weekday: 1, startHour: 17, endHour: 20, effectiveFrom: today })
const rows = ref([])
const error = ref('')
const busy = ref(false)
const ending = ref(null)
const lastDate = ref(today)
const dialogError = ref('')
const startHours = Array.from({ length: s.operatingEnd - s.operatingStart }, (_, i) => s.operatingStart + i)

async function load() {
  try { rows.value = await api('/admin/community') } catch (err) { error.value = err.message }
}
onMounted(load)
async function add() {
  busy.value = true
  error.value = ''
  try {
    await post('/admin/community', form)
    notify('Jadwal komunitas ditambahkan.')
    form.label = ''
    load()
  } catch (err) { error.value = err.message } finally { busy.value = false }
}
async function end() {
  busy.value = true
  dialogError.value = ''
  try {
    await post(`/admin/community/${ending.value.id}/end`, { lastDate: lastDate.value })
    notify('Tanggal akhir jadwal disimpan.')
    ending.value = null
    load()
  } catch (err) { dialogError.value = err.message } finally { busy.value = false }
}
</script>

<template>
  <section class="card">
    <h2 class="card-title">Jadwal tetap komunitas</h2>
    <div class="table-wrap">
      <table class="data">
        <thead><tr><th>Komunitas</th><th>Lapangan</th><th>Hari</th><th>Jam</th><th>Berlaku</th><th /></tr></thead>
        <tbody><tr v-for="r in rows" :key="r.id">
          <td><b>{{ r.label }}</b></td><td>{{ r.court }}</td><td>{{ WEEKDAYS[r.weekday - 1] }}</td><td>{{ hours(r.start_hour, r.end_hour) }}</td>
          <td>{{ r.effective_to ? `Sampai ${shortDate(r.effective_to)} ${r.effective_to.slice(0, 4)}` : r.effective_from > today ? `Mulai ${shortDate(r.effective_from)} ${r.effective_from.slice(0, 4)}` : 'Aktif' }}</td>
          <td class="actions"><button v-if="!r.effective_to" class="btn small" type="button" @click="ending = r; lastDate = r.effective_from > today ? r.effective_from : today; dialogError = ''">Akhiri</button></td>
        </tr></tbody>
      </table>
    </div>
  </section>
  <section class="card">
    <h2 class="card-title">Tambah jadwal</h2>
    <form class="form-grid" @submit.prevent="add">
      <label class="field">Komunitas<input v-model="form.label" maxlength="60" required /></label>
      <label class="field">Lapangan<select v-model="form.courtId"><option v-for="c in courts" :key="c.id" :value="c.id">{{ c.name }}</option></select></label>
      <label class="field">Hari<select v-model="form.weekday"><option v-for="(d, i) in WEEKDAYS" :key="d" :value="i + 1">{{ d }}</option></select></label>
      <label class="field">Mulai<select v-model="form.startHour"><option v-for="h in startHours" :key="h" :value="h">{{ hour(h) }}</option></select></label>
      <label class="field">Selesai<select v-model="form.endHour"><option v-for="h in startHours" :key="h" :value="h + 1" :disabled="h < form.startHour">{{ hour(h + 1) }}</option></select></label>
      <label class="field">Mulai berlaku<input v-model="form.effectiveFrom" type="date" :min="today" required /></label>
      <button class="btn primary" :disabled="busy">Tambah</button>
    </form>
    <p class="note">Kuota bulan yang sudah terkunci tidak berubah. Jika sudah ada booking di jadwal itu, pilih tanggal mulai yang lebih akhir.</p>
    <div v-if="error" class="alert bad" role="alert">{{ error }}</div>
  </section>
  <Dialog v-if="ending" :title="`Akhiri jadwal ${ending.label}?`" confirm="Simpan" :busy="busy" :error="dialogError" @confirm="end" @close="ending = null">
    <label class="field">Tanggal terakhir berlaku<input v-model="lastDate" type="date" :min="today" required /></label>
  </Dialog>
</template>
