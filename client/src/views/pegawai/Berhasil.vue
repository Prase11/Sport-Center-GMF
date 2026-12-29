<script setup>
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { api } from '../../api.js'
import QrCode from '../../components/QrCode.vue'
import { clockTime, hours, shortDate } from '../../format.js'

const route = useRoute()
const b = ref(null)
const error = ref('')
const qr = ref()
onMounted(async () => {
  try { b.value = await api(`/my/bookings/${route.params.id}`) } catch (err) { error.value = err.message }
})
</script>

<template>
  <div v-if="error" class="alert bad" role="alert">{{ error }}</div>
  <section v-if="b" class="card done">
    <h2 class="card-title">Booking berhasil</h2>
    <QrCode ref="qr" :code="b.code" />
    <div class="code big">{{ b.code }}</div>
    <p>Simpan QR ini, lalu tunjukkan ke petugas.</p>
    <div class="kv"><b>{{ b.court_short }} · {{ b.sport }}</b><b>{{ shortDate(b.date) }} · {{ hours(b.start_hour, b.end_hour) }}</b></div>
    <div class="kv"><span>Check-in</span><b>{{ clockTime(b.checkin_from) }}–{{ clockTime(b.checkin_to) }}</b></div>
    <button class="btn primary block" type="button" @click="qr.download()">Unduh QR</button>
    <RouterLink class="btn block" to="/booking/saya">Lihat Booking Saya</RouterLink>
  </section>
</template>

<style scoped>
.done { width: min(460px, 100%); align-self: center; align-items: center; text-align: center; }
.kv { width: 100%; }
.big { font-size: 24px; }
p { font-size: 12px; color: var(--muted); }
</style>
