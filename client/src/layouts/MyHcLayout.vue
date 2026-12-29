<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { hasRole, signOut, store } from '../store.js'

const route = useRoute()
const router = useRouter()
const open = ref(false)
watch(() => route.fullPath, () => { open.value = false })

const MENUS = [
  ['pegawai', [['/booking', 'Booking Lapangan'], ['/booking/saya', 'Booking Saya']]],
  ['admin', [['/admin', 'Dashboard GSC'], ['/admin/booking', 'Booking & Check-in'], ['/admin/jadwal', 'Jadwal & Blokir'],
    ['/admin/kuota', 'Kuota Dinas'], ['/admin/laporan', 'Laporan']]],
  ['kebijakan', [['/kebijakan/no-show', 'Konfirmasi No-Show'], ['/kebijakan/pembekuan', 'Pembekuan'],
    ['/kebijakan/laporan', 'Laporan'], ['/kebijakan/pengaturan', 'Pengaturan'], ['/kebijakan/audit', 'Audit Log']]],
]
const items = computed(() => MENUS.filter(([role]) => hasRole(role)).flatMap(([, list]) => list))
const isActive = (path) => route.path === path ||
  (path === '/booking' && /^\/booking\/(konfirmasi|berhasil)/.test(route.path))
const subtitle = computed(() => {
  if (store.me?.department) return `Pegawai · ${store.me.department}`
  return hasRole('kebijakan') ? 'Pemilik Kebijakan' : 'Human Capital'
})
const initials = computed(() => store.me?.name.split(' ').slice(0, 2).map((w) => w[0]).join('') ?? '')

async function leave() {
  await signOut()
  router.push('/login')
}
</script>

<template>
  <div class="shell" :class="{ 'menu-open': open }">
    <button class="scrim" type="button" aria-label="Tutup menu" @click="open = false" />
    <aside class="sidebar">
      <div class="logo-slot">[ Logo GMF AeroAsia ]</div>
      <!-- Menu MyHC lain hanya penanda posisi; belum aktif di pilot ini. -->
      <div class="nav-item">Home</div>
      <div class="nav-item">HC Update</div>
      <div class="nav-title">ONBOARDING</div>
      <div class="nav-item">IT Handbook</div>
      <div class="nav-title">OPERATIONS</div>
      <div class="nav-item">Discipline</div>
      <div class="nav-item">Time Management</div>
      <div class="nav-item">Travel Management</div>
      <div class="nav-item">Sport Center</div>
      <nav aria-label="Sport Center">
        <RouterLink v-for="[path, label] in items" :key="path" :to="path" class="nav-item sub"
          :class="{ active: isActive(path) }" :aria-current="isActive(path) ? 'page' : undefined">{{ label }}</RouterLink>
      </nav>
      <div class="nav-title">PEOPLE &amp; ORGANIZATION</div>
      <div class="nav-item">Employee Self Service</div>
      <div class="nav-item">Demography</div>
      <div class="nav-item">Employees</div>
      <div class="nav-item">Organization</div>
    </aside>
    <div class="content">
      <div class="topbar">
        <button class="btn small menu-button" type="button" :aria-expanded="open" @click="open = true">Menu</button>
        <div class="who"><b>{{ store.me?.name }}</b><small>{{ subtitle }}</small></div>
        <div class="avatar" aria-hidden="true">{{ initials }}</div>
        <button class="btn small" type="button" @click="leave">Keluar</button>
      </div>
      <div class="page-head">
        <h1>Sport Center</h1>
        <nav aria-label="Lokasi halaman">Home&nbsp; › &nbsp;Sport Center&nbsp; › &nbsp;{{ route.meta.title }}</nav>
      </div>
      <RouterView />
    </div>
  </div>
</template>
