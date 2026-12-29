<script setup>
import { computed, ref, watch } from 'vue'
import { api, put } from '../../api.js'
import Dialog from '../../components/Dialog.vue'
import MonthPicker from '../../components/MonthPicker.vue'
import { dateTime, number, wibDate } from '../../format.js'
import { notify, store } from '../../store.js'

const month = ref(wibDate(store.now).slice(0, 7))
const quota = ref(null)
const departments = ref([])
const error = ref('')
const editing = ref(null)
const busy = ref(false)
const dialogError = ref('')

async function load() {
  const wanted = month.value
  try {
    const [report, list] = await Promise.all([api(`/staff/report?month=${wanted}`), api('/admin/departments')])
    if (wanted !== month.value) return
    quota.value = report.quota
    departments.value = list
    error.value = ''
  } catch (err) { error.value = err.message }
}
watch(month, load, { immediate: true })

const rows = computed(() => departments.value.map((d) => {
  const q = quota.value?.departments.find((x) => x.id === d.id)
  return { ...d, allocated: q?.allocated ?? 0, consumed: q?.consumed ?? 0 }
}))
const sum = (key) => rows.value.reduce((a, r) => a + (key === 'headcount' && !r.active ? 0 : r[key]), 0)

async function save() {
  busy.value = true
  dialogError.value = ''
  const { id, name, headcount, active } = editing.value
  try {
    await put(`/admin/departments/${id}`, { name, headcount, active })
    notify('Data dinas disimpan.')
    editing.value = null
    load()
  } catch (err) { dialogError.value = err.message } finally { busy.value = false }
}
</script>

<template>
  <div class="row between"><MonthPicker v-model="month" /></div>
  <div v-if="error" class="alert bad" role="alert">{{ error }}</div>
  <section v-if="quota" class="card">
    <h2 class="card-title">Kuota dinas</h2>
    <div class="alert" :class="{ warn: !quota.locked }">
      Kapasitas <b>{{ number(quota.capacity) }} slot</b>: {{ quota.basePercent }}% dibagi rata, {{ 100 - quota.basePercent }}% menurut headcount.
      <template v-if="quota.locked">Terkunci sejak {{ dateTime(quota.lockedAt) }} WIB. Perubahan headcount berlaku mulai bulan yang belum terkunci.</template>
      <template v-else>Angka ini masih perkiraan sampai Window 1 dibuka.</template>
    </div>
    <div class="table-wrap">
      <table class="data">
        <thead><tr><th>Dinas</th><th>Nama</th><th class="num">Headcount</th><th class="num">Alokasi</th><th class="num">Terpakai</th><th class="num">Sisa</th><th class="use">Pemakaian</th><th /></tr></thead>
        <tbody>
          <tr v-for="d in rows" :key="d.id">
            <td><b>{{ d.code }}</b></td><td>{{ d.name }} <span v-if="!d.active" class="badge">Nonaktif</span></td>
            <td class="num">{{ number(d.headcount) }}</td><td class="num">{{ d.allocated }}</td><td class="num">{{ d.consumed }}</td><td class="num">{{ d.allocated - d.consumed }}</td>
            <td><div class="bar"><i :style="{ width: `${d.allocated ? (d.consumed / d.allocated) * 100 : 0}%` }" /></div></td>
            <td class="actions"><button class="btn small" type="button" @click="editing = { ...d }; dialogError = ''">Ubah</button></td>
          </tr>
        </tbody>
        <tfoot><tr><td colspan="2"><b>Total</b></td><td class="num">{{ number(sum('headcount')) }}</td><td class="num">{{ number(sum('allocated')) }}</td><td class="num">{{ number(sum('consumed')) }}</td><td class="num">{{ number(sum('allocated') - sum('consumed')) }}</td><td colspan="2" /></tr></tfoot>
      </table>
    </div>
    <p class="note">Headcount berasal dari Rangkuman Aturan Booking dan masih harus diverifikasi pemilik data kepegawaian.</p>
  </section>
  <Dialog v-if="editing" :title="`Ubah dinas ${editing.code}`" confirm="Simpan" :busy="busy" :error="dialogError" @confirm="save" @close="editing = null">
    <label class="field">Nama dinas<input v-model="editing.name" maxlength="80" required /></label>
    <label class="field">Headcount<input v-model.number="editing.headcount" type="number" min="0" max="100000" step="1" required /></label>
    <label class="choice"><input v-model="editing.active" type="checkbox" /> Dinas aktif dan mendapat kuota</label>
  </Dialog>
</template>

<style scoped>.use { width: 22%; min-width: 100px; } tfoot td { font-weight: 600; }</style>
