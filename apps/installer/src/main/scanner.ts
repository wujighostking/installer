import type { InstalledApp } from '@installer/shared'
import { execFile } from 'node:child_process'
import { access, readdir, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

/** 从 plist / 注册表等解析出的未知值中提取非空字符串 */
function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0
    ? value
    : undefined
}

/** 简单并发限制，避免一次性拉起过多子进程 */
async function mapLimit<T, R>(
  items: T[],
  limit: number,
  mapper: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = Array.from<R>({ length: items.length })
  let next = 0
  const workers = Array.from({
    length: Math.min(limit, items.length),
  }, async () => {
    while (next < items.length) {
      const index = next++
      results[index] = await mapper(items[index]!)
    }
  })
  await Promise.all(workers)
  return results
}

// ---------- macOS ----------

async function readMacInfoPlist(appPath: string): Promise<Record<string, unknown> | null> {
  const plistPath = join(appPath, 'Contents', 'Info.plist')
  try {
    const { stdout } = await execFileAsync('plutil', [
      '-convert',
      'json',
      '-o',
      '-',
      plistPath,
    ])
    return JSON.parse(stdout) as Record<string, unknown>
  }
  catch {
    return null
  }
}

interface HomebrewCask {
  token?: string
  name?: string[]
  homepage?: string
  url?: string
}

/** 从 Homebrew 获取本机已安装 cask 的应用名 → 下载地址映射 */
async function readHomebrewCaskMap(): Promise<Map<string, string>> {
  const map = new Map<string, string>()
  try {
    const { stdout } = await execFileAsync('brew', [
      'info',
      '--cask',
      '--json=v2',
      '--installed',
    ])
    const parsed = JSON.parse(stdout) as { casks?: HomebrewCask[] }
    for (const cask of parsed.casks ?? []) {
      // 安装包直链应为 cask.url；homepage 是项目官网，不是安装包下载地址
      const url = cask.url || ''
      if (!url)
        continue
      for (const name of cask.name ?? [])
        map.set(name.toLowerCase(), url)
      if (cask.token)
        map.set(cask.token.toLowerCase(), url)
    }
  }
  catch {
    // Homebrew 未安装或调用失败时忽略
  }
  return map
}

/** 判断应用是否来自 Mac App Store（存在 _MASReceipt 凭证） */
async function hasMASReceipt(appPath: string): Promise<boolean> {
  try {
    await access(join(appPath, 'Contents', '_MASReceipt', 'receipt'))
    return true
  }
  catch {
    return false
  }
}

/** 通过 iTunes Search API 按 bundleId 查询 App Store 下载地址 */
async function resolveAppStoreUrl(bundleId: string): Promise<string> {
  const url = `https://itunes.apple.com/lookup?bundleId=${encodeURIComponent(bundleId)}&country=CN`
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok)
      return ''
    const json = await res.json() as {
      resultCount?: number
      results?: Array<{ trackViewUrl?: string }>
    }
    return json.results?.[0]?.trackViewUrl ?? ''
  }
  catch {
    return ''
  }
}

async function scanMacApps(): Promise<InstalledApp[]> {
  // 仅扫描用户应用目录；/System/Applications 为系统预装应用目录，直接排除
  const appDirs = [
    '/Applications',
    join(homedir(), 'Applications'),
  ]

  const candidates: string[] = []
  const visited = new Set<string>()
  for (const dir of appDirs) {
    if (visited.has(dir))
      continue
    visited.add(dir)
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    }
    catch {
      continue
    }
    for (const entry of entries) {
      if (entry.isDirectory() && entry.name.endsWith('.app'))
        candidates.push(join(dir, entry.name))
    }
  }

  const homebrewMap = await readHomebrewCaskMap()

  const apps = await mapLimit(candidates, 8, async (appPath): Promise<InstalledApp> => {
    const plist = await readMacInfoPlist(appPath)
    const fallbackName = appPath.split('/').pop()!.replace(/\.app$/, '')
    const id = stringValue(plist?.CFBundleIdentifier) ?? appPath
    const name = stringValue(plist?.CFBundleDisplayName)
      ?? stringValue(plist?.CFBundleName)
      ?? fallbackName

    // 尽力获取下载地址：优先 Homebrew cask，其次 Mac App Store
    let downloadUrl = homebrewMap.get(name.toLowerCase())
      ?? homebrewMap.get(fallbackName.toLowerCase())
      ?? ''
    if (!downloadUrl && await hasMASReceipt(appPath))
      downloadUrl = await resolveAppStoreUrl(id)

    return {
      id,
      name,
      version: stringValue(plist?.CFBundleShortVersionString)
        ?? stringValue(plist?.CFBundleVersion)
        ?? '',
      path: appPath,
      downloadUrl,
    }
  })

  const seen = new Set<string>()
  return apps.filter((app) => {
    // 排除 Apple 系统预装应用（bundle id 以 com.apple. 开头）
    if (app.id.startsWith('com.apple.'))
      return false
    if (seen.has(app.id))
      return false
    seen.add(app.id)
    return true
  })
}

// ---------- Windows ----------

async function scanWindowsApps(): Promise<InstalledApp[]> {
  const script = [
    '$paths = @(',
    '  \'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*\',',
    '  \'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*\',',
    '  \'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*\'',
    ')',
    '$items = foreach ($p in $paths) { Get-ItemProperty $p -ErrorAction SilentlyContinue }',
    '$items | Where-Object { $_.DisplayName } |',
    '  Select-Object DisplayName, DisplayVersion, InstallLocation, PSChildName, URLInfoAbout |',
    '  ConvertTo-Json -Compress',
  ].join('\n')

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        script,
      ],
      { maxBuffer: 20 * 1024 * 1024 },
    )
    const parsed: unknown = JSON.parse(stdout)
    const items = Array.isArray(parsed)
      ? parsed
      : parsed
        ? [parsed]
        : []
    return items.map((item, index) => {
      const record = item as Record<string, unknown>
      return {
        id: stringValue(record.PSChildName)
          ?? stringValue(record.InstallLocation)
          ?? stringValue(record.DisplayName)
          ?? `unknown-${index}`,
        name: stringValue(record.DisplayName) ?? '',
        version: stringValue(record.DisplayVersion) ?? '',
        path: stringValue(record.InstallLocation) ?? '',
        downloadUrl: stringValue(record.URLInfoAbout) ?? '',
      } satisfies InstalledApp
    })
  }
  catch {
    return []
  }
}

// ---------- Linux ----------

interface DesktopEntry {
  name: string
}

/** 解析 .desktop 文件，返回可展示的应用名；隐藏项或非法项返回 null */
function parseDesktopEntry(content: string): DesktopEntry | null {
  let inDesktopEntry = false
  let name: string | undefined
  let noDisplay = false

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (line === '[Desktop Entry]') {
      inDesktopEntry = true
      continue
    }
    if (line.startsWith('[')) {
      inDesktopEntry = false
      continue
    }
    if (!inDesktopEntry)
      continue

    if (line.startsWith('Name=')) {
      name = line.slice('Name='.length).trim()
    }
    else if (line === 'NoDisplay=true') {
      noDisplay = true
    }
  }

  if (noDisplay || !name)
    return null
  return { name }
}

async function scanLinuxApps(): Promise<InstalledApp[]> {
  const appDirs = [
    '/usr/share/applications',
    '/usr/local/share/applications',
    join(homedir(), '.local/share/applications'),
  ]

  const files: string[] = []
  const visited = new Set<string>()
  for (const dir of appDirs) {
    if (visited.has(dir))
      continue
    visited.add(dir)
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    }
    catch {
      continue
    }
    for (const entry of entries) {
      if (entry.isFile() && entry.name.endsWith('.desktop'))
        files.push(join(dir, entry.name))
    }
  }

  const apps = await mapLimit(files, 16, async (file): Promise<InstalledApp | null> => {
    let content: string
    try {
      content = await readFile(file, 'utf8')
    }
    catch {
      return null
    }
    const entry = parseDesktopEntry(content)
    if (!entry)
      return null

    return {
      id: file.split('/').pop()!.replace(/\.desktop$/, ''),
      name: entry.name,
      version: '',
      path: file,
      downloadUrl: '',
    }
  })

  const filtered = apps.filter((app): app is InstalledApp => app !== null)
  const seen = new Set<string>()
  return filtered.filter((app) => {
    if (seen.has(app.id))
      return false
    seen.add(app.id)
    return true
  })
}

/** 按当前平台扫描已安装应用 */
export async function scanInstalledApps(): Promise<InstalledApp[]> {
  switch (process.platform) {
    case 'darwin':
      return scanMacApps()
    case 'win32':
      return scanWindowsApps()
    case 'linux':
      return scanLinuxApps()
    default:
      return []
  }
}
