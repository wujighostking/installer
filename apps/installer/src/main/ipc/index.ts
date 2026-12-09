import type {
  ExportInstalledAppsResult,
  InstalledApp,
  IpcResult,
} from '@installer/shared'
import { writeFile } from 'node:fs/promises'
import { IPC_CHANNELS } from '@installer/shared'
import { dialog, ipcMain } from 'electron'
import { scanInstalledApps } from '../scanner'

function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : String(error)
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
    async (): Promise<IpcResult<ExportInstalledAppsResult>> => {
      try {
        const apps = await scanInstalledApps()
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
          apps,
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
}
