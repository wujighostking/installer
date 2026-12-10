import type { InstallerApi } from '@installer/shared'
import { IPC_CHANNELS } from '@installer/shared'
import { contextBridge, ipcRenderer } from 'electron'

const api: InstallerApi = {
  scanInstalledApps: () => ipcRenderer.invoke(IPC_CHANNELS.scanInstalledApps),
  exportInstalledApps: apps => ipcRenderer.invoke(IPC_CHANNELS.exportInstalledApps, apps),
  importInstalledApps: () => ipcRenderer.invoke(IPC_CHANNELS.importInstalledApps),
  installApp: app => ipcRenderer.invoke(IPC_CHANNELS.installApp, app),
}

contextBridge.exposeInMainWorld('api', api)
