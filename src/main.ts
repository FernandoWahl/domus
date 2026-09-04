import './assets/main.css'
// Import Swiper styles
import 'swiper/css'
import 'swiper/css/navigation'
import 'swiper/css/pagination'
import 'jsvectormap/dist/jsvectormap.css'
import 'flatpickr/dist/flatpickr.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import VueApexCharts from 'vue3-apexcharts'
import { useAuth } from './composables/useAuth'

// Oh Vue Icons - Material Design e FontAwesome
import { OhVueIcon, addIcons } from 'oh-vue-icons'
import * as MdIcons from 'oh-vue-icons/icons/md'
import * as FaIcons from 'oh-vue-icons/icons/fa'

addIcons(...Object.values(MdIcons), ...Object.values(FaIcons))

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)
app.use(router)
app.use(VueApexCharts)
app.component('VIcon', OhVueIcon)

// Initialize auth
const { initialize } = useAuth()
initialize()

app.mount('#app')
