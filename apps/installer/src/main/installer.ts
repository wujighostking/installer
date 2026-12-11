import type { InstalledApp } from '@installer/shared'
import { execFile } from 'node:child_process'
import { mkdir, readdir, rm } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import process from 'node:process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

/** 单个应用安装的内部结果（IPC 层再映射为 InstallAppResult） */
export interface InstallOutcome {
  success: boolean
  error?: string
  installedPath?: string
}

function run(cmd: string, args: string[]): Promise<{ stdout: string, stderr: string }> {
  return execFileAsync(cmd, args, { maxBuffer: 20 * 1024 * 1024 }) as Promise<{
    stdout: string
    stderr: string
  }>
}

function isPermissionError(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException).code
  return code === 'EACCES' || code === 'EPERM'
}

/** 单引号包裹并转义内部单引号，用于拼接到 shell 命令中 */
function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`
}

/** 转义 AppleScript 字符串字面量（反斜杠与双引号） */
function appleScriptQuote(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

/** 单引号包裹并转义内部单引号（PowerShell 用双单引号转义） */
function psQuote(value: string): string {
  return `'${value.replace(/'/g, `''`)}'`
}

/** 以管理员权限执行一条 shell 命令（macOS 通过 osascript 触发系统授权框） */
async function runAsAdmin(command: string): Promise<void> {
  const script = `do shell script ${appleScriptQuote(command)} with administrator privileges`
  await run('osascript', ['-e', script])
}

// ---------- macOS ----------

/** 期望安装路径：优先使用扫描记录的 path，缺失时回退到 /Applications */
function resolveMacTarget(app: InstalledApp): string {
  if (app.path && app.path.endsWith('.app'))
    return app.path
  const name = app.name || app.id || 'InstalledApp'
  return join('/Applications', `${name}.app`)
}

/** 拷贝 .app 到目标路径，无权限时提权重试（含删除旧版本） */
async function installMacBundle(src: string, target: string): Promise<InstallOutcome> {
  try {
    await rm(target, { recursive: true, force: true }).catch(() => {})
    await run('ditto', [src, target])
  }
  catch (error) {
    if (!isPermissionError(error))
      throw error
    await runAsAdmin(`rm -rf ${shellQuote(target)} && ditto ${shellQuote(src)} ${shellQuote(target)}`)
  }
  return { success: true, installedPath: target }
}

/** 安装 .pkg 包到系统位置（安装路径由包内决定，无法指定） */
async function installMacPkg(pkg: string): Promise<InstallOutcome> {
  await runAsAdmin(`installer -pkg ${shellQuote(pkg)} -target /`)
  return { success: true }
}

/** 挂载 .dmg，取出其中的 .app（或 .pkg）后安装 */
async function installMacDmg(dmg: string, target: string): Promise<InstallOutcome> {
  const mountPoint = join(tmpdir(), `installer-mount-${process.pid}-${Date.now()}`)
  await mkdir(mountPoint, { recursive: true })
  try {
    await run('hdiutil', [
      'attach',
      dmg,
      '-nobrowse',
      '-readonly',
      '-mountpoint',
      mountPoint,
    ])
    const entries = await readdir(mountPoint)
    const appEntry = entries.find(name => name.endsWith('.app'))
    if (appEntry)
      return await installMacBundle(join(mountPoint, appEntry), target)
    const pkgEntry = entries.find(name => name.endsWith('.pkg'))
    if (pkgEntry)
      return await installMacPkg(join(mountPoint, pkgEntry))
    throw new Error('安装包中未找到 .app 或 .pkg')
  }
  finally {
    await run('hdiutil', ['detach', mountPoint]).catch(() => {})
    await rm(mountPoint, { recursive: true, force: true }).catch(() => {})
  }
}

/** 递归查找目录下的 .app 包 */
async function findAppInDir(dir: string): Promise<string | null> {
  const entries = await readdir(dir, { withFileTypes: true })
  for (const entry of entries) {
    const fullPath = join(dir, entry.name)
    if (entry.isDirectory() && entry.name.endsWith('.app'))
      return fullPath
    if (entry.isDirectory()) {
      const found = await findAppInDir(fullPath)
      if (found)
        return found
    }
  }
  return null
}

/** 解压 .zip 等归档并安装其中的 .app */
async function installMacArchive(archive: string, target: string): Promise<InstallOutcome> {
  const extractDir = join(tmpdir(), `installer-extract-${process.pid}-${Date.now()}`)
  await mkdir(extractDir, { recursive: true })
  try {
    await run('ditto', ['-x', '-k', archive, extractDir])
    const appPath = await findAppInDir(extractDir)
    if (!appPath)
      throw new Error('压缩包中未找到 .app')
    return await installMacBundle(appPath, target)
  }
  finally {
    await rm(extractDir, { recursive: true, force: true }).catch(() => {})
  }
}

async function installMac(app: InstalledApp, installerPath: string): Promise<InstallOutcome> {
  const ext = extname(installerPath).toLowerCase()
  switch (ext) {
    case '.pkg':
      return installMacPkg(installerPath)
    case '.app':
      return installMacBundle(installerPath, resolveMacTarget(app))
    case '.dmg':
      return installMacDmg(installerPath, resolveMacTarget(app))
    case '.zip':
      return installMacArchive(installerPath, resolveMacTarget(app))
    default:
      throw new Error(`暂不支持 ${ext || '该类型'} 安装包`)
  }
}

// ---------- Windows ----------

/** 期望安装路径：优先使用扫描记录的 path，缺失时回退到用户本地应用数据目录 */
function resolveWindowsTarget(app: InstalledApp): string {
  if (app.path)
    return app.path
  const name = app.name || app.id || 'InstalledApp'
  return join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), name)
}

/** 将 .zip 压缩包解压到目标安装路径（使用系统自带的 PowerShell Expand-Archive） */
async function installWindowsZip(zip: string, target: string): Promise<InstallOutcome> {
  await mkdir(target, { recursive: true })
  const script = `$ErrorActionPreference = 'Stop'; Expand-Archive -LiteralPath ${psQuote(zip)} -DestinationPath ${psQuote(target)} -Force`
  await run('powershell.exe', [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    script,
  ])
  return { success: true, installedPath: target }
}

async function installWindows(app: InstalledApp, installerPath: string): Promise<InstallOutcome> {
  const ext = extname(installerPath).toLowerCase()
  const targetDir = app.path || ''
  if (ext === '.zip')
    return installWindowsZip(installerPath, resolveWindowsTarget(app))
  // 注意：静默安装参数因安装器而异（NSIS 用 /S，Inno Setup 用 /VERYSILENT），
  // 此处仅覆盖常见 NSIS 与 MSI 场景，其他安装器需按实际类型补充参数。
  if (ext === '.msi') {
    const args = [
      '/i',
      installerPath,
      '/qn',
      '/norestart',
    ]
    if (targetDir)
      args.push(`TARGETDIR=${targetDir}`)
    await run('msiexec.exe', args)
    return { success: true, installedPath: targetDir || undefined }
  }
  if (ext === '.exe') {
    const args = ['/S']
    if (targetDir)
      args.push(`/D=${targetDir}`)
    await run(installerPath, args)
    return { success: true, installedPath: targetDir || undefined }
  }
  throw new Error(`暂不支持 ${ext || '该类型'} 安装包`)
}

// ---------- Linux ----------

async function installLinux(_app: InstalledApp, installerPath: string): Promise<InstallOutcome> {
  const ext = extname(installerPath).toLowerCase()
  // deb/rpm 安装位置由包管理器决定，无法指定自定义路径。
  if (ext === '.deb') {
    await run('pkexec', ['dpkg', '-i', installerPath])
    return { success: true }
  }
  if (ext === '.rpm') {
    await run('pkexec', ['rpm', '-i', installerPath])
    return { success: true }
  }
  throw new Error(`暂不支持 ${ext || '该类型'} 安装包`)
}

/** 按当前平台静默安装单个应用 */
export async function installApp(app: InstalledApp, installerPath: string): Promise<InstallOutcome> {
  switch (process.platform) {
    case 'darwin':
      return installMac(app, installerPath)
    case 'win32':
      return installWindows(app, installerPath)
    case 'linux':
      return installLinux(app, installerPath)
    default:
      throw new Error('当前平台不支持安装')
  }
}
