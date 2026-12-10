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

/** 导出应用设置的最终结果 */
export interface ExportInstalledAppsResult {
  /** 是否真正写出文件（用户取消保存时为 false） */
  exported: boolean
  /** 导出文件绝对路径（成功时存在） */
  filePath?: string
}

/** 导入应用设置的最终结果 */
export interface ImportInstalledAppsResult {
  /** 是否真正读取文件（用户取消选择时为 false） */
  imported: boolean
  /** 导入的应用列表 */
  apps: InstalledApp[]
  /** 导入文件绝对路径（成功时存在） */
  filePath?: string
}

/** 单个安装包下载失败信息 */
export interface DownloadFailure {
  /** 应用名称 */
  name: string
  /** 下载地址 */
  url: string
  /** 失败原因 */
  error: string
}

/** 下载安装包的最终结果 */
export interface DownloadInstallersResult {
  /** 是否已取消（用户未选择下载目录） */
  canceled: boolean
  /** 下载目标目录（未取消时存在） */
  directory?: string
  /** 有下载地址、需要下载的应用总数 */
  total: number
  /** 下载成功的数量 */
  succeeded: number
  /** 因缺少下载地址而被跳过的应用数 */
  skipped: number
  /** 下载失败列表 */
  failed: DownloadFailure[]
}

/** IPC 通道名集中管理，保证 main 与 renderer 两侧一致 */
export const IPC_CHANNELS = {
  scanInstalledApps: 'app:scan-installed-apps',
  exportInstalledApps: 'app:export-installed-apps',
  importInstalledApps: 'app:import-installed-apps',
  downloadInstallers: 'app:download-installers',
} as const

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS]

/** preload 通过 contextBridge 暴露给 renderer 的 API（window.api） */
export interface InstallerApi {
  scanInstalledApps: () => Promise<IpcResult<InstalledApp[]>>
  exportInstalledApps: (apps: InstalledApp[]) => Promise<IpcResult<ExportInstalledAppsResult>>
  importInstalledApps: () => Promise<IpcResult<ImportInstalledAppsResult>>
  downloadInstallers: (apps: InstalledApp[]) => Promise<IpcResult<DownloadInstallersResult>>
}
