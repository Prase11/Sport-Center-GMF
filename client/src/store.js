import { reactive } from 'vue'
import { api, post } from './api.js'

export const store = reactive({
  me: null,
  ready: false,
  now: Date.now(), // jam server, diperbarui tiap detik
  draft: null, // pilihan slot yang dibawa ke halaman konfirmasi
  notice: null, // { type: 'ok' | 'error', text }
})

let offset = 0
setInterval(() => { store.now = Date.now() + offset }, 1000)
export function syncClock(serverNow) {
  offset = new Date(serverNow).getTime() - Date.now()
  store.now = Date.now() + offset
}

export async function loadMe() {
  try {
    store.me = await api('/me')
    syncClock(store.me.serverNow)
  } catch (err) {
    if (err.status !== 401) throw err
    store.me = null
  } finally { store.ready = true }
}
export const hasRole = (role) => Boolean(store.me?.roles.includes(role))
export function homePath() {
  if (hasRole('pegawai')) return '/booking'
  if (hasRole('petugas')) return '/petugas'
  if (hasRole('admin')) return '/admin'
  return '/kebijakan/no-show'
}
export async function signOut() {
  await post('/logout').catch(() => {})
  store.me = null
  store.draft = null
}

let timer
export function notify(text, type = 'ok') {
  clearTimeout(timer)
  store.notice = { text, type }
  timer = setTimeout(() => { store.notice = null }, type === 'error' ? 8000 : 4500)
}
