import type { paths } from '@feathernest/api/generated/system'
import { 解析当前API基地址 } from '@feathernest/api'
import api from '../../shared/api'

const 路径 = '/system/backups'
type 备份接口 = paths['/system/backups']
type 配置接口 = paths['/system/backups/r2']
export type 备份记录 = 备份接口['post']['responses'][202]['content']['application/json']
export type R2摘要 = 配置接口['get']['responses'][200]['content']['application/json']
export type R2配置 = 配置接口['put']['requestBody']['content']['application/json']

export async function 获取备份历史() {
  return (await api.get<备份记录[]>(路径)).data
}

export async function 创建备份(target: 备份记录['target']) {
  return (await api.post<备份记录>(路径, { target })).data
}

export function 下载地址(id: string) {
  return `${解析当前API基地址()}${路径}/${id}/download`
}

export async function 删除记录(id: string) {
  await api.delete(`${路径}/${id}`)
}

export async function 获取R2配置() {
  return (await api.get<R2摘要>(`${路径}/r2`)).data
}

export async function 更新R2配置(body: R2配置 | null) {
  if (body) await api.put(`${路径}/r2`, body)
  else await api.delete(`${路径}/r2`)
}
