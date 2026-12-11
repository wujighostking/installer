import type {
  ExportInstalledAppsResult,
  ImportInstalledAppsResult,
  InstallAppResult,
  InstalledApp,
  IpcResult,
} from '@installer/shared'
import { readFile, writeFile } from 'node:fs/promises'
import process from 'node:process'
import { IPC_CHANNELS } from '@installer/shared'
import { dialog, ipcMain } from 'electron'
import { installApp } from '../installer'
import { scanInstalledApps } from '../scanner'

function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : String(error)
}

function asString(value: unknown): string {
  return typeof value === 'string'
    ? value
    : ''
}

/** 按平台返回可选的安装包文件扩展名过滤器 */
function installerFilters(): { name: string, extensions: string[] }[] {
  switch (process.platform) {
    case 'darwin':
      return [
        {
          name: '安装包',
          extensions: ['dmg', 'pkg', 'app', 'zip'],
        },
      ]
    case 'win32':
      return [
        {
          name: '安装包',
          extensions: ['exe', 'msi', 'zip'],
        },
      ]
    case 'linux':
      return [
        {
          name: '安装包',
          extensions: ['deb', 'rpm'],
        },
      ]
    default:
      return [
        {
          name: '安装包',
          extensions: ['*'],
        },
      ]
  }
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
    return {
      id: asString(record.id) || `imported-${index}`,
      name: asString(record.name) || `导入应用 ${index + 1}`,
      version: asString(record.version),
      path: asString(record.path),
      downloadUrl: asString(record.downloadUrl),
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
    IPC_CHANNELS.installApp,
    async (_event, app: unknown): Promise<IpcResult<InstallAppResult>> => {
      try {
        const record = (app && typeof app === 'object'
          ? app
          : {}) as Record<string, unknown>
        const target: InstalledApp = {
          id: asString(record.id),
          name: asString(record.name),
          version: asString(record.version),
          path: asString(record.path),
          downloadUrl: asString(record.downloadUrl),
        }
        if (!target.name && !target.id)
          throw new Error('无效的应用信息')

        const result = await dialog.showOpenDialog({
          title: `选择「${target.name}」的安装包`,
          filters: installerFilters(),
          properties: ['openFile'],
        })
        if (result.canceled || result.filePaths.length === 0) {
          return {
            success: true,
            data: {
              canceled: true,
              appId: target.id,
              appName: target.name,
              success: false,
            },
          }
        }

        const installerPath = result.filePaths[0]!
        const outcome = await installApp(target, installerPath)
        return {
          success: true,
          data: {
            canceled: false,
            appId: target.id,
            appName: target.name,
            success: outcome.success,
            error: outcome.error,
            installedPath: outcome.installedPath,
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
