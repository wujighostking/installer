import type { InstallerApi } from '@installer/shared'
import { IPC_CHANNELS } from '@installer/shared'
import { contextBridge, ipcRenderer } from 'electron'

const api: InstallerApi = {
  scanInstalledApps: () => ipcRenderer.invoke(IPC_CHANNELS.scanInstalledApps),
  exportInstalledApps: apps => ipcRenderer.invoke(IPC_CHANNELS.exportInstalledApps, apps),
  importInstalledApps: () => ipcRenderer.invoke(IPC_CHANNELS.importInstalledApps),
  downloadInstallers: apps => ipcRenderer.invoke(IPC_CHANNELS.downloadInstallers, apps),
}

contextBridge.exposeInMainWorld('api', api)
