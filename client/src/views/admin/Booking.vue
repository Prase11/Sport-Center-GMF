<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { api, post } from '../../api.js'
import Dialog from '../../components/Dialog.vue'
import { STATUS, addDays, clockTime, dateTime, hours, longDate, shortDate, shortName, wibDate } from '../../format.js'
import { notify, store } from '../../store.js'

const today = wibDate(store.now)
const TABS = {
  today: ['Hari ini', null], confirmed: ['Waiting', 'confirmed'], checked_in: ['Sudah check-in', 'checked_in'],
  noshow: ['No-Show', 'review,no_show,excused'], cancelled: ['Dibatalkan', 'cancelled_user,cancelled_admin'],
}
const tab = ref('today')
const from = ref(addDays(today, -7))
const to = ref(addDays(today, 14))
const search = ref('')
const rows = ref([])
const selected = ref(null)
const error = ref('')
const who = ref('booker')
const other = ref('')
const busy = ref(false)
const actionError = ref('')
const dialog = ref(null) // 'cancel' | 'flag'
const reason = ref('')

async function load() {
  const query = new URLSearchParams(tab.value === 'today'
    ? { from: today, to: today } : { from: from.value, to: to.value, status: TABS[tab.value][1] })
  if (search.value.trim()) query.set('search', search.value.trim())
  try {
    rows.value = await api(`/staff/bookings?${query}`)
    error.value = ''
    if (selected.value) selected.value = rows.value.find((b) => b.id === selected.value.id) ?? null
  } catch (err) { error.value = err.message }
}
onMounted(load)
watch([tab, from, to], load)
let typing
watch(search, () => { clearTimeout(typing); typing = setTimeout(load, 300) })
watch(() => selected.value?.id, () => { who.value = 'booker'; other.value = ''; actionError.value = '' })

const inWindow = computed(() => selected.value?.status === 'confirmed' &&
  store.now >= new Date(selected.value.checkin_from) && store.now <= new Date(selected.value.checkin_to))

async function run(action, message) {
  busy.value = true
  actionError.value = ''
  try {
    await action()
    notify(message)
    dialog.value = null
    reason.value = ''
    await load()
  } catch (err) { actionError.value = err.message } finally { busy.value = false }
}
const checkIn = () => run(() => post('/gate/checkin', {
  code: selected.value.code, attendee: who.value === 'booker' ? { type: 'booker' } : { type: 'other', value: other.value },
}), 'Check-in tercatat.')
const submitDialog = () => (dialog.value === 'cancel'
  ? run(() => post(`/admin/bookings/${selected.value.id}/cancel`, { reason: reason.value }), 'Booking dibatalkan tanpa sanksi.')
  : run(() => post(`/admin/bookings/${selected.value.id}/flag`, { note: reason.value }), 'Pengajuan No-Show dikirim ke Admin Kebijakan.'))
const openDialog = (kind) => { dialog.value = kind; reason.value = ''; actionError.value = '' }
</script>

<template>
  <div class="row">
    <button v-for="(t, key) in TABS" :key="key" type="button" class="btn" :class="{ primary: tab === key }" :aria-pressed="tab === key" @click="tab = key">{{ t[0] }}</button>
  </div>
  <div class="split">
    <section class="card grow">
      <h2 class="card-title">Booking · {{ tab === 'today' ? longDate(today) : TABS[tab][0] }}</h2>
      <div class="form-grid">
        <label class="field">Cari<input v-model="search" type="search" placeholder="Kode, nama, ID, atau dinas" /></label>
        <template v-if="tab !== 'today'">
          <label class="field">Dari<input v-model="from" type="date" required /></label>
          <label class="field">Sampai<input v-model="to" type="date" required /></label>
        </template>
      </div>
      <div v-if="error" class="alert bad" role="alert">{{ error }}</div>
      <div class="table-wrap">
        <table class="data">
          <thead><tr><th>Kode</th><th>Pemesan</th><th v-if="tab !== 'today'">Tanggal</th><th>Jam</th><th>Lapangan</th><th>Status</th></tr></thead>
          <tbody>
            <tr v-for="b in rows" :key="b.id" class="pick" :class="{ selected: selected?.id === b.id }" @click="selected = b">
              <td><button type="button" class="link" @click.stop="selected = b">{{ b.code }}</button></td>
              <td>{{ shortName(b.employee_name) }} · {{ b.department }}</td><td v-if="tab !== 'today'">{{ shortDate(b.date) }}</td>
              <td>{{ hours(b.start_hour, b.end_hour) }}</td><td>{{ b.court_short }}</td><td><span class="badge" :class="STATUS[b.status][1]">{{ STATUS[b.status][0] }}</span></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="!rows.length && !error" class="empty">Tidak ada booking yang cocok.</p>
    </section>

    <aside class="card detail">
      <h2 class="card-title">{{ selected?.status === 'confirmed' ? 'Konfirmasi check-in' : 'Detail booking' }}</h2>
      <p v-if="!selected" class="empty">Pilih booking di daftar untuk melihat detailnya.</p>
      <template v-else>
        <div class="code">{{ selected.code }}</div>
        <div class="kv"><span>Pemesan</span><b>{{ selected.employee_name }} · {{ selected.department }}</b></div>
        <div class="kv"><span>ID pegawai</span><b>{{ selected.nik }}</b></div>
        <div class="kv"><span>Lapangan</span><b>{{ selected.court }}</b></div>
        <div class="kv"><span>Olahraga</span><b>{{ selected.sport }}</b></div>
        <div class="kv"><span>Jadwal</span><b>{{ shortDate(selected.date) }}, {{ hours(selected.start_hour, selected.end_hour) }}</b></div>
        <div class="kv"><span>Jendela check-in</span><b>{{ clockTime(selected.checkin_from) }}–{{ clockTime(selected.checkin_to) }}</b></div>
        <div class="kv"><span>Status</span><span class="badge" :class="STATUS[selected.status][1]">{{ STATUS[selected.status][0] }}</span></div>
        <template v-if="selected.verified_at">
          <div class="kv"><span>Yang hadir</span><b>{{ selected.attendee_name }}</b></div>
          <div class="kv"><span>Dicatat</span><b>{{ dateTime(selected.verified_at) }}<br />{{ selected.verified_by }}</b></div>
        </template>
        <p v-if="selected.close_reason" class="note">{{ selected.close_reason }}</p>
        <p v-if="selected.flag_note" class="alert warn">Diajukan No-Show oleh {{ selected.flagged_by }}: {{ selected.flag_note }}</p>
        <p v-if="selected.review_reason" class="note">Keputusan: {{ selected.review_reason }}</p>

        <form v-if="selected.status === 'confirmed'" class="stack" @submit.prevent="checkIn">
          <b class="ask">Yang hadir</b>
          <label class="choice"><input v-model="who" type="radio" value="booker" /> Pemesan sendiri</label>
          <label class="choice"><input v-model="who" type="radio" value="other" /> Peserta lain (isi nama atau NIK)</label>
          <input v-if="who === 'other'" v-model="other" class="input" aria-label="Nama atau NIK peserta" placeholder="Nama atau NIK" maxlength="100" required />
          <div v-if="actionError && !dialog" class="alert bad" role="alert">{{ actionError }}</div>
          <button class="btn primary block" :disabled="busy || !inWindow">Konfirmasi check-in</button>
          <p v-if="!inWindow" class="note">Tombol aktif selama jendela check-in.</p>
        </form>
        <button v-if="selected.status === 'confirmed'" class="btn danger block" type="button" @click="openDialog('cancel')">Batalkan booking</button>
        <button v-if="['confirmed', 'review'].includes(selected.status)" class="btn block" type="button" :disabled="selected.status !== 'review'" @click="openDialog('flag')">
          {{ selected.flag_note ? 'Ubah pengajuan No-Show' : 'Tandai No-Show' }}</button>
        <p class="note">Dipakai admin jika petugas tidak bisa memakai HP. Semua tindakan tercatat.</p>
      </template>
    </aside>
  </div>

  <Dialog v-if="dialog" :title="dialog === 'cancel' ? `Batalkan ${selected.code}?` : `Ajukan No-Show ${selected.code}`" :busy="busy" :error="actionError"
    :confirm="dialog === 'cancel' ? 'Batalkan booking' : 'Kirim pengajuan'" @confirm="submitDialog" @close="dialog = null">
    <p v-if="dialog === 'cancel'">Slot, kuota dinas, dan jatah pegawai akan kembali. Pegawai tidak dikenai sanksi.</p>
    <p v-else>Sanksi belum berlaku. Admin Kebijakan yang memutuskan setelah membaca catatan ini.</p>
    <label class="field">{{ dialog === 'cancel' ? 'Alasan (dilihat pegawai)' : 'Catatan' }}<textarea v-model="reason" rows="3" maxlength="200" required /></label>
  </Dialog>
</template>

<style scoped>
.detail { width: 330px; }
.stack { display: flex; flex-direction: column; gap: 10px; }
.ask { font-size: 12px; font-weight: 600; }
.link { background: none; border: 0; padding: 0; color: var(--brand); font-weight: 500; }
</style>
