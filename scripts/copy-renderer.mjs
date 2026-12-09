// 将 renderer 子包的构建产物拷贝到 installer 的 out/renderer，
// 供主进程在生产环境通过 loadFile 加载，并被 electron-builder 打包。
import { cpSync, existsSync, rmSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const src = resolve(root, 'apps/renderer/dist')
const dest = resolve(root, 'apps/installer/out/renderer')

if (!existsSync(resolve(src, 'index.html'))) {
  console.error('[copy-renderer] renderer 构建产物不存在，请先执行 renderer 的 build')
  process.exit(1)
}

// 先清空目标目录，避免多次构建残留旧产物
rmSync(dest, { recursive: true, force: true })
cpSync(src, dest, { recursive: true })
console.log('[copy-renderer] renderer dist -> apps/installer/out/renderer')
