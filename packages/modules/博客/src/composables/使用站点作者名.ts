import { computed } from 'vue'
import { 使用设置存储 } from '@feathernest/domain/system'
import { DEFAULT_SITE_AUTHOR } from '@feathernest/domain/system'

/** 站点作者名（昵称）：读取公开设置中的 site_author，未配置或为空时回退默认值。 */
export function 使用站点作者名() {
  const store = 使用设置存储()
  return computed(() => store.settings.site_author?.trim() || DEFAULT_SITE_AUTHOR)
}
