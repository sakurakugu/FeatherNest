import api from '@feathernest/api'
import type {
  音乐歌单预览请求,
  音乐歌单预览响应,
  音乐设置信息,
  音乐设置更新,
} from './types'

/** 读取后台保存的音乐播放器配置。 */
export async function 获取音乐设置(): Promise<音乐设置信息> {
  const { data } = await api.get<音乐设置信息>('/music/settings')
  return data
}

/** 保存后台音乐播放器配置。 */
export async function 更新音乐设置(payload: 音乐设置更新): Promise<音乐设置信息> {
  const { data } = await api.patch<音乐设置信息>('/music/settings', payload)
  return data
}

/** 使用当前表单参数测试在线歌单，不保存配置。 */
export async function 预览音乐歌单(payload: 音乐歌单预览请求): Promise<音乐歌单预览响应> {
  const { data } = await api.post<音乐歌单预览响应>('/music/preview', payload)
  return data
}
