import type { DownloadProgress, InstallerApi } from '@installer/shared'
import type { IpcRendererEvent } from 'electron'
import { IPC_CHANNELS } from '@installer/shared'
import { contextBridge, ipcRenderer } from 'electron'

const api: InstallerApi = {
  scanInstalledApps: () => ipcRenderer.invoke(IPC_CHANNELS.scanInstalledApps),
  downloadInstaller: req => ipcRenderer.invoke(IPC_CHANNELS.downloadInstaller, req),
  onDownloadProgress: (callback) => {
    const listener = (_event: IpcRendererEvent, progress: DownloadProgress): void => {
      callback(progress)
    }
    ipcRenderer.on(IPC_CHANNELS.downloadProgress, listener)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.downloadProgress, listener)
  },
  chooseDirectory: () => ipcRenderer.invoke(IPC_CHANNELS.chooseDirectory),
}

contextBridge.exposeInMainWorld('api', api)
