import type {
  DownloadInstallerRequest,
  DownloadInstallerResult,
  DownloadProgress,
  InstalledApp,
  IpcResult,
} from '@installer/shared'
import { mkdir } from 'node:fs/promises'
import { IPC_CHANNELS } from '@installer/shared'
import { app, dialog, ipcMain } from 'electron'
import { downloadInstaller } from '../downloader'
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
    IPC_CHANNELS.downloadInstaller,
    async (event, req: DownloadInstallerRequest): Promise<IpcResult<DownloadInstallerResult>> => {
      const onProgress = (progress: DownloadProgress): void => {
        if (!event.sender.isDestroyed())
          event.sender.send(IPC_CHANNELS.downloadProgress, progress)
      }

      try {
        const targetDir = req.targetDir || app.getPath('downloads')
        await mkdir(targetDir, { recursive: true })
        const data = await downloadInstaller({
          app: req.app,
          targetDir,
          onProgress,
        })
        onProgress({
          appId: req.app.id,
          name: req.app.name,
          phase: 'done',
          filePath: data.filePath,
        })
        return { success: true, data }
      }
      catch (error) {
        const message = errorMessage(error)
        onProgress({
          appId: req.app.id,
          name: req.app.name,
          phase: 'error',
          error: message,
        })
        return { success: false, error: message }
      }
    },
  )

  ipcMain.handle(IPC_CHANNELS.chooseDirectory, async (): Promise<IpcResult<string | null>> => {
    try {
      const result = await dialog.showOpenDialog({
        properties: ['openDirectory', 'createDirectory'],
      })
      if (result.canceled || result.filePaths.length === 0)
        return { success: true, data: null }
      return { success: true, data: result.filePaths[0]! }
    }
    catch (error) {
      return {
        success: false,
        error: errorMessage(error),
      }
    }
  })
}
