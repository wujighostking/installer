import type { InstallerApi } from '@installer/shared'
import { IPC_CHANNELS } from '@installer/shared'
import { contextBridge, ipcRenderer } from 'electron'

const api: InstallerApi = {
  getAppInfo: () => ipcRenderer.invoke(IPC_CHANNELS.getAppInfo),
  ping: () => ipcRenderer.invoke(IPC_CHANNELS.ping),
}

contextBridge.exposeInMainWorld('api', api)
