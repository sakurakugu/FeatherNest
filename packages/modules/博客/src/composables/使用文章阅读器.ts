import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import axios from 'axios'
import { ElMessage } from 'element-plus'
import { 追踪页面访问 } from '@feathernest/domain/system'
import {
  解析文章封面地址,
  获取所有文章元数据,
  获取相关文章,
  获取WikiLink文章索引,
  记录文章浏览,
  点赞文章,
  取消点赞文章,
  使用文章存储,
  type ArticleMetaRecord,
  type ArticleNavigationRecord,
} from '@feathernest/module-articles'
import type { RenderedArticleMarkdown } from '@feathernest/module-articles/markdown'
import { 使用站点内容存储 } from '../site-content'
import { 计算阅读时间 } from '../utils/阅读时间'
import { 获取系列文章列表 } from '../utils/系列'

export interface TocItem {
  id: string
  text: string
  level: number
}

interface UseArticleReaderOptions {
  slug: () => string
  onTocUpdate: (items: TocItem[]) => void
}

export function 使用文章阅读器(options: UseArticleReaderOptions) {
  const route = useRoute()
  const router = useRouter()
  const articleStore = 使用文章存储()
  const siteContent = 使用站点内容存储()

  const toc = ref<TocItem[]>([])
  const articleAccessDenied = ref(false)
  const articleViewMode = ref<'markdown' | 'mindmap'>('markdown')
  const prevArticle = ref<ArticleNavigationRecord | null>(null)
  const nextArticle = ref<ArticleNavigationRecord | null>(null)
  const relatedArticles = ref<ArticleMetaRecord[]>([])
  const randomArticles = ref<ArticleMetaRecord[]>([])
  const wikiLinkArticles = ref<ArticleMetaRecord[]>([])
  const seriesNav = ref<{ seriesName: string; posts: ArticleMetaRecord[] } | null>(null)
  const articleLiking = ref(false)

  const articleViewModeOptions = [
    { label: '正文', value: 'markdown' },
    { label: '思维导图', value: 'mindmap' },
  ] as const
  const siteTitle = computed(() => siteContent.站点标题)

  const readingTimeInfo = computed(() => {
    if (!articleStore.current?.content) return null
    return 计算阅读时间(articleStore.current.content, articleStore.current.word_count)
  })

  const articleUrl = computed(() => {
    if (typeof window === 'undefined') return ''
    return window.location.href
  })

  const articleCoverImage = computed(() => {
    const 文章 = articleStore.current
    if (!文章?.cover_url) return null
    return 解析文章封面地址(文章.cover_url, 文章.slug) || null
  })

  const articleCommentsPath = computed(() => {
    const slug = options.slug().trim()
    return slug ? `/blog/${slug}` : '/blog'
  })

  function 处理文章导航(slug: string) {
    void router.push(`/blog/${slug}`)
  }

  function 处理相关点击(slug: string) {
    void router.push(`/blog/${slug}`)
  }

  function 前往赞助() {
    void router.push('/sponsor')
  }

  async function 处理点赞文章() {
    if (!articleStore.current || articleLiking.value) return
    articleLiking.value = true
    try {
      const result = articleStore.current.liked
        ? await 取消点赞文章(articleStore.current.slug)
        : await 点赞文章(articleStore.current.slug)
      articleStore.current = {
        ...articleStore.current,
        like_count: result.like_count,
        liked: result.liked,
      }
      if (result.changed) {
        ElMessage.success(result.liked ? '点赞成功' : '已取消点赞')
      } else {
        ElMessage.info(result.liked ? '已经点过赞了' : '当前还没有点赞')
      }
    } catch {
      ElMessage.error('点赞失败')
    } finally {
      articleLiking.value = false
    }
  }

  function 同步文章目录(result: RenderedArticleMarkdown) {
    toc.value = result.headings
      .filter((item) => item.level >= 1 && item.level <= 3)
      .map((item) => ({ id: item.id, text: item.text, level: item.level }))
    options.onTocUpdate(toc.value)
  }

  function 获取路由锚点(): string {
    const hash = route.hash
    if (!hash || hash === '#') {
      return ''
    }
    try {
      return decodeURIComponent(hash.slice(1))
    } catch {
      return hash.slice(1)
    }
  }

  async function 滚动到路由锚点() {
    const 锚点 = 获取路由锚点()
    if (!锚点) {
      return
    }
    await nextTick()
    // 等 Wiki Link 索引加载后的二次渲染和布局稳定，再滚动到目标标题。
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    })
    document.getElementById(锚点)?.scrollIntoView({ block: 'start' })
  }

  async function 加载文章页面(slug: string) {
    toc.value = []
    articleAccessDenied.value = false
    prevArticle.value = null
    nextArticle.value = null
    relatedArticles.value = []
    randomArticles.value = []
    wikiLinkArticles.value = []
    seriesNav.value = null

    const relatedTask = 获取相关文章(slug).then((data) => {
      prevArticle.value = data.prev
      nextArticle.value = data.next
      relatedArticles.value = data.related
      randomArticles.value = data.random
    }).catch(() => {
      prevArticle.value = null
      nextArticle.value = null
      relatedArticles.value = []
      randomArticles.value = []
    })
    const wikiLinkTask = 获取WikiLink文章索引(true)
      .then((articles) => {
        wikiLinkArticles.value = articles
      })
      .catch((error) => {
        console.warn('[文章] 加载 Wiki Link 文章索引失败，链接将按目标文本显示', error)
      })

    try {
      await articleStore.fetchBySlug(slug)
    } catch (error) {
      if (axios.isAxiosError(error) && articleStore.currentErrorStatus === 401) {
        articleAccessDenied.value = true
      }
      return
    }

    await relatedTask
    await wikiLinkTask
    const currentSeries = articleStore.current?.series?.trim()
    if (articleStore.current && currentSeries) {
      try {
        const allArticles = await 获取所有文章元数据()
        const posts = 获取系列文章列表(allArticles, currentSeries)
        if (posts && posts.length > 0) {
          seriesNav.value = { seriesName: currentSeries, posts }
        }
      } catch (error) {
        console.warn('[文章] 加载系列文章失败', error)
      }
    }
    if (articleStore.current) {
      try {
        await 追踪页面访问({
          path: `/blog/${slug}`,
          article_id: articleStore.current.id,
        })
      } catch {
        // 页面访问统计失败时不阻塞正文渲染。
      }
      if (typeof navigator === 'undefined' || !navigator.webdriver) {
        try {
          const viewResult = await 记录文章浏览(slug)
          if (articleStore.current?.slug === slug && typeof viewResult?.view_count === 'number') {
            articleStore.current.view_count = viewResult.view_count
          }
        } catch {
          // 浏览量记录失败时不阻塞正文渲染。
        }
      }
    }
    await 滚动到路由锚点()
  }

  function 显示登录弹窗() {
    void router.replace({ query: { ...route.query, login: '1' } })
  }

  watch(() => articleStore.current?.content, (newContent) => {
    if (!newContent) {
      toc.value = []
      options.onTocUpdate([])
    }
  })

  watch(() => options.slug(), (slug) => {
    if (slug) {
      void 加载文章页面(slug)
    }
  }, { immediate: true })

  return {
    articleStore,
    articleAccessDenied,
    articleViewMode,
    prevArticle,
    nextArticle,
    relatedArticles,
    randomArticles,
    wikiLinkArticles,
    seriesNav,
    articleLiking,
    readingTimeInfo,
    articleViewModeOptions,
    siteTitle,
    articleUrl,
    articleCoverImage,
    articleCommentsPath,
    syncArticleToc: 同步文章目录,
    handleArticleNav: 处理文章导航,
    handleRelatedClick: 处理相关点击,
    handleLikeArticle: 处理点赞文章,
    goSponsor: 前往赞助,
    showLoginModal: 显示登录弹窗,
  }
}
