import api from '@feathernest/api'
import type {
  AuthSessionDriver,
  AuthUser,
  DeviceLoginPayload,
  DeviceLoginResponse,
  DeviceSessionType,
  LoginPayload,
} from '../types'

const CLIENT_DEVICE_ID_PREFIX = 'feathernest:client-device-id:'
const clientDeviceIds = new Map<string, string>()

export function 获取客户端设备标识(deviceType: DeviceSessionType): string {
  const existingId = clientDeviceIds.get(deviceType)
  if (existingId) {
    return existingId
  }

  const storageKey = `${CLIENT_DEVICE_ID_PREFIX}${deviceType}`
  const storedId = typeof localStorage === 'undefined' ? null : localStorage.getItem(storageKey)
  const deviceId = storedId || crypto.randomUUID()
  if (!storedId && typeof localStorage !== 'undefined') {
    localStorage.setItem(storageKey, deviceId)
  }
  clientDeviceIds.set(deviceType, deviceId)
  return deviceId
}

export interface DeviceTokenSessionDriverOptions {
  deviceName: string
  deviceType: DeviceSessionType
  scope: 'full_client'
  clientVersion?: string
  platform?: string
  persistToken: (token: string | null) => void | Promise<void>
}

function 构建设备登录负载(
  payload: LoginPayload,
  options: DeviceTokenSessionDriverOptions,
): DeviceLoginPayload {
  return {
    username: payload.username,
    password: payload.password,
    captcha_token: payload.captcha_token,
    captcha_randstr: payload.captcha_randstr,
    device_name: options.deviceName,
    client_device_id: 获取客户端设备标识(options.deviceType),
    device_type: options.deviceType,
    scope: options.scope,
    client_version: options.clientVersion,
    platform: options.platform,
  }
}

export function 创建设备令牌会话驱动(
  options: DeviceTokenSessionDriverOptions,
): AuthSessionDriver {
  return {
    mode: 'device-token',
    async 登录(payload: LoginPayload): Promise<AuthUser> {
      const { data } = await api.post<DeviceLoginResponse>(
        '/auth/device/login',
        构建设备登录负载(payload, options),
      )
      await options.persistToken(data.token)
      return data.user
    },
    async 登出(): Promise<void> {
      try {
        await api.post('/auth/device/logout')
      } finally {
        await options.persistToken(null)
      }
    },
    async 获取当前用户(): Promise<AuthUser> {
      const { data } = await api.get<AuthUser>('/users/me')
      return data
    },
    async 清除会话(): Promise<void> {
      await options.persistToken(null)
    },
  }
}
