import React, { useEffect, useState } from 'react'
import { Alert, NativeModules, Switch, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Choices, Label, Sheet, useData, useService } from '../parts'
import { Button, Field, styles as s } from '../ui'
import type {
  ArticleDraftPayload,
  ArticleImageRecord,
  ArticleRecord,
  ArticleStatus,
  ArticleUpdatePayload,
  CategoryRecord,
  TagRecord,
} from '../../../../packages/modules/文章/src/types'
import {
  ARTICLE_VISIBILITY_OPTIONS,
  articleDateInput,
  errorMessage,
  formatDateTime,
  parseArticleDateText,
  parseSeriesOrder,
} from './common'
import { Chip } from './widgets'

type EditorForm = {
  title: string
  content: string
  excerpt: string
  cover_url: string
  category_id: string | null
  tag_ids: string[]
  series: string
  series_order: string
  author_name: string
  source_url: string
  article_created_at: string
  visibility: ArticleStatus
  pinned: boolean
}

function emptyForm(): EditorForm {
  return {
    title: '',
    content: '',
    excerpt: '',
    cover_url: '',
    category_id: null,
    tag_ids: [],
    series: '',
    series_order: '',
    author_name: '',
    source_url: '',
    article_created_at: '',
    visibility: 'private',
    pinned: false,
  }
}

function formFromArticle(article: ArticleRecord): EditorForm {
  return {
    title: article.title ?? '',
    content: article.content ?? '',
    excerpt: article.excerpt ?? '',
    cover_url: article.cover_url ?? '',
    category_id: article.category?.id ?? null,
    tag_ids: article.tags.map((tag) => tag.id),
    series: article.series ?? '',
    series_order: article.series_order == null ? '' : String(article.series_order),
    author_name: article.author_name ?? '',
    source_url: article.source_url ?? '',
    article_created_at: articleDateInput(article.article_created_at),
    visibility: article.status,
    pinned: article.pinned ?? false,
  }
}

/** 从 Markdown 首行提取标题（与旧版编辑器自动补全标题的行为一致）。 */
function titleFromMarkdown(content: string): string {
  const first =
    content
      .replace(/^\uFEFF/u, '')
      .split(/\r?\n/u)
      .find((line) => line.trim().length > 0)
      ?.trim() ?? ''
  let title = first
  let previous = ''
  while (title && title !== previous) {
    previous = title
    title = title.replace(/^(?:>\s*)+/u, '').trim()
    title = title.replace(/^#{1,6}(?:\s+|$)/u, '').trim()
  }
  return title.replace(/\s+#{1,}\s*$/u, '').trim()
}

function escapeImageAlt(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]')
    .replace(/\r?\n/g, ' ')
    .trim()
}

function imageAltFromName(name: string): string {
  const trimmed = name.trim()
  const dot = trimmed.lastIndexOf('.')
  return dot > 0 ? trimmed.slice(0, dot) : trimmed
}

/** 文章新建 / 编辑弹层。保存时做 revision 冲突检查，并按旧版逻辑发布或撤下博客。 */
export function ArticleEditor({
  articleId: initialId,
  onClose,
  onSaved,
}: {
  articleId?: string
  onClose: () => void
  onSaved: (article: ArticleRecord) => void
}) {
  const { colors: c } = useTheme()
  const { api, act, busy } = useService()
  const [currentId, setCurrentId] = useState(initialId ?? '')
  const [form, setForm] = useState<EditorForm | null>(null)
  const [revision, setRevision] = useState(0)
  const [loading, setLoading] = useState(!!initialId)
  const [loadError, setLoadError] = useState('')
  const [initialCreatedText, setInitialCreatedText] = useState('')
  const [initialCreatedIso, setInitialCreatedIso] = useState<string | null>(null)
  const [createdAtText, setCreatedAtText] = useState('')
  const [newCategory, setNewCategory] = useState('')
  const [newTag, setNewTag] = useState('')
  const [extraCategories, setExtraCategories] = useState<CategoryRecord[]>([])
  const [extraTags, setExtraTags] = useState<TagRecord[]>([])

  const taxonomy = useData(
    async (api) => {
      const [categories, tags] = await Promise.all([
        api<CategoryRecord[]>('/categories/all'),
        api<TagRecord[]>('/tags/all'),
      ])
      return { categories, tags }
    },
    'article-editor-taxonomy',
  )
  const baseCategories = taxonomy.data?.categories ?? []
  const baseTags = taxonomy.data?.tags ?? []
  const categories = [
    ...baseCategories,
    ...extraCategories.filter((item) => !baseCategories.some((base) => base.id === item.id)),
  ]
  const tags = [...baseTags, ...extraTags.filter((item) => !baseTags.some((base) => base.id === item.id))]

  useEffect(() => {
    let live = true
    if (!initialId) {
      setForm(emptyForm())
      setLoading(false)
      return
    }
    setLoading(true)
    setLoadError('')
    void api<ArticleRecord>('/articles/my/' + initialId)
      .then((article) => {
        if (!live) return
        setCurrentId(article.id)
        setRevision(article.revision)
        setForm(formFromArticle(article))
        setInitialCreatedText(articleDateInput(article.article_created_at))
        setInitialCreatedIso(article.article_created_at ?? null)
        setCreatedAtText(formatDateTime(article.created_at))
      })
      .catch((error) => {
        if (live) setLoadError(errorMessage(error))
      })
      .finally(() => {
        if (live) setLoading(false)
      })
    return () => {
      live = false
    }
  }, [initialId])

  function put<K extends keyof EditorForm>(key: K, value: EditorForm[K]) {
    setForm((current) => (current ? { ...current, [key]: value } : current))
  }

  function toggleTag(id: string) {
    setForm((current) => {
      if (!current) return current
      const has = current.tag_ids.includes(id)
      return {
        ...current,
        tag_ids: has ? current.tag_ids.filter((item) => item !== id) : [...current.tag_ids, id],
      }
    })
  }

  async function createCategory() {
    const name = newCategory.trim()
    if (!name) return
    await act(async () => {
      const created = await api<CategoryRecord>('/categories', 'POST', { name })
      setExtraCategories((list) => [...list, created])
      setForm((current) => (current ? { ...current, category_id: created.id } : current))
      setNewCategory('')
    })
  }

  async function createTag() {
    const name = newTag.trim()
    if (!name) return
    await act(async () => {
      const created = await api<TagRecord>('/tags', 'POST', { name })
      setExtraTags((list) => [...list, created])
      setForm((current) =>
        current && !current.tag_ids.includes(created.id)
          ? { ...current, tag_ids: [...current.tag_ids, created.id] }
          : current,
      )
      setNewTag('')
    })
  }

  /** 校验并读取表单里的系列序号与创建时间。 */
  function resolveExtras(current: EditorForm): { seriesOrder: number | null; createdIso: string | null } {
    const seriesOrder = parseSeriesOrder(current.series_order)
    let createdIso: string | null = initialCreatedIso
    if (current.article_created_at !== initialCreatedText) {
      createdIso = parseArticleDateText(current.article_created_at)
      if (currentId && !createdIso) throw Error('文章创建时间不能为空')
    }
    return { seriesOrder, createdIso }
  }

  function pickImage() {
    const phone = NativeModules.NestPhone
    if (!phone) {
      Alert.alert('当前设备不支持选图', '请使用 Android 原生版选择图片')
      return
    }
    if (!form) return
    let extras: { seriesOrder: number | null; createdIso: string | null }
    try {
      extras = resolveExtras(form)
    } catch (error) {
      Alert.alert('无法上传图片', errorMessage(error))
      return
    }
    void act(async () => {
      const file = await phone.pick('image')
      if (!file) return
      let targetId = currentId
      if (!targetId) {
        const draftPayload: ArticleDraftPayload = {
          title: form.title,
          content: form.content,
          excerpt: form.excerpt,
          cover_url: form.cover_url,
          category_id: form.category_id,
          tag_ids: [...form.tag_ids],
          series: form.series,
          series_order: extras.seriesOrder,
          author_name: form.author_name,
          source_url: form.source_url,
          article_created_at: extras.createdIso,
        }
        const draft = await api<ArticleRecord>('/articles/draft', 'POST', draftPayload)
        targetId = draft.id
        setCurrentId(draft.id)
        setRevision(draft.revision)
        setCreatedAtText(formatDateTime(draft.created_at))
      }
      const body = new FormData()
      body.append('file', file)
      const image = await api<ArticleImageRecord>('/articles/' + targetId + '/images', 'POST', body)
      const alt = escapeImageAlt(imageAltFromName(image.original_name))
      setForm((current) =>
        current
          ? { ...current, content: current.content + '\n\n![' + alt + '](' + image.url + ')\n' }
          : current,
      )
      Alert.alert('图片已上传并插入正文')
    })
  }

  function submit() {
    if (!form) return
    let current = form
    if (!current.title.trim()) {
      const derived = titleFromMarkdown(current.content)
      if (derived) {
        current = { ...current, title: derived }
        setForm(current)
      }
    }
    if (!current.title.trim()) {
      Alert.alert('请填写标题')
      return
    }
    let extras: { seriesOrder: number | null; createdIso: string | null }
    try {
      extras = resolveExtras(current)
    } catch (error) {
      Alert.alert('无法保存', errorMessage(error))
      return
    }
    void act(async () => {
      const fields = {
        title: current.title.trim(),
        content: current.content,
        excerpt: current.excerpt,
        cover_url: current.cover_url,
        category_id: current.category_id,
        tag_ids: [...current.tag_ids],
        series: current.series,
        series_order: extras.seriesOrder,
        author_name: current.author_name,
        source_url: current.source_url,
      }
      let saved: ArticleRecord
      if (currentId) {
        const latest = await api<ArticleRecord>('/articles/my/' + currentId)
        if (latest.revision !== revision)
          throw Error('文章已在其他设备修改，请先复制内容后重新打开')
        const payload: ArticleUpdatePayload = { ...fields, pinned: current.pinned }
        if (extras.createdIso) payload.article_created_at = extras.createdIso
        saved = await api<ArticleRecord>('/articles/' + currentId, 'PATCH', payload)
      } else {
        saved = await api<ArticleRecord>('/articles', 'POST', {
          ...fields,
          pinned: current.pinned,
          article_created_at: extras.createdIso,
        })
        setCurrentId(saved.id)
      }
      setRevision(saved.revision)
      let result = saved
      if (current.visibility !== 'private') {
        await api('/articles/blog/' + saved.id + '/publish', 'POST', {
          expected_revision: saved.revision,
          visibility: current.visibility,
        })
        result = await api<ArticleRecord>('/articles/my/' + saved.id)
      } else if (saved.status !== 'private') {
        await api('/articles/blog/' + saved.id + '/withdraw', 'POST')
        result = await api<ArticleRecord>('/articles/my/' + saved.id)
      }
      onSaved(result)
    })
  }

  return (
    <Sheet
      title={currentId ? '编辑文章' : '新建文章'}
      busy={busy}
      action={{
        label: busy ? '保存中…' : '保存',
        onPress: submit,
        disabled: busy || !form,
      }}
      close={onClose}
    >
      {loading && <Label>正在读取文章…</Label>}
      {!!loadError && (
        <View style={{ gap: 10 }}>
          <Label>读取文章失败：{loadError}</Label>
          <Button label="关闭" plain onPress={onClose} />
        </View>
      )}
      {form && (
        <>
          <Field
            placeholder="标题"
            maxLength={300}
            value={form.title}
            onChangeText={(title) => put('title', title)}
          />
          <Field
            placeholder="Markdown 正文"
            multiline
            textAlignVertical="top"
            style={{ minHeight: 240 }}
            value={form.content}
            onChangeText={(content) => put('content', content)}
          />
          <Button
            plain
            disabled={busy}
            label={currentId ? '上传图片并插入正文' : '上传图片并插入正文（自动保存草稿）'}
            onPress={pickImage}
          />
          <Text style={[s.section, { color: c.text }]}>可见性</Text>
          <Choices
            items={ARTICLE_VISIBILITY_OPTIONS}
            value={form.visibility}
            onChange={(value) => put('visibility', value as ArticleStatus)}
          />
          <Label>公开或登录可见会把当前版本发布为博客快照；私有会撤下已发布的博客。</Label>
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <Label>置顶</Label>
            <Switch
              value={form.pinned}
              onValueChange={(pinned) => put('pinned', pinned)}
              trackColor={{ false: c.border, true: c.primary }}
              thumbColor={c.card}
            />
          </View>
          <Text style={[s.section, { color: c.text }]}>分类</Text>
          <Choices
            items={[['', '未分类'], ...categories.map((item) => [item.id, item.name])]}
            value={form.category_id ?? ''}
            onChange={(value) => put('category_id', value || null)}
          />
          <View style={s.row}>
            <Field
              style={{ flex: 1 }}
              placeholder="新分类名称"
              value={newCategory}
              onChangeText={setNewCategory}
            />
            <Button
              plain
              label="新建分类"
              disabled={busy || !newCategory.trim()}
              onPress={() => void createCategory()}
            />
          </View>
          <Text style={[s.section, { color: c.text }]}>标签（可多选）</Text>
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            {tags.map((tag) => (
              <Chip
                key={tag.id}
                label={tag.name}
                active={form.tag_ids.includes(tag.id)}
                onPress={() => toggleTag(tag.id)}
              />
            ))}
            {tags.length === 0 && <Label>暂无标签</Label>}
          </View>
          <View style={s.row}>
            <Field
              style={{ flex: 1 }}
              placeholder="新标签名称"
              value={newTag}
              onChangeText={setNewTag}
            />
            <Button
              plain
              label="新建标签"
              disabled={busy || !newTag.trim()}
              onPress={() => void createTag()}
            />
          </View>
          <Field
            placeholder="所属系列（留空表示不属于系列）"
            maxLength={100}
            value={form.series}
            onChangeText={(series) => put('series', series)}
          />
          <Field
            placeholder="系列序号：非负整数，越小越靠前，可留空"
            keyboardType="number-pad"
            value={form.series_order}
            onChangeText={(series_order) => put('series_order', series_order)}
          />
          <Field
            placeholder="作者名（留空使用站点作者名，支持 Markdown 链接）"
            maxLength={100}
            value={form.author_name}
            onChangeText={(author_name) => put('author_name', author_name)}
          />
          <Field
            placeholder="来源链接：[原文名称](https://…) 或 [原文名称](@用户名)"
            maxLength={500}
            value={form.source_url}
            onChangeText={(source_url) => put('source_url', source_url)}
          />
          <Field
            placeholder="文章创建时间：YYYY-MM-DD HH:mm，可留空"
            value={form.article_created_at}
            onChangeText={(article_created_at) => put('article_created_at', article_created_at)}
          />
          {!!createdAtText && <Label>文件创建时间：{createdAtText}</Label>}
          <Field
            placeholder="摘要（可选）"
            multiline
            value={form.excerpt}
            onChangeText={(excerpt) => put('excerpt', excerpt)}
          />
          <Field
            placeholder="封面图 URL：https://… 或填写 api 使用随机封面图"
            value={form.cover_url}
            onChangeText={(cover_url) => put('cover_url', cover_url)}
          />
        </>
      )}
    </Sheet>
  )
}
