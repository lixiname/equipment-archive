import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createWebHashHistory, createRouter } from 'vue-router'
import { ui } from './ui'
import { ElMessage } from 'element-plus/es/components/message/index.mjs'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import 'element-plus/dist/index.css'
import './style.css'
import { ServiceError } from '@ea/domain'
import App from './App.vue'
import Orders from './pages/Orders.vue'
const router = createRouter({
  history: createWebHashHistory(),
  scrollBehavior: () => ({ top: 0 }),
  routes: [
    { path: '/orders', component: Orders },
    { path: '/todo', component: Orders },
    { path: '/line/:id', component: () => import('./pages/LineView.vue') },
    { path: '/devices', component: () => import('./pages/Devices.vue') },
    { path: '/library/categories', component: () => import('./pages/Categories.vue') },
    { path: '/library/:tab', component: () => import('./pages/Library.vue') },
    { path: '/reports', component: () => import('./pages/Reports.vue') },
    { path: '/users', component: () => import('./pages/Users.vue') },
    { path: '/:pathMatch(.*)*', redirect: '/orders' },
  ],
})
function show(err: unknown) {
  if (err === 'cancel' || err === 'close') return
  if (err instanceof ServiceError && err.status === 401 && !location.hash.includes('login')) {
    if (err.message === '请重新登录') {
      sessionStorage.setItem('signedOut', '1')
      location.reload()
      return
    }
  }
  ElMessage.error({
    message: err instanceof Error ? err.message : '操作失败，请重试',
    duration: 4200,
    grouping: true,
  })
  if (!(err instanceof ServiceError)) console.error(err)
}
window.addEventListener('unhandledrejection', (e) => {
  e.preventDefault()
  show(e.reason)
})
const app = createApp(App)
app.config.errorHandler = show
app.use(createPinia()).use(router).use(ui, { locale: zhCn }).mount('#app')
