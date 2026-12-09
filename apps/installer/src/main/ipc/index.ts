import type { AppInfo } from '@installer/shared'
import process from 'node:process'
import { IPC_CHANNELS } from '@installer/shared'
import { app, ipcMain } from 'electron'

export function registerAppIpc(): void {
  ipcMain.handle(IPC_CHANNELS.getAppInfo, (): AppInfo => {
    return {
      name: app.getName(),
      version: app.getVersion(),
      platform: process.platform,
      arch: process.arch,
    }
  })

  ipcMain.handle(IPC_CHANNELS.ping, (): string => {
    return 'pong'
  })
}
