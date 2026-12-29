import { server } from './cloud'

// 构建版与 Debug 版已使用不同包名，接口地址按构建类型固定。
export const apiBase = server(
  __DEV__ ? 'http://127.0.0.1:8000/api/v1' : 'https://api.sakurakugu.com/api/v1',
  __DEV__,
)
// 公开站点根地址：Debug 版访问本机开发服务，Release 版访问线上站点。
export const siteBase = __DEV__ ? 'http://127.0.0.1:5173' : 'https://www.sakurakugu.com'
// 站点统一维护的默认头像，远程加载，不打进安装包。
export const defaultAvatarUrl = encodeURI(`${siteBase}/头像.avif`)
export const sessionKey = 'feathernest.session'
