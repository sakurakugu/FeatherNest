import api from '@feathernest/api'
import type { 赞赏公开数据, 赞赏设置, 赞赏记录, 赞赏记录创建, 赞赏记录更新 } from './types'

export async function 获取赞赏公开数据(): Promise<赞赏公开数据> {
  const { data } = await api.get<赞赏公开数据>('/sponsor')
  return data
}

export async function 更新赞赏设置(payload: 赞赏设置): Promise<赞赏设置> {
  const { data } = await api.put<赞赏设置>('/sponsor/settings', {
    title: payload.title,
    description: payload.description,
    usage: payload.usage,
    show_sponsors_list: payload.show_sponsors_list,
    show_button_in_post: payload.show_button_in_post,
    methods: payload.methods,
  })
  return data
}

export async function 创建打赏记录(payload: 赞赏记录创建): Promise<赞赏记录> {
  const { data } = await api.post<赞赏记录>('/sponsor/records', payload)
  return data
}

export async function 更新打赏记录(id: string, payload: 赞赏记录更新): Promise<赞赏记录> {
  const { data } = await api.patch<赞赏记录>(`/sponsor/records/${id}`, payload)
  return data
}

export async function 删除打赏记录(id: string): Promise<void> {
  await api.delete(`/sponsor/records/${id}`)
}
