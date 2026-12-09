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
}

/** IPC 请求-响应的统一返回结构，保留跨进程错误信息 */
export type IpcResult<T>
  = | { success: true, data: T }
    | { success: false, error: string }

/** IPC 通道名集中管理，保证 main 与 renderer 两侧一致 */
export const IPC_CHANNELS = {
  scanInstalledApps: 'app:scan-installed-apps',
} as const

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS]

/** preload 通过 contextBridge 暴露给 renderer 的 API（window.api） */
export interface InstallerApi {
  scanInstalledApps: () => Promise<IpcResult<InstalledApp[]>>
}
