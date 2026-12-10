import type {
  DownloadInstallersResult,
  ExportInstalledAppsResult,
  ImportInstalledAppsResult,
  InstalledApp,
  IpcResult,
} from '@installer/shared'
import { readFile, writeFile } from 'node:fs/promises'
import { IPC_CHANNELS } from '@installer/shared'
import { dialog, ipcMain } from 'electron'
import { downloadInstallers } from '../downloader'
import { scanInstalledApps } from '../scanner'

function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : String(error)
}

/** 解析导入文件内容，兼容 { apps: [...] } 与裸数组两种格式 */
function parseImportedApps(raw: unknown): InstalledApp[] {
  const isRecord = typeof raw === 'object' && raw !== null
  const list: unknown[] = Array.isArray(raw)
    ? raw
    : isRecord && Array.isArray((raw as Record<string, unknown>).apps)
      ? (raw as { apps: unknown[] }).apps
      : []
  if (list.length === 0)
    throw new Error('文件格式不正确：缺少 apps 数组')

  return list.map((item, index) => {
    const record = (item && typeof item === 'object'
      ? item
      : {}) as Record<string, unknown>
    const str = (value: unknown): string => typeof value === 'string'
      ? value
      : ''
    return {
      id: str(record.id) || `imported-${index}`,
      name: str(record.name) || `导入应用 ${index + 1}`,
      version: str(record.version),
      path: str(record.path),
      downloadUrl: str(record.downloadUrl),
    } satisfies InstalledApp
  })
}

export function registerAppIpc(): void {
  ipcMain.handle(IPC_CHANNELS.scanInstalledApps, async (): Promise<IpcResult<InstalledApp[]>> => {
    try {
      const data = await scanInstalledApps()
      return { success: true, data }
    }
    catch (error) {
      return {
        success: false,
        error: errorMessage(error),
      }
    }
  })

  ipcMain.handle(
    IPC_CHANNELS.exportInstalledApps,
    async (_event, apps: InstalledApp[]): Promise<IpcResult<ExportInstalledAppsResult>> => {
      try {
        const list = Array.isArray(apps)
          ? apps
          : []
        const result = await dialog.showSaveDialog({
          title: '导出应用设置',
          defaultPath: 'installed-apps.json',
          filters: [
            {
              name: 'JSON',
              extensions: ['json'],
            },
          ],
        })
        if (result.canceled || !result.filePath) {
          return {
            success: true,
            data: { exported: false },
          }
        }

        const payload = {
          exportedAt: new Date().toISOString(),
          apps: list,
        }
        await writeFile(result.filePath, JSON.stringify(payload, null, 2), 'utf8')
        return {
          success: true,
          data: { exported: true, filePath: result.filePath },
        }
      }
      catch (error) {
        return {
          success: false,
          error: errorMessage(error),
        }
      }
    },
  )

  ipcMain.handle(
    IPC_CHANNELS.importInstalledApps,
    async (): Promise<IpcResult<ImportInstalledAppsResult>> => {
      try {
        const result = await dialog.showOpenDialog({
          title: '导入应用设置',
          filters: [
            {
              name: 'JSON',
              extensions: ['json'],
            },
          ],
          properties: ['openFile'],
        })
        if (result.canceled || result.filePaths.length === 0) {
          return {
            success: true,
            data: { imported: false, apps: [] },
          }
        }

        const filePath = result.filePaths[0]!
        const content = await readFile(filePath, 'utf8')
        const apps = parseImportedApps(JSON.parse(content))
        return {
          success: true,
          data: { imported: true, apps, filePath },
        }
      }
      catch (error) {
        return {
          success: false,
          error: errorMessage(error),
        }
      }
    },
  )

  ipcMain.handle(
    IPC_CHANNELS.downloadInstallers,
    async (_event, apps: InstalledApp[]): Promise<IpcResult<DownloadInstallersResult>> => {
      try {
        const list = Array.isArray(apps)
          ? apps
          : []
        const downloadable = list.filter(app => Boolean(app.downloadUrl))
        const skipped = list.length - downloadable.length
        if (downloadable.length === 0) {
          return {
            success: true,
            data: {
              canceled: false,
              total: 0,
              succeeded: 0,
              skipped,
              failed: [],
            },
          }
        }

        const result = await dialog.showOpenDialog({
          title: '选择安装包下载目录',
          properties: ['openDirectory', 'createDirectory'],
        })
        if (result.canceled || result.filePaths.length === 0) {
          return {
            success: true,
            data: {
              canceled: true,
              total: downloadable.length,
              succeeded: 0,
              skipped,
              failed: [],
            },
          }
        }

        const directory = result.filePaths[0]!
        const outcome = await downloadInstallers(downloadable, directory)
        return {
          success: true,
          data: {
            canceled: false,
            directory,
            total: downloadable.length,
            succeeded: outcome.succeeded.length,
            skipped,
            failed: outcome.failed,
          },
        }
      }
      catch (error) {
        return {
          success: false,
          error: errorMessage(error),
        }
      }
    },
  )
}
