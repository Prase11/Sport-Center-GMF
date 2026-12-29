<script setup>
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { post } from '../api.js'
import { homePath, loadMe } from '../store.js'

const route = useRoute()
const router = useRouter()
const username = ref('')
const password = ref('')
const error = ref('')
const busy = ref(false)

async function submit() {
  busy.value = true
  error.value = ''
  try {
    await post('/login', { username: username.value, password: password.value })
    await loadMe()
    const next = String(route.query.lanjut ?? '')
    // Hanya alamat di dalam aplikasi ini.
    router.replace(/^\/(?!\/)/.test(next) ? next : homePath())
  } catch (err) {
    error.value = err.message
  } finally { busy.value = false }
}
</script>

<template>
  <main class="login">
    <form class="card" @submit.prevent="submit">
      <div class="logo-slot">[ Logo GMF AeroAsia ]</div>
      <div>
        <h1>Sport Center</h1>
        <p class="note">Masuk untuk booking lapangan atau mencatat kedatangan.</p>
      </div>
      <label class="field">ID pegawai
        <input v-model="username" autocomplete="username" autocapitalize="characters" spellcheck="false" required autofocus />
      </label>
      <label class="field">Password
        <input v-model="password" type="password" autocomplete="current-password" required />
      </label>
      <div v-if="error" class="alert bad" role="alert">{{ error }}</div>
      <button class="btn primary block" :disabled="busy">{{ busy ? 'Memeriksa…' : 'Masuk' }}</button>
      <p class="note">Versi pilot memakai akun khusus. Jangan gunakan password MyHC Anda.</p>
    </form>
  </main>
</template>

<style scoped>
.login { min-height: 100vh; display: grid; place-items: center; padding: 20px; }
.card { width: min(380px, 100%); padding: 26px; gap: 16px; }
h1 { font-size: 24px; font-weight: 400; margin-bottom: 4px; }
</style>
