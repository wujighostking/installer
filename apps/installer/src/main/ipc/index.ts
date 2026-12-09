import type { InstalledApp, IpcResult } from '@installer/shared'
import { IPC_CHANNELS } from '@installer/shared'
import { ipcMain } from 'electron'
import { scanInstalledApps } from '../scanner'

export function registerAppIpc(): void {
  ipcMain.handle(IPC_CHANNELS.scanInstalledApps, async (): Promise<IpcResult<InstalledApp[]>> => {
    try {
      const data = await scanInstalledApps()
      return { success: true, data }
    }
    catch (error) {
      return {
        success: false,
        error: error instanceof Error
          ? error.message
          : String(error),
      }
    }
  })
}
