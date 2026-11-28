import api from '@feathernest/api'

export interface SiteOwnerProfile {
  id: string
  username: string
  avatar_url: string | null
  about: string | null
  created_at: string
}

let loadingTask: Promise<SiteOwnerProfile | null> | null = null

/** 读取站点主人的公开资料；同一时刻的重复请求共用一次加载。 */
export async function 获取站点主人资料(): Promise<SiteOwnerProfile | null> {
  if (loadingTask) {
    return loadingTask
  }

  loadingTask = api
    .get<SiteOwnerProfile>('/users/owner')
    .then(({ data }) => data)
    .catch((error) => {
      console.warn('[站点资料] 读取站点主人资料失败', error)
      return null
    })
    .finally(() => {
      loadingTask = null
    })
  return loadingTask
}
