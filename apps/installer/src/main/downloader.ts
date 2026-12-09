import type {
  DownloadInstallerResult,
  DownloadProgress,
  InstalledApp,
} from '@installer/shared'
import { execFile } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import { access, readdir, unlink } from 'node:fs/promises'
import { basename, join } from 'node:path'
import process from 'node:process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

export interface DownloadContext {
  app: InstalledApp
  /** 已确保存在的目标目录 */
  targetDir: string
  onProgress: (progress: DownloadProgress) => void
}

/** 按当前平台分派下载逻辑 */
export async function downloadInstaller(ctx: DownloadContext): Promise<DownloadInstallerResult> {
  if (process.platform === 'darwin')
    return downloadMac(ctx)
  if (process.platform === 'win32')
    return downloadWindows(ctx)
  return {
    downloaded: false,
    source: 'none',
    message: '当前平台暂不支持下载安装包',
  }
}

// ---------- macOS ----------

interface HomebrewCask {
  token?: string
  name?: string[]
  url?: string
}

/** 读取本机已安装的 Homebrew cask（含真实安装包下载地址 url） */
async function readHomebrewCasks(): Promise<HomebrewCask[]> {
  try {
    const { stdout } = await execFileAsync('brew', [
      'info',
      '--cask',
      '--json=v2',
      '--installed',
    ])
    const parsed = JSON.parse(stdout) as { casks?: HomebrewCask[] }
    return parsed.casks ?? []
  }
  catch {
    return []
  }
}

/** 按应用名匹配对应 cask（与 scanner 保持一致的匹配策略） */
function findCaskForApp(casks: HomebrewCask[], app: InstalledApp): HomebrewCask | undefined {
  const name = app.name.toLowerCase()
  const fallback = app.path.split('/').pop()!.replace(/\.app$/, '').toLowerCase()
  return casks.find((cask) => {
    const candidates = [
      cask.token ?? '',
      ...(cask.name ?? []),
    ].map(s => s.toLowerCase())
    return candidates.includes(name) || candidates.includes(fallback)
  })
}

async function hasMASReceipt(appPath: string): Promise<boolean> {
  try {
    await access(join(appPath, 'Contents', '_MASReceipt', 'receipt'))
    return true
  }
  catch {
    return false
  }
}

async function downloadMac(ctx: DownloadContext): Promise<DownloadInstallerResult> {
  const { app, targetDir, onProgress } = ctx
  onProgress({ appId: app.id, name: app.name, phase: 'resolving' })

  // App Store 应用没有独立安装包，直接拒绝
  if (await hasMASReceipt(app.path)) {
    return {
      downloaded: false,
      source: 'none',
      message: '该应用来自 Mac App Store，无法直接下载安装包',
    }
  }

  // 优先使用扫描阶段已解析出的直接下载地址，缺失时回退到 Homebrew cask
  let url = app.downloadUrl
  if (!url) {
    const casks = await readHomebrewCasks()
    url = findCaskForApp(casks, app)?.url ?? ''
  }

  if (!url) {
    return {
      downloaded: false,
      source: 'none',
      message: '未在 Homebrew cask 中找到该应用的安装包下载地址',
    }
  }

  const filePath = await downloadViaHttp(url, targetDir, ctx)
  return { downloaded: true, filePath, source: 'homebrew' }
}

// ---------- Windows ----------

/** 通过 winget search 解析候选 packageId 列表 */
function parseWingetSearchIds(stdout: string): string[] {
  const ids: string[] = []
  let inData = false
  for (const rawLine of stdout.split(/\r?\n/)) {
    if (!inData) {
      if (/^\s*-{3,}/.test(rawLine)) {
        inData = true
      }
      continue
    }
    const line = rawLine.trim()
    if (!line)
      continue
    // winget 表格各列以两个以上空格对齐；packageId 内部不含空格
    const cols = line.split(/\s{2,}/)
    if (cols.length >= 2)
      ids.push(cols[1]!)
  }
  return ids
}

async function resolveWingetPackageId(app: InstalledApp): Promise<string | undefined> {
  try {
    const { stdout } = await execFileAsync(
      'winget',
      [
        'search',
        '--query',
        app.name,
        '--source',
        'winget',
        '--accept-source-agreements',
      ],
      { maxBuffer: 4 * 1024 * 1024 },
    )
    const ids = parseWingetSearchIds(stdout)
    // 优先完全匹配（忽略大小写），否则取第一个候选
    return ids.find(id => id.toLowerCase() === app.name.toLowerCase()) ?? ids[0]
  }
  catch {
    return undefined
  }
}

async function downloadWindows(ctx: DownloadContext): Promise<DownloadInstallerResult> {
  const { app, targetDir, onProgress } = ctx
  onProgress({ appId: app.id, name: app.name, phase: 'resolving' })

  const packageId = await resolveWingetPackageId(app)
  if (!packageId) {
    return {
      downloaded: false,
      source: 'none',
      message: '未在 winget 源中找到该应用的安装包',
    }
  }

  onProgress({ appId: app.id, name: app.name, phase: 'downloading' })
  const before = new Set(await safeReadDir(targetDir))
  await execFileAsync(
    'winget',
    [
      'download',
      '--id',
      packageId,
      '--download-directory',
      targetDir,
      '--accept-source-agreements',
      '--accept-package-agreements',
      '--silent',
    ],
    { maxBuffer: 8 * 1024 * 1024 },
  )

  const after = await safeReadDir(targetDir)
  const created = after.filter(name => !before.has(name))
  if (created.length === 0) {
    return {
      downloaded: false,
      source: 'winget',
      message: 'winget 下载完成但未在目标目录发现安装包文件',
    }
  }

  const filePath = join(targetDir, created[0]!)
  return { downloaded: true, filePath, source: 'winget' }
}

// ---------- 通用下载与工具 ----------

function safeReadDir(dir: string): Promise<string[]> {
  return readdir(dir).catch(() => [])
}

function filenameFromUrl(url: string): string {
  try {
    const name = basename(new URL(url).pathname)
    return name && name !== '/'
      ? decodeURIComponent(name)
      : ''
  }
  catch {
    return ''
  }
}

function filenameFromDisposition(header: string | null): string {
  if (!header)
    return ''
  const match = /filename\*?=(?:UTF-8''|"?)([^";]+)/i.exec(header)
  return match
    ? decodeURIComponent(match[1]!)
    : ''
}

/** 流式 HTTP 下载，边下载边回传字节进度，返回最终文件路径 */
async function downloadViaHttp(
  url: string,
  targetDir: string,
  ctx: DownloadContext,
): Promise<string> {
  const { app, onProgress } = ctx
  const res = await fetch(url, { redirect: 'follow' })
  if (!res.ok || !res.body)
    throw new Error(`下载失败：HTTP ${res.status}`)

  const fileName = filenameFromDisposition(res.headers.get('content-disposition'))
    || filenameFromUrl(url)
    || `${app.name}-${app.version || 'unknown'}`
  const filePath = join(targetDir, fileName)

  const total = Number(res.headers.get('content-length')) || 0
  onProgress({
    appId: app.id,
    name: app.name,
    phase: 'downloading',
    receivedBytes: 0,
    totalBytes: total,
  })

  const ws = createWriteStream(filePath)
  const reader = res.body.getReader()
  let received = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done)
        break
      received += value.byteLength
      if (!ws.write(value)) {
        await new Promise<void>(resolve => ws.once('drain', () => resolve()))
      }
      onProgress({
        appId: app.id,
        name: app.name,
        phase: 'downloading',
        receivedBytes: received,
        totalBytes: total,
      })
    }
    await new Promise<void>((resolve, reject) => {
      ws.end((err?: Error | null) => (err
        ? reject(err)
        : resolve()))
    })
    return filePath
  }
  catch (err) {
    ws.destroy()
    await unlink(filePath).catch(() => {})
    throw err
  }
  finally {
    reader.releaseLock()
  }
}
