<script setup>
import QRCode from 'qrcode'
import { onMounted, ref, watch } from 'vue'

const props = defineProps({ code: { type: String, required: true }, size: { type: Number, default: 178 } })
const canvas = ref()
const draw = () => QRCode.toCanvas(canvas.value, props.code, { width: props.size, margin: 2, errorCorrectionLevel: 'M' })
onMounted(draw)
watch(() => props.code, draw)

/** Gambar PNG berisi QR dan kode dalam teks, supaya tetap terbaca bila kamera petugas gagal. */
async function download() {
  const out = document.createElement('canvas')
  out.width = 480
  out.height = 560
  const g = out.getContext('2d')
  g.fillStyle = '#fff'
  g.fillRect(0, 0, out.width, out.height)
  const qr = document.createElement('canvas')
  await QRCode.toCanvas(qr, props.code, { width: 440, margin: 2 })
  g.drawImage(qr, 20, 20)
  g.fillStyle = '#006298'
  g.font = '600 40px Montserrat, sans-serif'
  g.textAlign = 'center'
  g.fillText(props.code, 240, 515)
  const a = document.createElement('a')
  a.href = out.toDataURL('image/png')
  a.download = `${props.code}.png`
  a.click()
}
defineExpose({ download })
</script>

<template>
  <canvas ref="canvas" role="img" :aria-label="`QR kode ${code}`" />
</template>
