import type { AccessCredentialInfo, LoginSessionInfo } from './types'

export type 访问分类 = 'all' | 'login' | 'credential'

const 凭证名称 = { git: 'Git', s3: 'S3', webdav: 'WebDAV', mcp: 'MCP' }
const 设备名称 = { browser: '浏览器', phone: '手机端', desktop: '桌面端', other: '其他设备' }

export function 整理登录会话(item: LoginSessionInfo) {
  const platform = [item.platform, item.kind === 'device' && item.client_version].filter(Boolean)
  return {
    key: `${item.kind}:${item.id}`,
    source: item,
    category: 'login' as const,
    name: item.device_name,
    type: 设备名称[item.device_type],
    scope: item.kind === 'browser' ? '浏览器 Cookie' : '完整客户端权限',
    client: platform.join(' · ') || item.last_user_agent,
    current: item.is_current,
    revoked: item.kind === 'device' && Boolean(item.revoked_at),
  }
}

export function 整理访问凭证(item: AccessCredentialInfo) {
  return {
    key: `${item.protocol}:${item.id}`,
    source: item,
    category: 'credential' as const,
    name: item.name,
    type: [凭证名称[item.protocol], item.resource_name].filter(Boolean).join(' · '),
    scope: `${item.read_only ? '只读' : '读写'} · ${item.target}`,
    client: item.last_user_agent,
    current: false,
    revoked: Boolean(item.revoked_at),
  }
}

export type 账号访问项 = ReturnType<typeof 整理登录会话> | ReturnType<typeof 整理访问凭证>

export function 访问状态(row: 账号访问项, now = Date.now()) {
  if (row.revoked) return '已吊销'
  if (row.source.expires_at && Date.parse(row.source.expires_at) <= now) return '已过期'
  return '有效'
}

export function 分类访问列表(
  rows: 账号访问项[],
  category: 访问分类,
  history: boolean,
  now = Date.now(),
) {
  const active = rows.filter((row) => 访问状态(row, now) === '有效')
  const visible = history ? rows : active
  const selected = (row: 账号访问项) => category === 'all' || row.category === category
  const counts = (kind: 账号访问项['category']) =>
    visible.filter((row) => row.category === kind).length
  const tabs = [
    { value: 'all', label: '全部', count: visible.length },
    { value: 'login', label: '登录会话', count: counts('login') },
    { value: 'credential', label: '访问凭证', count: counts('credential') },
  ] as const
  return {
    tabs,
    activeLogins: active.filter((row) => row.category === 'login'),
    activeCredentials: active.filter((row) => row.category === 'credential'),
    historicalCount: rows.filter(selected).length - active.filter(selected).length,
    rows: visible.filter(selected),
  }
}
