/**
 * 跨进程（main / preload / renderer）共享的类型与常量。
 * 该包只包含纯类型与常量，不含任何运行时依赖。
 */

export interface AppInfo {
  name: string
  version: string
  platform: string
  arch: string
}

/** IPC 请求-响应的统一返回结构，保留跨进程错误信息 */
export type IpcResult<T>
  = | { success: true, data: T }
    | { success: false, error: string }

/** IPC 通道名集中管理，保证 main 与 renderer 两侧一致 */
export const IPC_CHANNELS = {
  getAppInfo: 'app:get-info',
  ping: 'app:ping',
} as const

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS]

/** preload 通过 contextBridge 暴露给 renderer 的 API（window.api） */
export interface InstallerApi {
  getAppInfo: () => Promise<AppInfo>
  ping: () => Promise<string>
}
