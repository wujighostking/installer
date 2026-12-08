import { defineConfig, externalizeDepsPlugin } from 'electron-vite'

// renderer 已提取为独立的 @installer/renderer 子包，
// 此处仅构建 Electron 的 main 与 preload 进程。
export default defineConfig({
  main: {
    plugins: [
      // @installer/shared 为源码直出的 workspace 内部包，需打包进产物而非外部化
      externalizeDepsPlugin({
        exclude: ['@installer/shared'],
      }),
    ],
  },
  preload: {
    plugins: [
      externalizeDepsPlugin({
        exclude: ['@installer/shared'],
      }),
    ],
  },
})
