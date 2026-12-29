<script setup>
import jsQR from 'jsqr'
import { onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'

const router = useRouter()
const video = ref()
const problem = ref('')
const hint = ref('')
let stream
let timer
let stopped = false

function explain(err) {
  if (!window.isSecureContext || !navigator.mediaDevices) return 'Kamera hanya bisa dipakai lewat alamat HTTPS. Buka alamat https:// dari laptop, atau ketik kodenya.'
  if (err?.name === 'NotAllowedError') return 'Izin kamera ditolak. Izinkan kamera untuk situs ini di pengaturan browser, atau ketik kodenya.'
  if (err?.name === 'NotFoundError') return 'Kamera tidak ditemukan di perangkat ini. Ketik kode bookingnya.'
  return 'Kamera tidak bisa dibuka. Tutup aplikasi lain yang memakai kamera, atau ketik kodenya.'
}

onMounted(async () => {
  if (!navigator.mediaDevices) { problem.value = explain(); return }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false })
    if (stopped) return stop() // halaman ditutup saat izin masih ditanyakan
    video.value.srcObject = stream
    await video.value.play()
    scan()
  } catch (err) { if (!stopped) problem.value = explain(err) }
})

const canvas = document.createElement('canvas')
const g = canvas.getContext('2d', { willReadFrequently: true })
function scan() {
  if (stopped) return
  const v = video.value
  if (v?.videoWidth) {
    const scale = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight))
    canvas.width = v.videoWidth * scale
    canvas.height = v.videoHeight * scale
    g.drawImage(v, 0, 0, canvas.width, canvas.height)
    const text = jsQR(g.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)?.data
    if (text && /^GSC-[A-Z0-9]{6}$/.test(text)) {
      navigator.vibrate?.(80)
      router.replace(`/petugas/verifikasi/${text}`)
      return
    }
    if (text) hint.value = 'QR ini bukan QR booking GSC.'
  }
  timer = setTimeout(scan, 150)
}
function stop() {
  stopped = true
  clearTimeout(timer)
  stream?.getTracks().forEach((t) => t.stop())
}
onUnmounted(stop)
</script>

<template>
  <div class="gate">
    <header><div><h1>Scan QR booking</h1><p>Arahkan kamera ke QR di HP pegawai</p></div></header>
    <main>
      <div v-if="problem" class="alert bad" role="alert">{{ problem }}</div>
      <video v-else ref="video" playsinline muted />
      <div v-if="hint" class="alert warn" role="status">{{ hint }}</div>
      <RouterLink class="g-btn" to="/petugas">Kembali ke jadwal</RouterLink>
    </main>
  </div>
</template>
