import type { InstallerApi } from '@installer/shared'
import { IPC_CHANNELS } from '@installer/shared'
import { contextBridge, ipcRenderer } from 'electron'

const api: InstallerApi = {
  scanInstalledApps: () => ipcRenderer.invoke(IPC_CHANNELS.scanInstalledApps),
  exportInstalledApps: () => ipcRenderer.invoke(IPC_CHANNELS.exportInstalledApps),
}

contextBridge.exposeInMainWorld('api', api)
