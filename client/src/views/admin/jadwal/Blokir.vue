<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { api, post } from '../../../api.js'
import Dialog from '../../../components/Dialog.vue'
import { dayMonth, hour, hours, shortDate, wibDate } from '../../../format.js'
import { notify, store } from '../../../store.js'

defineProps({ courts: { type: Array, required: true } })
const settings = store.me.settings
const today = wibDate(store.now)
const form = reactive({ courtId: null, dateFrom: today, dateTo: today, startHour: settings.operatingStart, endHour: settings.operatingEnd, reason: '' })
const blocks = ref([])
const error = ref('')
const busy = ref(false)
const affected = ref(null)
const lifting = ref(null)
const liftReason = ref('')
const dialogError = ref('')
const startHours = computed(() => Array.from({ length: settings.operatingEnd - settings.operatingStart }, (_, i) => settings.operatingStart + i))

async function load() {
  try { blocks.value = await api('/admin/blocks') } catch (err) { error.value = err.message }
}
onMounted(load)

async function save(confirmCodes = []) {
  busy.value = true
  error.value = ''
  dialogError.value = ''
  try {
    const { cancelled } = await post('/admin/blocks', { ...form, confirmCodes })
    notify(cancelled ? `Jadwal diblokir. ${cancelled} booking dibatalkan tanpa sanksi.` : 'Jadwal diblokir.')
    form.reason = ''
    affected.value = null
    load()
  } catch (err) {
    if (err.code === 'AFFECTS_BOOKINGS') affected.value = err.details
    else if (affected.value) dialogError.value = err.message
    else error.value = err.message
  } finally { busy.value = false }
}
async function lift() {
  busy.value = true
  dialogError.value = ''
  try {
    await post(`/admin/blocks/${lifting.value.id}/lift`, { reason: liftReason.value })
    notify('Blokir dibuka. Slot bisa dipesan lagi.')
    lifting.value = null
    load()
  } catch (err) { dialogError.value = err.message } finally { busy.value = false }
}
const dates = (b) => (b.date_from === b.date_to ? shortDate(b.date_from) : `${dayMonth(b.date_from)} – ${dayMonth(b.date_to)}`)
</script>

<template>
  <section class="card">
    <h2 class="card-title">Blokir jadwal</h2>
    <form class="form-grid" @submit.prevent="save()">
      <label class="field">Lapangan<select v-model="form.courtId">
        <option :value="null">Semua lapangan</option><option v-for="c in courts" :key="c.id" :value="c.id">{{ c.name }}</option></select></label>
      <label class="field">Dari tanggal<input v-model="form.dateFrom" type="date" :min="today" required @change="form.dateTo < form.dateFrom && (form.dateTo = form.dateFrom)" /></label>
      <label class="field">Sampai tanggal<input v-model="form.dateTo" type="date" :min="form.dateFrom" required /></label>
      <label class="field">Mulai<select v-model="form.startHour"><option v-for="h in startHours" :key="h" :value="h">{{ hour(h) }}</option></select></label>
      <label class="field">Selesai<select v-model="form.endHour"><option v-for="h in startHours" :key="h" :value="h + 1" :disabled="h < form.startHour">{{ hour(h + 1) }}</option></select></label>
      <label class="field reason">Alasan<input v-model="form.reason" maxlength="200" placeholder="Contoh: perbaikan lampu" required /></label>
      <button class="btn primary" :disabled="busy">Blokir</button>
    </form>
    <p class="note">Jam berlaku setiap hari di rentang tanggal. Jika ada booking yang terdampak, daftarnya ditampilkan dulu sebelum apa pun dibatalkan.</p>
    <div v-if="error" class="alert bad" role="alert">{{ error }}</div>
  </section>
  <section class="card">
    <h2 class="card-title">Daftar blokir</h2>
    <p v-if="!blocks.length" class="empty">Belum ada jadwal yang diblokir.</p>
    <div v-else class="table-wrap">
      <table class="data">
        <thead><tr><th>Lapangan</th><th>Tanggal</th><th>Jam</th><th>Alasan</th><th>Dibuat oleh</th><th>Status</th><th /></tr></thead>
        <tbody><tr v-for="b in blocks" :key="b.id">
          <td>{{ b.court }}</td><td>{{ dates(b) }}</td><td>{{ hours(b.start_hour, b.end_hour) }}</td><td>{{ b.reason }}</td><td>{{ b.created_by }}</td>
          <td><span v-if="b.lifted_at" class="badge">Dibuka: {{ b.lift_reason }}</span><span v-else class="badge" :class="{ bad: b.date_to >= today }">{{ b.date_to >= today ? 'Berlaku' : 'Selesai' }}</span></td>
          <td class="actions"><button v-if="!b.lifted_at && b.date_to >= today" class="btn small" type="button" @click="lifting = b; liftReason = ''; dialogError = ''">Buka blokir</button></td>
        </tr></tbody>
      </table>
    </div>
  </section>
  <Dialog v-if="affected" :title="`${affected.length} booking akan dibatalkan`" confirm="Blokir dan batalkan booking" :busy="busy" :error="dialogError"
    @confirm="save(affected.map((b) => b.code))" @close="affected = null">
    <p>Pegawai tidak dikenai sanksi. Kuota dinas dan jatah bulanannya kembali.</p>
    <div class="list"><div v-for="b in affected" :key="b.code" class="kv"><span>{{ b.code }} · {{ b.employee }} · {{ b.department }}</span><b>{{ shortDate(b.date) }}, {{ hours(b.startHour, b.endHour) }}</b></div></div>
  </Dialog>
  <Dialog v-if="lifting" title="Buka blokir ini?" confirm="Buka blokir" :busy="busy" :error="dialogError" @confirm="lift" @close="lifting = null">
    <p>{{ lifting.court }}, {{ dates(lifting) }}. Booking yang sudah dibatalkan tidak kembali otomatis.</p>
    <label class="field">Alasan<input v-model="liftReason" maxlength="200" required /></label>
  </Dialog>
</template>

<style scoped>
.reason { grid-column: span 2; }
.list { max-height: 240px; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; }
</style>
