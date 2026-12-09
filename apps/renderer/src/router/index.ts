import { createRouter, createWebHashHistory } from 'vue-router'
// Electron 生产环境通过 file:// 加载，使用 hash 历史模式
const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      name: 'installed-apps',
      component: () => import('../views/InstalledAppsView.vue'),
    },
    {
      path: '/setting',
      name: 'setting',
      component: () => import('../views/SettingView.vue'),
    },
  ],
})

export default router
