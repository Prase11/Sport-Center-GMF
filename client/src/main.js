import '@fontsource/montserrat/latin-400.css'
import '@fontsource/montserrat/latin-500.css'
import '@fontsource/montserrat/latin-600.css'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/inter/latin-700.css'
import { createApp } from 'vue'
import { whenSignedOut } from './api.js'
import App from './App.vue'
import { router } from './router.js'
import { store } from './store.js'
import './styles.css'

whenSignedOut(() => {
  const path = router.currentRoute.value.fullPath
  store.me = null
  if (store.ready && !path.startsWith('/login')) router.push({ path: '/login', query: { lanjut: path } })
})
createApp(App).use(router).mount('#app')

if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js').catch(() => {})
