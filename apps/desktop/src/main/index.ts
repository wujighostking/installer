import { join } from 'node:path'
import process from 'node:process'
import { app, BrowserWindow, shell } from 'electron'
import { registerAppIpc } from './ipc'

function createWindow(): void {
  const mainWindow = new BrowserWindow({
    width: 1100,
    height: 720,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  // 外部链接交给系统浏览器打开，避免在应用内新开窗口
  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // 区分开发 / 生产环境：
  // - 开发：加载 renderer 子包（@installer/renderer）的 Vite dev server
  // - 生产：加载打包进 out/renderer 的静态文件
  const devServerUrl = process.env.RENDERER_DEV_URL || 'http://localhost:5173'
  if (app.isPackaged) {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
  else {
    mainWindow.loadURL(devServerUrl)
  }
}

app.whenReady().then(() => {
  registerAppIpc()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0)
      createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
