<script setup>
import { computed } from 'vue'
import { dateTime } from './format.js'
import { store } from './store.js'
const simulated = computed(() => store.me?.simulated)
</script>

<template>
  <div v-if="simulated" class="sim-banner">Jam simulasi aktif: {{ dateTime(store.now) }} WIB · data contoh</div>
  <RouterView />
  <div class="toast-area" role="status" aria-live="polite">
    <div v-if="store.notice" class="toast" :class="store.notice.type">
      <span>{{ store.notice.text }}</span>
      <button type="button" aria-label="Tutup pesan" @click="store.notice = null">×</button>
    </div>
  </div>
</template>
