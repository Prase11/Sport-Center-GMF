<script setup>
import { onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { api } from '../../api.js'
import { STATUS, hours, longDate, wibDate } from '../../format.js'
import { signOut, store } from '../../store.js'

const router = useRouter()
const bookings = ref(null)
const offline = ref(false)
const error = ref('')
const code = ref('')

async function load() {
  try {
    bookings.value = (await api('/gate/today')).bookings
    offline.value = false
    error.value = ''
  } catch (err) {
    offline.value = err.code === 'OFFLINE'
    error.value = err.message
  }
}
const verify = (value) => { if (value.trim()) router.push(`/petugas/verifikasi/${encodeURIComponent(value.trim())}`) }
async function leave() { await signOut(); router.push('/login') }

// Chrome Android menawarkan pemasangan lewat kejadian ini.
const installer = ref(null)
const onInstall = (e) => { e.preventDefault(); installer.value = e }
async function install() { await installer.value.prompt(); installer.value = null }

let timer
onMounted(() => {
  load()
  timer = setInterval(() => { if (!document.hidden) load() }, 15_000)
  window.addEventListener('beforeinstallprompt', onInstall)
})
onUnmounted(() => { clearInterval(timer); window.removeEventListener('beforeinstallprompt', onInstall) })
</script>

<template>
  <div class="gate">
    <header>
      <div><h1>Petugas GSC</h1><p>{{ longDate(wibDate(store.now)) }}</p></div>
      <button type="button" @click="leave">Keluar</button>
    </header>
    <main>
      <div v-if="error" class="alert bad" role="alert">{{ error }}<template v-if="offline"> Check-in tidak bisa dicatat sampai tersambung lagi.</template></div>
      <RouterLink class="g-btn primary" to="/petugas/scan">Scan QR booking</RouterLink>
      <form class="typed" @submit.prevent="verify(code)">
        <input v-model="code" class="code-input" placeholder="Atau ketik kode booking…" aria-label="Kode booking" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go" />
        <button v-if="code.trim()" class="g-btn primary go">Cek</button>
      </form>
      <p v-if="bookings && !bookings.length" class="empty">Belum ada booking hari ini.</p>
      <component :is="b.status === 'confirmed' ? 'button' : 'div'" v-for="b in bookings" :key="b.code" class="g-card"
        :type="b.status === 'confirmed' ? 'button' : undefined" @click="b.status === 'confirmed' && verify(b.code)">
        <div class="top"><span class="time">{{ hours(b.startHour, b.endHour) }}</span>
          <span class="badge" :class="STATUS[b.status][1]">{{ STATUS[b.status][0] }}</span></div>
        <span class="sub">{{ b.courtShort }} · {{ b.sport }} · {{ b.employee }} · {{ b.department }}</span>
      </component>
      <button v-if="installer" type="button" class="g-btn" @click="install">Pasang di layar utama</button>
    </main>
  </div>
</template>

<style scoped>
.typed { display: flex; gap: 8px; }
.go { width: auto; }
</style>
