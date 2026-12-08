// 在 `pnpm install` 后确保 Electron 二进制已下载。
// 通过 ELECTRON_MIRROR 指定镜像（默认使用 npmmirror，国内网络更稳定）。
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const electronDir = resolve(root, 'node_modules/electron')

let electronPkg
try {
  electronPkg = require(resolve(electronDir, 'package.json'))
}
catch {
  // electron 尚未安装，跳过
  process.exit(0)
}

// install.js 下载并解压成功后会写入 path.txt
if (existsSync(resolve(electronDir, 'path.txt'))) {
  process.exit(0)
}

const version = electronPkg.version
const mirror = process.env.ELECTRON_MIRROR || 'https://npmmirror.com/mirrors/electron/'

console.log(`[ensure-electron] downloading Electron ${version} from ${mirror}`)

const result = spawnSync(process.execPath, [
  resolve(electronDir, 'install.js'),
], {
  cwd: electronDir,
  stdio: 'inherit',
  env: { ...process.env, ELECTRON_MIRROR: mirror },
})

process.exit(result.status ?? 1)
