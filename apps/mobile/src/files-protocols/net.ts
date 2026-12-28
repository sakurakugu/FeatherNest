import { Unauthorized } from '../cloud.ts'

type SessionLike = { base: string; token: string }
type ResponseKind = 'json' | 'text' | 'bytes'

function detailText(text: string, status: number): string {
  try {
    const parsed: unknown = JSON.parse(text)
    const detail =
      parsed && typeof parsed === 'object' && 'detail' in parsed
        ? (parsed as { detail?: unknown }).detail
        : undefined
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail)) {
      const rows = detail
        .map((item) =>
          item && typeof item === 'object' && typeof (item as { msg?: unknown }).msg === 'string'
            ? (item as { msg: string }).msg
            : '',
        )
        .filter(Boolean)
      if (rows.length) return rows.join('；')
    }
  } catch {
    // 非 JSON 的错误响应按状态码兜底
  }
  return '请求失败（' + status + '）'
}

/**
 * 仅用于共享接口层无法处理的响应：Git 令牌、Bundle 的纯文本/二进制响应，
 * 以及云端允许 180 秒的 Git 长耗时接口。仍携带当前设备会话并沿用 Unauthorized 处理。
 */
export async function requestRaw<T>(
  session: SessionLike,
  path: string,
  kind: ResponseKind,
  options: { method?: string; body?: unknown; timeoutMs?: number } = {},
): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 15000)
  const method = options.method ?? 'GET'
  try {
    const response = await fetch(session.base + path, {
      method,
      credentials: 'omit',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        Authorization: 'Bearer ' + session.token,
        ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    })
    if (response.status === 401 && session.token) throw new Unauthorized('登录已过期')
    if (!response.ok) {
      const text = await response.text().catch(() => '')
      throw Error(detailText(text, response.status))
    }
    if (response.status === 204) return undefined as T
    if (kind === 'text') return (await response.text()) as T
    if (kind === 'bytes') return (await response.arrayBuffer()) as T
    const text = await response.text()
    if (!text) return undefined as T
    return JSON.parse(text) as T
  } catch (error) {
    if (error instanceof Unauthorized) throw error
    if (controller.signal.aborted)
      throw Error('请求超时，请刷新确认云端状态')
    if (error instanceof Error && error.name === 'AbortError')
      throw Error('请求超时，请刷新确认云端状态')
    if (error instanceof SyntaxError) throw Error('云端响应格式异常')
    if (error instanceof TypeError) throw Error('网络异常，请刷新确认云端状态')
    throw error
  } finally {
    clearTimeout(timer)
  }
}
