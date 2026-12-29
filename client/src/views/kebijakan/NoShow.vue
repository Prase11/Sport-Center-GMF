<script setup>
import { onMounted, reactive, ref } from 'vue'
import { api, post } from '../../api.js'
import Dialog from '../../components/Dialog.vue'
import { hours, longDate, monthYear } from '../../format.js'
import { notify } from '../../store.js'

const rows = ref(null)
const error = ref('')
const reviewing = ref(null)
const form = reactive({ decision: 'no_show', reason: '', gscFault: false })
const busy = ref(false)
const dialogError = ref('')

async function load() {
  try { rows.value = await api('/staff/reviews'); error.value = '' } catch (err) { error.value = err.message }
}
onMounted(load)
function open(b) {
  Object.assign(form, { decision: 'no_show', reason: '', gscFault: false })
  dialogError.value = ''
  reviewing.value = b
}
async function decide() {
  busy.value = true
  dialogError.value = ''
  try {
    const { frozenMonths } = await post(`/policy/reviews/${reviewing.value.id}`, form)
    notify(frozenMonths.length ? `No-Show dikonfirmasi. Hak booking dibekukan untuk ${frozenMonths.map(monthYear).join(', ')}.` : 'Keputusan disimpan tanpa sanksi.')
    reviewing.value = null
    load()
  } catch (err) { dialogError.value = err.message } finally { busy.value = false }
}
</script>

<template>
  <div v-if="error" class="alert bad" role="alert">{{ error }}</div>
  <section class="card">
    <h2 class="card-title">Booking tanpa check-in</h2>
    <p v-if="rows && !rows.length" class="empty">Tidak ada booking yang perlu diperiksa.</p>
    <div v-if="rows?.length" class="table-wrap">
      <table class="data">
        <thead><tr><th>Kode</th><th>Pemesan</th><th>Jadwal</th><th>Lapangan</th><th>Catatan Admin GSC</th><th /></tr></thead>
        <tbody><tr v-for="b in rows" :key="b.id">
          <td>{{ b.code }}</td><td>{{ b.employee_name }} · {{ b.department }}</td><td>{{ longDate(b.date) }}, {{ hours(b.start_hour, b.end_hour) }}</td><td>{{ b.court_short }}</td>
          <td>{{ b.flag_note ?? 'Belum ada' }}</td>
          <td class="actions"><button class="btn small primary" type="button" @click="open(b)">Periksa</button></td>
        </tr></tbody>
      </table>
    </div>
    <p class="note">Sanksi baru berlaku setelah Anda mengonfirmasi. Pegawai melihat keputusan dan alasannya di Booking Saya.</p>
  </section>
  <Dialog v-if="reviewing" :title="`Periksa ${reviewing.code}`" confirm="Simpan keputusan" :busy="busy" :error="dialogError" @confirm="decide" @close="reviewing = null">
    <p>{{ reviewing.employee_name }} · {{ reviewing.department }}, {{ longDate(reviewing.date) }} pukul {{ hours(reviewing.start_hour, reviewing.end_hour) }}.</p>
    <div v-if="reviewing.flag_note" class="alert warn">Catatan {{ reviewing.flagged_by }}: {{ reviewing.flag_note }}</div>
    <label class="choice"><input v-model="form.decision" type="radio" value="no_show" /> No-Show, hak booking dibekukan</label>
    <label class="choice"><input v-model="form.decision" type="radio" value="attended" /> Ternyata hadir, catat check-in susulan</label>
    <label class="choice"><input v-model="form.decision" type="radio" value="excused" /> Dibebaskan tanpa sanksi</label>
    <label v-if="form.decision === 'excused'" class="choice"><input v-model="form.gscFault" type="checkbox" /> Penyebabnya kendala GSC: kembalikan kuota dan jatah</label>
    <label class="field">Alasan (dilihat pegawai)<textarea v-model="form.reason" rows="3" maxlength="300" required /></label>
  </Dialog>
</template>
