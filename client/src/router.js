import { createRouter, createWebHistory } from 'vue-router'
import MyHcLayout from './layouts/MyHcLayout.vue'
import { hasRole, homePath, loadMe, store } from './store.js'

const page = (path, title, component) => ({ path, component, meta: { title } })

export const router = createRouter({
  history: createWebHistory(),
  scrollBehavior: () => ({ top: 0 }),
  routes: [
    { path: '/', redirect: () => (store.me ? homePath() : '/login') },
    { path: '/login', component: () => import('./views/Login.vue'), meta: { open: true, title: 'Login' } },
    {
      path: '/booking', component: MyHcLayout, meta: { roles: ['pegawai'] },
      children: [
        page('', 'Booking Lapangan', () => import('./views/pegawai/Booking.vue')),
        page('konfirmasi', 'Konfirmasi', () => import('./views/pegawai/Konfirmasi.vue')),
        page('berhasil/:id', 'Booking Berhasil', () => import('./views/pegawai/Berhasil.vue')),
        page('saya', 'Booking Saya', () => import('./views/pegawai/BookingSaya.vue')),
      ],
    },
    {
      path: '/admin', component: MyHcLayout, meta: { roles: ['admin'] },
      children: [
        page('', 'Dashboard', () => import('./views/admin/Dashboard.vue')),
        page('booking', 'Booking & Check-in', () => import('./views/admin/Booking.vue')),
        page('jadwal', 'Jadwal & Blokir', () => import('./views/admin/Jadwal.vue')),
        page('kuota', 'Kuota Dinas', () => import('./views/admin/Kuota.vue')),
        page('laporan', 'Laporan', () => import('./views/admin/Laporan.vue')),
      ],
    },
    {
      path: '/kebijakan', component: MyHcLayout, meta: { roles: ['kebijakan'] },
      children: [
        page('no-show', 'Konfirmasi No-Show', () => import('./views/kebijakan/NoShow.vue')),
        page('pembekuan', 'Pembekuan', () => import('./views/kebijakan/Pembekuan.vue')),
        page('laporan', 'Laporan', () => import('./views/admin/Laporan.vue')),
        page('pengaturan', 'Pengaturan', () => import('./views/kebijakan/Pengaturan.vue')),
        page('audit', 'Audit Log', () => import('./views/kebijakan/Audit.vue')),
      ],
    },
    { path: '/petugas', component: () => import('./views/petugas/HariIni.vue'), meta: { roles: ['petugas'], title: 'Petugas' } },
    { path: '/petugas/scan', component: () => import('./views/petugas/Scan.vue'), meta: { roles: ['petugas'], title: 'Scan QR' } },
    { path: '/petugas/verifikasi/:code', component: () => import('./views/petugas/Verifikasi.vue'), meta: { roles: ['petugas'], title: 'Verifikasi' } },
    { path: '/:rest(.*)*', redirect: '/' },
  ],
})

router.beforeEach(async (to) => {
  if (!store.ready) await loadMe().catch(() => {})
  if (to.meta.open) return store.me ? homePath() : true
  if (!store.me) return { path: '/login', query: to.path === '/' ? {} : { lanjut: to.fullPath } }
  if (to.meta.roles && !to.meta.roles.some(hasRole)) return homePath()
  return true
})
router.afterEach((to) => { document.title = `${to.meta.title ?? 'GSC'} · GSC Booking` })
