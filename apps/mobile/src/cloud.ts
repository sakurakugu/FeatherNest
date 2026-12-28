import type { components } from '../../../packages/api/src/generated/todos'
import type {
  DeviceLoginPayload,
  DeviceLoginResponse,
  AuthUser,
} from '../../../packages/domain/src/auth/types'
export type Todo = components['schemas']['TodoRead']
export type TodoCreate = components['schemas']['TodoCreate']
export type TodoUpdate = components['schemas']['TodoUpdate']
export type RecurrenceType = components['schemas']['RecurrenceType']
export type TodoStatus = components['schemas']['TodoStatus']
export type Session = {
  base: string
  token: string
  expires: string
  user: Pick<AuthUser, 'id' | 'username'>
  id: string
}
export type Change =
  | { kind: 'create'; data: TodoCreate }
  | { kind: 'edit'; id: string; data: TodoUpdate }
  | { kind: 'toggle'; item: Todo; occurredOn?: string }
  | { kind: 'delete'; id: string }
  | { kind: 'restore'; id: string }
  | { kind: 'purge'; id: string }
  | { kind: 'pin'; item: Todo }

export function server(input: string, dev: boolean) {
  const url = new URL(input.trim())
  if (url.username || url.password || url.search || url.hash) throw Error('请填写纯接口地址')
  if (
    url.protocol !== 'https:' &&
    !(
      dev &&
      url.protocol === 'http:' &&
      ['localhost', '127.0.0.1', '10.0.2.2'].includes(url.hostname)
    )
  )
    throw Error('请使用 HTTPS 地址')
  const base = url.href.replace(/\/+$/, '')
  return base.endsWith('/api/v1') ? base : base + '/api/v1'
}
export class Unauthorized extends Error {}
// Expo 的 fetch 不支持 React Native 的 { uri, name, type } 文件分段，会报
// Unsupported FormDataPart implementation。文件上传改用原生 XHR，它支持这种 FormData。
function uploadRequest<T>(
  url: string,
  method: string,
  token: string | undefined,
  data: FormData,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open(method, url)
    xhr.timeout = 60000
    xhr.setRequestHeader('Accept', 'application/json')
    if (token) xhr.setRequestHeader('Authorization', 'Bearer ' + token)
    // 不能手动设置 Content-Type，让 XHR 自己带 multipart 的 boundary。
    xhr.onload = () => {
      let detail: any = null
      try {
        detail = xhr.responseText ? JSON.parse(xhr.responseText) : null
      } catch {}
      if (xhr.status === 401 && token) {
        reject(new Unauthorized('登录已过期'))
        return
      }
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(
          Error(
            typeof detail?.detail === 'string' ? detail.detail : '请求失败（' + xhr.status + '）',
          ),
        )
        return
      }
      resolve((xhr.responseText ? detail : undefined) as T)
    }
    xhr.onerror = () => reject(Error('网络异常，请刷新确认云端状态'))
    xhr.ontimeout = () => reject(Error('上传超时，请刷新确认云端状态'))
    xhr.send(data)
  })
}
export async function request<T>(
  base: string,
  path: string,
  method = 'GET',
  token?: string,
  data?: unknown,
): Promise<T> {
  if (data instanceof FormData) return uploadRequest<T>(base + path, method, token, data)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15000)
  try {
    const response = await fetch(base + path, {
      method,
      credentials: 'omit',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(data ? { 'Content-Type': 'application/json' } : {}),
      },
      body: data ? JSON.stringify(data) : undefined,
    })
    if (response.status === 401 && token) throw new Unauthorized('登录已过期')
    if (!response.ok) {
      const detail = await response.json().catch(() => null)
      throw Error(
        typeof detail?.detail === 'string' ? detail.detail : '请求失败（' + response.status + '）',
      )
    }
    return response.status === 204 ? (undefined as T) : await response.json()
  } catch (error) {
    console.warn(
      '[栖羽] 云端请求失败',
      method,
      path.split('/')[1],
      error instanceof Unauthorized ? '会话失效' : '请检查连接或请求参数',
    )
    if (error instanceof TypeError || controller.signal.aborted)
      throw Error('网络异常，请刷新确认云端状态')
    throw error
  } finally {
    clearTimeout(timer)
  }
}
export async function login(
  base: string,
  device: string,
  platform: string,
  credentials?: Pick<
    DeviceLoginPayload,
    'username' | 'password' | 'captcha_token' | 'captcha_randstr'
  >,
): Promise<Session> {
  const payload = {
    device_name: '栖羽 · ' + platform,
    client_device_id: device,
    device_type: 'phone',
    scope: 'full_client',
    platform,
    ...credentials,
  } satisfies Omit<DeviceLoginPayload, 'username' | 'password'>
  const { user, token, expires_at, session } = await request<DeviceLoginResponse>(
    base,
    credentials ? '/auth/device/login' : '/auth/device/dev-login',
    'POST',
    undefined,
    payload,
  )
  if (!user?.id || !token || !session?.id || !(Date.parse(expires_at) > Date.now()))
    throw Error('设备会话无效')
  return {
    base,
    user: { id: user.id, username: user.username },
    token,
    expires: expires_at,
    id: session.id,
  }
}
export const logout = (s: Session) => request<void>(s.base, '/auth/device/logout', 'POST', s.token)
export async function list(s: Session) {
  const items = await request<Todo[]>(s.base, '/todos?is_deleted=false', 'GET', s.token)
  if (!valid(items)) throw Error('云端待办格式异常')
  return items
}
export async function listDeleted(s: Session) {
  const items = await request<Todo[]>(s.base, '/todos?is_deleted=true', 'GET', s.token)
  if (!valid(items)) throw Error('云端待办格式异常')
  return items
}
function valid(items: unknown): items is Todo[] {
  return (
    Array.isArray(items) &&
    items.every(
      (t) =>
        typeof t?.id === 'string' &&
        typeof t.title === 'string' &&
        ['done', 'todo'].includes(t.status),
    )
  )
}
export function readCache(raw: string | null): Todo[] | null {
  try {
    const value = JSON.parse(raw ?? 'null')
    return valid(value) ? value : null
  } catch {
    return null
  }
}
export function cacheKey(s: Session) {
  return ['todos', s.base, s.user.id, s.id].join(':')
}
export function deletedCacheKey(s: Session) {
  return cacheKey(s) + ':deleted'
}
export async function change(s: Session, c: Change) {
  const send = (path: string, method: string, data?: unknown) =>
    request<Todo | undefined>(s.base, '/todos' + path, method, s.token, data)
  const id = (value: string) => encodeURIComponent(value)
  switch (c.kind) {
    case 'create':
      return send('', 'POST', c.data)
    case 'edit':
      return send('/' + id(c.id), 'PATCH', c.data)
    case 'toggle': {
      const query = c.occurredOn ? '?occurred_on=' + encodeURIComponent(c.occurredOn) : ''
      return send(
        '/' + id(c.item.id) + (c.item.status === 'done' ? '/uncomplete' : '/complete') + query,
        'POST',
      )
    }
    case 'delete':
      return send('/' + id(c.id) + '?permanent=false', 'DELETE')
    case 'restore':
      return send('/' + id(c.id) + '/restore', 'POST')
    case 'purge':
      return send('/' + id(c.id) + '?permanent=true', 'DELETE')
    case 'pin':
      return send('/' + id(c.item.id) + '/toggle-pin', 'POST')
  }
}
export function reconcile(items: Todo[], c: Change, result: Todo | undefined) {
  if (c.kind === 'delete' || c.kind === 'purge') return items.filter((t) => t.id !== c.id)
  if (!result || !valid([result])) throw Error('请刷新确认云端结果')
  return items.some((t) => t.id === result.id)
    ? items.map((t) => (t.id === result.id ? result : t))
    : [result, ...items]
}
