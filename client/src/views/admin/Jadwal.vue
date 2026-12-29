<script setup>
import { ref } from 'vue'
import { useRoute } from 'vue-router'
import { api } from '../../api.js'
import Blokir from './jadwal/Blokir.vue'
import Kalender from './jadwal/Kalender.vue'
import Komunitas from './jadwal/Komunitas.vue'
import Lapangan from './jadwal/Lapangan.vue'

const TABS = { kalender: ['Kalender', Kalender], blokir: ['Blokir', Blokir], komunitas: ['Jadwal komunitas', Komunitas], lapangan: ['Lapangan', Lapangan] }
const tab = ref(useRoute().query.tab in TABS ? useRoute().query.tab : 'kalender')
const courts = ref([])
const error = ref('')
async function loadCourts() {
  try { courts.value = await api('/staff/courts') } catch (err) { error.value = err.message }
}
loadCourts()
</script>

<template>
  <div class="row">
    <button v-for="(t, key) in TABS" :key="key" type="button" class="btn" :class="{ primary: tab === key }" :aria-pressed="tab === key" @click="tab = key">{{ t[0] }}</button>
  </div>
  <div v-if="error" class="alert bad" role="alert">{{ error }}</div>
  <component :is="TABS[tab][1]" v-if="courts.length" :courts="courts" @changed="loadCourts" />
</template>
