<script setup>
import { onMounted, ref } from 'vue'
import { api, post } from '../../api.js'
import Dialog from '../../components/Dialog.vue'
import { monthYear, wibDate } from '../../format.js'
import { notify, store } from '../../store.js'

const rows = ref(null)
const error = ref('')
const revoking = ref(null)
const reason = ref('')
const busy = ref(false)
const dialogError = ref('')
const month = wibDate(store.now).slice(0, 7)
const state = (r) => (r.status === 'revoked' ? ['Dicabut', ''] : r.month < month ? ['Selesai', ''] : r.month === month ? ['Berlaku', 'bad'] : ['Akan berlaku', 'warn'])

async function load() {
  try { rows.value = await api('/staff/restrictions'); error.value = '' } catch (err) { error.value = err.message }
}
onMounted(load)
async function revoke() {
  busy.value = true
  dialogError.value = ''
  try {
    await post(`/policy/restrictions/${revoking.value.id}/revoke`, { reason: reason.value })
    notify('Pembekuan dicabut.')
    revoking.value = null
    load()
  } catch (err) { dialogError.value = err.message } finally { busy.value = false }
}
</script>

<template>
  <div v-if="error" class="alert bad" role="alert">{{ error }}</div>
  <section class="card">
    <h2 class="card-title">Pembekuan hak booking</h2>
    <p v-if="rows && !rows.length" class="empty">Belum ada pegawai yang dibekukan.</p>
    <div v-if="rows?.length" class="table-wrap">
      <table class="data">
        <thead><tr><th>Pegawai</th><th>Bulan</th><th>Booking</th><th>Alasan</th><th>Status</th><th /></tr></thead>
        <tbody><tr v-for="r in rows" :key="r.id">
          <td>{{ r.employee }} · {{ r.department }}</td><td>{{ monthYear(r.month) }}</td><td>{{ r.code }}</td>
          <td>{{ r.reason }}<template v-if="r.revoke_reason"><br /><b>Dicabut:</b> {{ r.revoke_reason }}</template></td>
          <td><span class="badge" :class="state(r)[1]">{{ state(r)[0] }}</span></td>
          <td class="actions"><button v-if="r.status === 'active' && r.month >= month" class="btn small" type="button" @click="revoking = r; reason = ''; dialogError = ''">Cabut</button></td>
        </tr></tbody>
      </table>
    </div>
  </section>
  <Dialog v-if="revoking" title="Cabut pembekuan?" confirm="Cabut pembekuan" :busy="busy" :error="dialogError" @confirm="revoke" @close="revoking = null">
    <p>{{ revoking.employee }} bisa booking lagi untuk {{ monthYear(revoking.month) }}.</p>
    <label class="field">Alasan<textarea v-model="reason" rows="3" maxlength="300" required /></label>
  </Dialog>
</template>
