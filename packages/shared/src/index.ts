/**
 * 跨进程（main / preload / renderer）共享的类型与常量。
 * 该包只包含纯类型与常量，不含任何运行时依赖。
 */

/** 已安装应用的统一描述结构 */
export interface InstalledApp {
  /** 唯一标识：macOS bundle id / Windows 注册表子键 / Linux desktop 文件名 */
  id: string
  /** 显示名称 */
  name: string
  /** 版本号（可能为空） */
  version: string
  /** 安装路径 */
  path: string
  /** 官方下载地址（可能为空，并非所有应用都能获取到） */
  downloadUrl: string
}

/** IPC 请求-响应的统一返回结构，保留跨进程错误信息 */
export type IpcResult<T>
  = | { success: true, data: T }
    | { success: false, error: string }

/** 下载安装包的请求参数 */
export interface DownloadInstallerRequest {
  /** 要下载安装包的应用 */
  app: InstalledApp
  /** 目标目录；为空时使用系统默认下载目录 */
  targetDir?: string
}

/** 安装包下载来源 */
export type InstallerSource = 'homebrew' | 'winget' | 'none'

/** 下载安装包的最终结果 */
export interface DownloadInstallerResult {
  /** 是否真正下载到安装包文件 */
  downloaded: boolean
  /** 安装包文件绝对路径（成功时存在） */
  filePath?: string
  /** 下载来源 */
  source: InstallerSource
  /** 附加说明（例如 App Store 应用无法直接下载） */
  message?: string
}

/** 下载进度事件负载 */
export interface DownloadProgress {
  appId: string
  name: string
  phase: 'starting' | 'resolving' | 'downloading' | 'done' | 'error'
  /** 已下载字节数（仅 downloading 阶段可能提供） */
  receivedBytes?: number
  /** 总字节数（仅 downloading 阶段可能提供，未知时为 0） */
  totalBytes?: number
  /** 完成后的安装包文件路径 */
  filePath?: string
  /** 错误信息（error 阶段） */
  error?: string
}

/** IPC 通道名集中管理，保证 main 与 renderer 两侧一致 */
export const IPC_CHANNELS = {
  scanInstalledApps: 'app:scan-installed-apps',
  downloadInstaller: 'app:download-installer',
  downloadProgress: 'app:download-progress',
  chooseDirectory: 'app:choose-directory',
} as const

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS]

/** preload 通过 contextBridge 暴露给 renderer 的 API（window.api） */
export interface InstallerApi {
  scanInstalledApps: () => Promise<IpcResult<InstalledApp[]>>
  downloadInstaller: (req: DownloadInstallerRequest) => Promise<IpcResult<DownloadInstallerResult>>
  /** 订阅下载进度，返回取消订阅函数 */
  onDownloadProgress: (callback: (progress: DownloadProgress) => void) => () => void
  chooseDirectory: () => Promise<IpcResult<string | null>>
}
