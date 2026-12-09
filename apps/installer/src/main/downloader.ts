import type { DownloadFailure, InstalledApp } from '@installer/shared'
import type { ReadableStream as WebReadableStream } from 'node:stream/web'
import { createWriteStream } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

/** 替换文件名中的路径分隔符与非法字符，避免路径穿越与非法命名 */
function sanitizeFileName(name: string): string {
  const sanitized = name
    .replace(/[\\/:*?"<>|\0]/g, '_')
    .trim()
  return sanitized || 'installer'
}

/** 从 URL 提取下载文件名；无法识别时回退到应用名 + .dmg */
function fileNameFromUrl(url: string, appName: string): string {
  try {
    const pathname = new URL(url).pathname
    const raw = basename(pathname)
    if (raw && extname(raw))
      return raw
    return `${sanitizeFileName(appName)}.dmg`
  }
  catch {
    return `${sanitizeFileName(appName)}.dmg`
  }
}

/** 下载单个安装包到目标目录，返回落盘路径 */
async function downloadOne(url: string, appName: string, destDir: string): Promise<string> {
  const response = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(15 * 60 * 1000),
  })
  if (!response.ok || !response.body) {
    throw new Error(`HTTP ${response.status} ${response.statusText}`)
  }

  const fileName = sanitizeFileName(fileNameFromUrl(url, appName))
  const destPath = join(destDir, fileName)

  await pipeline(
    Readable.fromWeb(response.body as unknown as WebReadableStream),
    createWriteStream(destPath),
  )
  return destPath
}

/** 批量下载安装包，返回成功路径与失败列表 */
export async function downloadInstallers(
  apps: InstalledApp[],
  destDir: string,
): Promise<{ succeeded: string[], failed: DownloadFailure[] }> {
  await mkdir(destDir, { recursive: true })

  const succeeded: string[] = []
  const failed: DownloadFailure[] = []

  for (const app of apps) {
    if (!app.downloadUrl)
      continue
    try {
      const destPath = await downloadOne(app.downloadUrl, app.name, destDir)
      succeeded.push(destPath)
    }
    catch (error) {
      failed.push({
        name: app.name,
        url: app.downloadUrl,
        error: error instanceof Error
          ? error.message
          : String(error),
      })
    }
  }

  return { succeeded, failed }
}
