import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// renderer 是独立的纯前端子包：
// - 开发：Electron 主进程通过 loadURL 加载此处的 dev server
// - 生产：构建为静态资源（base 设为相对路径，供 file:// 加载）
export default defineConfig({
  plugins: [
    vue(),
  ],
  base: './',
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
})
