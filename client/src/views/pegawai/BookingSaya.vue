<script setup>
import { computed, onMounted, ref } from 'vue'
import { api, post } from '../../api.js'
import Dialog from '../../components/Dialog.vue'
import QrCode from '../../components/QrCode.vue'
import { STATUS, clockTime, dayMonth, hours, longDate, longDateTime, monthYear } from '../../format.js'
import { notify, store } from '../../store.js'

const data = ref(null)
const error = ref('')
const showing = ref(null)
const cancelling = ref(null)
const busy = ref(false)
const dialogError = ref('')
const qr = ref()

async function load() {
  try { data.value = await api('/my/bookings'); error.value = '' } catch (err) { error.value = err.message }
}
onMounted(load)

const isActive = (b) => ['confirmed', 'review'].includes(b.status) || (b.status === 'checked_in' && new Date(b.ends_at) > store.now)
const active = computed(() => data.value?.bookings.filter(isActive) ?? [])
const history = computed(() => data.value?.bookings.filter((b) => !isActive(b)) ?? [])
const frozen = computed(() => data.value?.restrictions.filter((r) => r.status === 'active') ?? [])
const changeable = (b) => b.status === 'confirmed' && store.now <= new Date(b.cancel_until).getTime()
const badge = (b) => {
  if (b.replaced_by) return ['Dipindah', 'off']
  return STATUS[b.status]
}
const explain = (b) => b.review_reason ?? (b.status === 'cancelled_admin' ? b.close_reason : null)

async function cancel() {
  busy.value = true
  dialogError.value = ''
  try {
    await post(`/my/bookings/${cancelling.value.id}/cancel`)
    notify('Booking dibatalkan. Slot dan jatah bulananmu sudah kembali.')
    cancelling.value = null
  } catch (err) { dialogError.value = err.message } finally { busy.value = false }
  load()
}
</script>

<template>
  <div class="row">
    <RouterLink class="btn" to="/booking">Jadwal</RouterLink>
    <RouterLink class="btn primary" to="/booking/saya" aria-current="page">Booking Saya</RouterLink>
  </div>
  <div v-if="error" class="alert bad" role="alert">{{ error }}</div>
  <div v-for="r in frozen" :key="r.month" class="alert bad">
    Hak booking Anda dibekukan untuk <b>{{ monthYear(r.month) }}</b> karena No-Show pada booking {{ r.code }}. Alasan: {{ r.reason }}
    Jika keberatan, hubungi Human Capital.
  </div>

  <section class="card">
    <h2 class="card-title">Booking aktif</h2>
    <p v-if="data && !active.length" class="empty">Belum ada booking aktif. <RouterLink to="/booking">Lihat jadwal lapangan</RouterLink></p>
    <div v-for="b in active" :key="b.id" class="item">
      <div class="row between"><b class="name">{{ b.code }} · {{ b.court }} · {{ b.sport }}</b><span class="badge" :class="badge(b)[1]">{{ badge(b)[0] }}</span></div>
      <div class="kv"><span>Jadwal</span><b>{{ longDate(b.date) }} · {{ hours(b.start_hour, b.end_hour) }}</b></div>
      <div v-if="b.status === 'confirmed'" class="kv"><span>Jendela check-in</span><b>{{ clockTime(b.checkin_from) }}–{{ clockTime(b.checkin_to) }}</b></div>
      <div v-if="b.status === 'confirmed'" class="kv"><span>Bisa dibatalkan sampai</span><b>{{ changeable(b) ? longDateTime(b.cancel_until) : 'Batas sudah lewat' }}</b></div>
      <div v-if="b.status === 'review'" class="alert warn">Tidak ada check-in yang tercatat. Admin sedang memeriksa booking ini. Jika lapangan sebenarnya dipakai, segera hubungi petugas GSC.</div>
      <div v-if="b.status === 'confirmed'" class="row">
        <button class="btn primary" type="button" @click="showing = b">Tampilkan QR</button>
        <template v-if="changeable(b)">
          <RouterLink class="btn" :to="{ path: '/booking', query: { pindah: b.id } }">Pindah jadwal</RouterLink>
          <button class="btn danger" type="button" @click="cancelling = b; dialogError = ''">Batalkan booking</button>
        </template>
      </div>
    </div>
  </section>

  <section class="card">
    <h2 class="card-title">Riwayat</h2>
    <p v-if="data && !history.length" class="empty">Belum ada riwayat booking.</p>
    <div v-for="b in history" :key="b.id" class="past">
      <div class="row between">
        <span>{{ b.court_short }} · {{ dayMonth(b.date) }} {{ b.date.slice(0, 4) }} · {{ hours(b.start_hour, b.end_hour) }} · {{ b.code }}</span>
        <span class="badge" :class="badge(b)[1]">{{ badge(b)[0] }}</span>
      </div>
      <p v-if="explain(b)" class="note">{{ explain(b) }}</p>
    </div>
  </section>

  <Dialog v-if="showing" :title="showing.code" cancel="Tutup" confirm="Unduh QR" @confirm="qr.download()" @close="showing = null">
    <div class="qr"><QrCode ref="qr" :code="showing.code" :size="240" />
      <p>Tunjukkan ke petugas pukul {{ clockTime(showing.checkin_from) }}–{{ clockTime(showing.checkin_to) }}. Peserta lain juga boleh menunjukkan QR ini.</p></div>
  </Dialog>
  <Dialog v-if="cancelling" title="Batalkan booking ini?" confirm="Ya, batalkan" :busy="busy" :error="dialogError" @confirm="cancel" @close="cancelling = null">
    <p>{{ cancelling.court }}, {{ longDate(cancelling.date) }} pukul {{ hours(cancelling.start_hour, cancelling.end_hour) }}. Slot akan langsung terbuka untuk pegawai lain.</p>
  </Dialog>
</template>

<style scoped>
.item { display: flex; flex-direction: column; gap: 10px; }
.item + .item { border-top: 1px solid var(--line); padding-top: 14px; }
.name { font-size: 15px; font-weight: 600; }
.past { font-size: 12px; display: flex; flex-direction: column; gap: 4px; }
.past + .past { border-top: 1px solid var(--line); padding-top: 10px; }
.qr { text-align: center; }
</style>
