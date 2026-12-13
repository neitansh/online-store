import { createApp } from 'vue'
import { createPinia } from 'pinia'

import '@fontsource-variable/onest/index.css'
import '@fontsource-variable/unbounded/index.css'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'

import App from '@/App.vue'
import router from '@/router'
import { useAuthStore } from '@/stores/auth'
import '@/style.css'

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)
app.use(router)

// Восстанавливаем сессию до первого рендера навигации: guard и шапка берут
// пользователя из /auth/me, поэтому reload не «разлогинивает» интерфейс.
void useAuthStore(pinia).ensureInitialized()

app.mount('#app')
