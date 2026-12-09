import type { InstallerApi } from '@installer/shared'
import { IPC_CHANNELS } from '@installer/shared'
import { contextBridge, ipcRenderer } from 'electron'

const api: InstallerApi = {
  scanInstalledApps: () => ipcRenderer.invoke(IPC_CHANNELS.scanInstalledApps),
}

contextBridge.exposeInMainWorld('api', api)
