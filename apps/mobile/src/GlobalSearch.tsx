// 全站搜索：并行聚合后台管理与公开内容，按来源分组展示结果，并提供详情摘要。
import React, { useEffect, useState } from 'react'
import { BackHandler, Text, View, type StyleProp, type TextStyle } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button, Field, styles as s } from './ui'
import { SearchFilterRow, SearchInput } from './searchFilter'
import { Card, Choices, Label, Page, Sheet, useData, useService } from './parts'
import { ArticleDetail } from './blog/article'
import { MomentDetail } from './blog/moment'
import { openExternalUrl } from './content-admin/common'
import {
  MAX_KEYWORD_LENGTH,
  highlightSegments,
  normalizeKeyword,
  siteLink,
} from './global-search/shared'
import { SEARCH_SOURCE_COUNT, runGlobalSearch } from './global-search/providers'
import type {
  GlobalSearchProps,
  GlobalSearchResponse,
  SearchGroup,
  SearchResultItem,
  SearchScope,
} from './global-search/types'
import type { PublicSettings } from '../../../packages/domain/src/system/types'

export type { GlobalSearchProps }

const SCOPE_OPTIONS: string[][] = [
  ['all', '全部'],
  ['admin', '后台管理'],
  ['public', '公开内容'],
]

/** 把文章 / 动态标题中的关键词用主题色标出。 */
function Highlighted({
  text,
  keyword,
  style,
}: {
  text: string
  keyword: string
  style?: StyleProp<TextStyle>
}) {
  const { colors: c } = useTheme()
  return (
    <Text style={style}>
      {highlightSegments(text, keyword).map((part, index) =>
        part.match ? (
          <Text key={index} style={{ color: c.primary, fontWeight: '700' }}>
            {part.text}
          </Text>
        ) : (
          part.text
        ),
      )}
    </Text>
  )
}

function Badge({ text }: { text: string }) {
  const { colors: c } = useTheme()
  return (
    <Text
      style={{
        color: c.primary,
        borderColor: c.primary,
        borderWidth: 1,
        borderRadius: 999,
        paddingHorizontal: 8,
        paddingVertical: 1,
        fontSize: 12,
        fontWeight: '700',
        overflow: 'hidden',
      }}
    >
      {text}
    </Text>
  )
}

/** 单条搜索结果：点按交给外层决定复用详情页、打开外链还是展示摘要。 */
function ResultCard({
  item,
  keyword,
  onOpen,
}: {
  item: SearchResultItem
  keyword: string
  onOpen: () => void
}) {
  const { colors: c } = useTheme()
  return (
    <Card open={onOpen}>
      <View style={[s.row, { flexWrap: 'wrap', gap: 8 }]}>
        {!!item.badge && <Badge text={item.badge} />}
        <Label>{item.href ? '外部链接' : item.target ? '可查看详情' : '查看摘要'}</Label>
      </View>
      <Highlighted
        text={item.title}
        keyword={keyword}
        style={{ color: c.text, fontSize: 16, fontWeight: '700', lineHeight: 23 }}
      />
      {!!item.excerpt && (
        <Highlighted
          text={item.excerpt}
          keyword={keyword}
          style={{ color: c.text, fontSize: 14, lineHeight: 21, opacity: 0.78 }}
        />
      )}
    </Card>
  )
}

/**
 * 手机端全站搜索。
 *
 * 后台管理来源与云端「全站搜索」页面一致（13 个提供者），
 * 同时覆盖公开博客搜索的 11 个提供者（分类、标签、系列、项目、书签、已阅、关于我等）。
 */
export function GlobalSearch({
  initialKeyword = '',
  initialScope = 'all',
  embedded = false,
  scope: scopeProp,
  onScopeChange,
  onArticle,
  onMoment,
}: GlobalSearchProps = {}) {
  const { colors: c } = useTheme()
  const { session } = useService()
  const [input, setInput] = useState(() => normalizeKeyword(initialKeyword))
  const [keyword, setKeyword] = useState(() => normalizeKeyword(initialKeyword))
  const [innerScope, setInnerScope] = useState<SearchScope | 'all'>(initialScope)
  const scope = scopeProp ?? innerScope
  const setScope = onScopeChange ?? setInnerScope
  const [detail, setDetail] = useState<SearchResultItem | null>(null)
  const [detailGroup, setDetailGroup] = useState<SearchGroup | null>(null)
  const [articleSlug, setArticleSlug] = useState('')
  const [momentId, setMomentId] = useState('')

  // 外部带入的新关键词或默认范围变化时同步。
  useEffect(() => {
    const next = normalizeKeyword(initialKeyword)
    setInput(next)
    setKeyword(next)
    setDetail(null)
    setDetailGroup(null)
    setArticleSlug('')
    setMomentId('')
  }, [initialKeyword])
  useEffect(() => {
    setInnerScope(initialScope)
  }, [initialScope])

  const source = useData<GlobalSearchResponse>((api) => {
    if (!keyword) return Promise.resolve({ groups: [], total: 0, failures: [] })
    return runGlobalSearch(api, keyword)
  }, keyword)
  const { data, loading, error, reload } = source

  // 复用公开文章 / 动态详情时读取站点评论开关，失败时隐藏评论区。
  const settingsSource = useData(
    (api) => api<PublicSettings>('/system/public-settings'),
    'global-search:public-settings',
  )
  const settings = settingsSource.data
  const commentVisibility = settings
    ? settings.comments_hidden
      ? ('hidden' as const)
      : settings.comments_enabled === false
        ? ('closed' as const)
        : ('enabled' as const)
    : null

  // 复用详情页时，用系统返回键回到搜索结果而不是退出整个页面。
  useEffect(() => {
    if (!articleSlug && !momentId) return
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setArticleSlug('')
      setMomentId('')
      return true
    })
    return () => subscription.remove()
  }, [articleSlug, momentId])

  function submitSearch() {
    const next = normalizeKeyword(input)
    setInput(next)
    if (next === keyword) {
      if (next) reload()
      return
    }
    setKeyword(next)
  }

  function clearSearch() {
    setInput('')
    setKeyword('')
    setDetail(null)
    setDetailGroup(null)
  }

  function openResult(group: SearchGroup, item: SearchResultItem) {
    if (item.href) {
      openExternalUrl(item.href)
      return
    }
    if (item.target?.type === 'article') {
      setDetail(null)
      setDetailGroup(null)
      if (onArticle) onArticle(item.target.slug)
      else setArticleSlug(item.target.slug)
      return
    }
    if (item.target?.type === 'moment') {
      setDetail(null)
      setDetailGroup(null)
      if (onMoment) onMoment(item.target.id)
      else setMomentId(item.target.id)
      return
    }
    setDetail(item)
    setDetailGroup(group)
  }

  function closeDetail() {
    setDetail(null)
    setDetailGroup(null)
  }

  function openWeb(group: SearchGroup) {
    if (!group.webPath) return
    openExternalUrl(
      siteLink(session.base, group.webPath + '?search=' + encodeURIComponent(keyword)),
    )
  }

  if (articleSlug) {
    return (
      <ArticleDetail
        slug={articleSlug}
        onBack={() => setArticleSlug('')}
        onArticle={(slug) => setArticleSlug(slug)}
        onTag={(name) => {
          const next = normalizeKeyword(name)
          setArticleSlug('')
          setMomentId('')
          setInput(next)
          setKeyword(next)
        }}
        commentVisibility={commentVisibility}
      />
    )
  }

  if (momentId) {
    return (
      <MomentDetail
        id={momentId}
        onBack={() => setMomentId('')}
        commentVisibility={commentVisibility}
      />
    )
  }

  const groups = data?.groups ?? []
  const adminTotal = groups
    .filter((group) => group.scope === 'admin')
    .reduce((sum, group) => sum + group.total, 0)
  const publicTotal = groups
    .filter((group) => group.scope === 'public')
    .reduce((sum, group) => sum + group.total, 0)
  const visibleGroups = scope === 'all' ? groups : groups.filter((group) => group.scope === scope)
  const scopeChoices = SCOPE_OPTIONS.map(([value, label]) => [
    value,
    value === 'all'
      ? label + (data ? ' ' + data.total : '')
      : value === 'admin'
        ? label + (data ? ' ' + adminTotal : '')
        : label + (data ? ' ' + publicTotal : ''),
  ])

  const content = (
    <>
      {!embedded ? (
        <SearchFilterRow
          filter={{
            count: scope !== 'all' ? 1 : 0,
            children: (
              <>
                <Label bold>结果范围</Label>
                <Choices
                  items={scopeChoices}
                  value={scope}
                  onChange={(value) => setScope(value as SearchScope | 'all')}
                />
              </>
            ),
          }}
        >
          <SearchInput
            placeholder="输入关键词，回车确认（最多 100 字）"
            value={input}
            maxLength={MAX_KEYWORD_LENGTH}
            onChangeText={setInput}
            onSubmit={submitSearch}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="全站搜索关键词"
            loading={loading && !!keyword}
          />
        </SearchFilterRow>
      ) : null}
      {!embedded && !!keyword && <Button plain label="清空" onPress={clearSearch} />}
      <Label>
        同时搜索后台管理与公开内容，共 {SEARCH_SOURCE_COUNT} 个来源；单个来源失败不影响其他结果。
      </Label>

      {!keyword && (
        <Card>
          <Label bold>输入关键词开始搜索</Label>
          <Label>
            后台管理：博客管理、文章管理、待办事项、文件管理、作品推荐、动态管理、资料库、账单管理、评论管理、公告管理、友链管理、定时任务、访问记录。
          </Label>
          <Label>
            公开内容：文章、动态、已阅、分类、标签、系列、友链、公告、项目、书签、关于我。
          </Label>
        </Card>
      )}

      {!!keyword && loading && (
        <Card>
          <Label>正在搜索全部来源…</Label>
        </Card>
      )}

      {!!keyword && !loading && !!error && (
        <Card>
          <Label bold>搜索失败</Label>
          <Label>请检查连接后重新搜索，或下拉刷新页面。</Label>
          <Button label="重新搜索" onPress={reload} />
        </Card>
      )}

      {!!keyword && !loading && !error && data && (
        <>
          <Card>
            <Label bold>
              “{keyword}”共找到 {data.total} 条结果
            </Label>
            <Label>
              后台管理 {adminTotal} 条 · 公开内容 {publicTotal} 条
            </Label>
            <Label>下拉页面或点按“重新搜索”可刷新结果。</Label>
            <Button plain label="重新搜索" disabled={loading} onPress={reload} />
          </Card>

          {data.failures.length > 0 && (
            <Card>
              <Label bold>部分来源搜索失败</Label>
              <Label>
                {data.failures.map((item) => item.label).join('、')}
                {data.groups.length === 0
                  ? ' 暂时不可用，请稍后重试。'
                  : ' 暂时不可用，以下结果可能不完整。'}
              </Label>
              <Button plain label="重试" disabled={loading} onPress={reload} />
            </Card>
          )}

          {data.total === 0 && data.failures.length === 0 && (
            <Card>
              <Label bold>没有找到相关内容</Label>
              <Label>换个关键词，或者缩短关键词后再试。</Label>
            </Card>
          )}

          {groups.length > 0 && visibleGroups.length === 0 && (
            <Card>
              <Label>当前范围内没有匹配结果，切换到“全部”可查看其他来源。</Label>
            </Card>
          )}

          {visibleGroups.map((group) => (
            <View key={group.id} style={{ gap: 8 }}>
              <View style={[s.row, { justifyContent: 'space-between', alignItems: 'baseline' }]}>
                <Label bold>{group.label}</Label>
                <Label>{group.total} 条</Label>
              </View>
              {group.items.map((item) => (
                <ResultCard
                  key={group.id + ':' + item.id}
                  item={item}
                  keyword={keyword}
                  onOpen={() => openResult(group, item)}
                />
              ))}
              {group.total > group.items.length && (
                <Label>
                  仅显示前 {group.items.length} 条
                  {group.webPath ? '，可在浏览器打开后台页面继续筛选。' : '。'}
                </Label>
              )}
              {!!group.webPath && group.total > group.items.length && (
                <Button
                  plain
                  label={'在浏览器打开「' + group.label + '」继续筛选'}
                  onPress={() => openWeb(group)}
                />
              )}
            </View>
          ))}
        </>
      )}

      {detail && (
        <Sheet title="结果详情" busy={false} close={closeDetail}>
          <Card>
            <View style={[s.row, { flexWrap: 'wrap', gap: 8 }]}>
              {!!detail.badge && <Badge text={detail.badge} />}
              {detailGroup && <Label>{detailGroup.label}</Label>}
            </View>
            <Highlighted
              text={detail.title}
              keyword={keyword}
              style={{ color: c.text, fontSize: 20, fontWeight: '700', lineHeight: 28 }}
            />
            {!!detail.excerpt && (
              <Text style={{ color: c.text, fontSize: 15, lineHeight: 23 }}>
                <Highlighted text={detail.excerpt} keyword={keyword} />
              </Text>
            )}
          </Card>
          {!!detail.details?.length && (
            <Card>
              <Label bold>详情</Label>
              {detail.details.map((row, index) => (
                <View key={row.label + '-' + index} style={[s.row, { alignItems: 'flex-start' }]}>
                  <Text style={{ color: c.text, opacity: 0.65, fontSize: 14, minWidth: 72 }}>
                    {row.label}
                  </Text>
                  <Text selectable style={{ color: c.text, fontSize: 14, flex: 1, lineHeight: 21 }}>
                    {row.value}
                  </Text>
                </View>
              ))}
            </Card>
          )}
          {detail.links?.map((link) => (
            <Button
              key={link.label + ':' + link.url}
              plain
              label={link.label}
              onPress={() => openExternalUrl(link.url)}
            />
          ))}
          <Label>关键词：{keyword}</Label>
          <Label>这里展示的是云端结果的详情摘要，不会跳转到不存在的结果页面。</Label>
          <Button label="关闭" onPress={closeDetail} />
        </Sheet>
      )}
    </>
  )
  if (embedded) return <View style={{ gap: 14 }}>{content}</View>
  return <Page source={source}>{content}</Page>
}
