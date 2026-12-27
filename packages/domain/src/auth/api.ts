import api from '@feathernest/api'
import type {
  AccessCredentialInfo,
  AuthCapabilities,
  BrowserSessionInfo,
  DeviceSessionListItem,
  AuthUser,
  LoginPayload,
  LoginSessionInfo,
  ProfileUpdatePayload,
  QrLoginPollResponse,
  QrLoginStartResponse,
  QrLoginTicketInfo,
  WebDAVCredentialCreatePayload,
  WebDAVCredentialCreateResponse,
  WebDAVCredentialInfo,
  WebDAVCredentialUpdatePayload,
} from './types'

export async function 登录(payload: LoginPayload): Promise<void> {
  await api.post('/auth/login', payload)
}

export async function 获取认证能力(): Promise<AuthCapabilities> {
  const { data } = await api.get<AuthCapabilities>('/auth/capabilities')
  return data
}

export async function 发起扫码登录(): Promise<QrLoginStartResponse> {
  const { data } = await api.post<QrLoginStartResponse>('/auth/qr/start')
  return data
}

export async function 轮询扫码登录(
  qrId: string,
  pollSecret: string,
): Promise<QrLoginPollResponse> {
  const { data } = await api.post<QrLoginPollResponse>('/auth/qr/poll', {
    qr_id: qrId,
    poll_secret: pollSecret,
  })
  return data
}

export async function 查看扫码登录请求(token: string): Promise<QrLoginTicketInfo> {
  const { data } = await api.post<QrLoginTicketInfo>('/auth/qr/inspect', { token })
  return data
}

export async function 确认扫码登录(token: string): Promise<QrLoginPollResponse> {
  const { data } = await api.post<QrLoginPollResponse>('/auth/qr/approve', { token })
  return data
}

export async function 获取当前用户(): Promise<AuthUser> {
  const { data } = await api.get<AuthUser>('/users/me')
  return data
}

export async function 退出登录(): Promise<void> {
  await api.post('/auth/logout')
}

export async function 获取设备会话列表(): Promise<DeviceSessionListItem[]> {
  const { data } = await api.get<DeviceSessionListItem[]>('/auth/device/sessions')
  return data
}

export async function 撤销设备会话(sessionId: string): Promise<void> {
  await api.delete(`/auth/device/sessions/${sessionId}`)
}

export async function 撤销所有设备会话(): Promise<void> {
  await api.delete('/auth/device/sessions')
}

export async function 获取访问凭证(): Promise<AccessCredentialInfo[]> {
  const { data } = await api.get<AccessCredentialInfo[]>('/auth/credentials')
  return data
}

export async function 吊销访问凭证(item: AccessCredentialInfo): Promise<void> {
  switch (item.protocol) {
    case 'webdav':
      return 吊销WebDAV凭证(item.id)
    case 'mcp':
      await api.delete(`/auth/mcp/token/${item.id}`)
      break
    case 's3':
      await api.delete(`/files/protocols/credentials/${item.id}`)
      break
    case 'git':
      if (!item.repo_id) throw new Error('缺少 Git 仓库信息')
      await api.delete(`/files/protocols/git/${item.repo_id}/tokens/${item.id}`)
      break
  }
}

export async function 获取WebDAV凭证(): Promise<WebDAVCredentialInfo[]> {
  const { data } = await api.get<WebDAVCredentialInfo[]>('/auth/webdav/credentials')
  return data
}

export async function 创建WebDAV凭证(
  payload: WebDAVCredentialCreatePayload,
): Promise<WebDAVCredentialCreateResponse> {
  const { data } = await api.post<WebDAVCredentialCreateResponse>(
    '/auth/webdav/credentials',
    payload,
  )
  return data
}

export async function 更新WebDAV凭证(
  id: string,
  payload: WebDAVCredentialUpdatePayload,
): Promise<WebDAVCredentialInfo> {
  const { data } = await api.patch<WebDAVCredentialInfo>(
    `/auth/webdav/credentials/${id}`,
    payload,
  )
  return data
}

export async function 吊销WebDAV凭证(id: string): Promise<void> {
  await api.delete(`/auth/webdav/credentials/${id}`)
}

export async function 获取浏览器会话列表(): Promise<BrowserSessionInfo[]> {
  const { data } = await api.get<BrowserSessionInfo[]>('/auth/browser/sessions')
  return data
}

export async function 撤销浏览器会话(sessionId: string): Promise<void> {
  await api.delete(`/auth/browser/sessions/${sessionId}`)
}

export async function 撤销所有浏览器会话(): Promise<void> {
  await api.delete('/auth/browser/sessions')
}

/** 合并浏览器与原生设备会话，按最近活跃时间倒序。 */
export async function 获取全部登录会话(): Promise<LoginSessionInfo[]> {
  const [devices, browsers] = await Promise.all([
    获取设备会话列表(),
    获取浏览器会话列表(),
  ])
  return [...devices, ...browsers].sort((left, right) => {
    const leftTime = new Date(left.last_used_at).getTime()
    const rightTime = new Date(right.last_used_at).getTime()
    return rightTime - leftTime
  })
}

export async function 更新当前用户(payload: ProfileUpdatePayload): Promise<AuthUser> {
  const { data } = await api.patch<AuthUser>('/users/me', payload)
  return data
}

export async function 修改当前用户密码(currentPassword: string, newPassword: string): Promise<void> {
  await api.patch('/users/me/password', {
    current_password: currentPassword,
    new_password: newPassword,
  })
}
