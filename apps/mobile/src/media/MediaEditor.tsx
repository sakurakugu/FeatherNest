import React, { useEffect, useRef, useState } from 'react'
import { Alert, NativeModules, Pressable, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button, Field, styles as s } from '../ui'
import { SearchInput } from '../searchFilter'
import { ToggleSwitch } from '../ToggleSwitch'
import { Choices, Label, Sheet, useService } from '../parts'
import {
  appendTextItem,
  isPickedImage,
  MEDIA_TYPE_LABEL,
  MEDIA_TYPE_OPTIONS,
  mediaStatusOptions,
  MediaImage,
  parseTextList,
  ratingDisplay,
  type PickedImage,
} from './shared'
import type {
  ExternalMediaCandidate,
  ExternalMediaSearchResponse,
  MediaAsset,
  MediaCreatorSuggestion,
  MediaFilterStat,
  MediaPayload,
  MediaRecord,
  MediaStatus,
  MediaType,
} from '../../../../packages/modules/文娱/src/types'

const COVER_PROVIDER_ITEMS: string[][] = [
  ['', '全部来源'],
  ['bangumi', 'Bangumi'],
  ['anilist', 'AniList'],
  ['google_books', 'Google Books'],
  ['open_library', 'Open Library'],
  ['qidian', '起点'],
  ['vndb', 'VNDB'],
  ['tmdb', 'TMDB'],
  ['rawg', 'RAWG'],
  ['igdb', 'IGDB'],
]

type MediaDraft = {
  title: string
  original_title: string
  media_type: MediaType
  status: MediaStatus
  rating: number | null
  creator: string
  genres_text: string
  tags_text: string
  personal_tags_text: string
  summary: string
  description: string
  cover_file_name: string
  external_cover_url: string
  external_cover_provider: string
  external_cover_id: string
  is_visible: boolean
}

type SavedCover = {
  previewUrl: string
  externalUrl: string
  provider: string
  assetId: string
  name: string
}

type SuggestionBundle = { genres: string[]; tags: string[]; personalTags: string[] }

function savedCoverOf(record: MediaRecord | null): SavedCover {
  if (!record) {
    return { previewUrl: '', externalUrl: '', provider: '', assetId: '', name: '' }
  }
  const asset = record.primary_cover_asset
  return {
    previewUrl: asset?.thumbnail_url ?? asset?.url ?? '',
    externalUrl: asset?.external_url ?? '',
    provider: asset?.source_provider ?? '',
    assetId: asset?.source_asset_id ?? '',
    name: asset?.original_name ?? asset?.external_url ?? '',
  }
}

function draftOf(record: MediaRecord | null): MediaDraft {
  if (!record) {
    return {
      title: '',
      original_title: '',
      media_type: 'anime',
      status: 'done',
      rating: null,
      creator: '',
      genres_text: '',
      tags_text: '',
      personal_tags_text: '',
      summary: '',
      description: '',
      cover_file_name: '',
      external_cover_url: '',
      external_cover_provider: '',
      external_cover_id: '',
      is_visible: true,
    }
  }
  const asset = record.primary_cover_asset
  return {
    title: record.title,
    original_title: record.original_title ?? '',
    media_type: record.media_type,
    status: record.status,
    rating: record.rating,
    creator: record.creator ?? '',
    genres_text: record.genres.join(', '),
    tags_text: record.tags.join(', '),
    personal_tags_text: (record.personal_tags || []).join(', '),
    summary: record.summary ?? '',
    description: record.description ?? '',
    cover_file_name: asset?.original_name ?? asset?.external_url ?? '',
    external_cover_url: asset?.external_url ?? '',
    external_cover_provider: asset?.source_provider ?? '',
    external_cover_id: asset?.source_asset_id ?? '',
    is_visible: record.is_visible,
  }
}

function SuggestionChip({
  label,
  onPress,
  disabled = false,
}: {
  label: string
  onPress: () => void
  disabled?: boolean
}) {
  const { colors: c } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 16,
        backgroundColor: c.card,
        opacity: disabled ? 0.4 : pressed ? 0.6 : 1,
      })}
    >
      <Text style={{ color: c.primary, fontSize: 14 }}>{label}</Text>
    </Pressable>
  )
}

export type MediaEditorProps = {
  /** 传入记录为编辑，传 null 为新增。 */
  record: MediaRecord | null
  onClose: () => void
  /** 保存成功后通知外层刷新列表与统计。 */
  onSaved: () => void
}

/** 新增或编辑一条文娱作品，包含标签建议、评分与封面搜索。 */
export function MediaEditor({ record, onClose, onSaved }: MediaEditorProps) {
  const { colors: c } = useTheme()
  const { api, act, busy } = useService()
  const saved = savedCoverOf(record)
  const editingId = record?.id ?? ''
  const [draft, setDraft] = useState<MediaDraft>(() => draftOf(record))
  const [localCover, setLocalCover] = useState<PickedImage | null>(null)
  const [suggestions, setSuggestions] = useState<SuggestionBundle>({
    genres: [],
    tags: [],
    personalTags: [],
  })
  const [allSuggestions, setAllSuggestions] = useState<SuggestionBundle>({
    genres: [],
    tags: [],
    personalTags: [],
  })
  const [suggestionLoading, setSuggestionLoading] = useState(true)
  const [suggestionError, setSuggestionError] = useState('')
  const [coverKeyword, setCoverKeyword] = useState('')
  const [coverProvider, setCoverProvider] = useState('')
  const [coverSearching, setCoverSearching] = useState(false)
  const [coverResults, setCoverResults] = useState<ExternalMediaCandidate[]>([])
  const [coverSearched, setCoverSearched] = useState(false)
  const [creatorSuggestions, setCreatorSuggestions] = useState<MediaCreatorSuggestion[]>([])
  const [creatorLoading, setCreatorLoading] = useState(false)
  const creatorSeq = useRef(0)

  function setField<K extends keyof MediaDraft>(key: K, value: MediaDraft[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }))
  }

  async function loadCreators(keyword: string) {
    const seq = ++creatorSeq.current
    setCreatorLoading(true)
    try {
      const params = ['limit=10']
      const trimmed = keyword.trim()
      if (trimmed) params.push('keyword=' + encodeURIComponent(trimmed))
      const list = await api<MediaCreatorSuggestion[]>('/media/creators?' + params.join('&'))
      if (seq === creatorSeq.current) setCreatorSuggestions(list)
    } catch (e) {
      if (seq !== creatorSeq.current) return
      void act(async () => {
        throw e
      })
    } finally {
      if (seq === creatorSeq.current) setCreatorLoading(false)
    }
  }

  useEffect(() => {
    void loadCreators(record?.creator ?? '')
    // 只在打开编辑器时读取一次初始建议
  }, [])

  useEffect(() => {
    let active = true
    setSuggestionLoading(true)
    setSuggestionError('')
    const query = '?media_type=' + encodeURIComponent(draft.media_type)
    void Promise.all([
      api<MediaFilterStat[]>('/media/genres' + query),
      api<MediaFilterStat[]>('/media/tags' + query),
      api<MediaFilterStat[]>('/media/personal-tags' + query),
      api<MediaFilterStat[]>('/media/genres'),
      api<MediaFilterStat[]>('/media/tags'),
      api<MediaFilterStat[]>('/media/personal-tags'),
    ])
      .then(([genres, tags, personalTags, allGenres, allTags, allPersonalTags]) => {
        if (!active) return
        setSuggestions({
          genres: genres.map((item) => item.name),
          tags: tags.map((item) => item.name),
          personalTags: personalTags.map((item) => item.name),
        })
        setAllSuggestions({
          genres: allGenres.map((item) => item.name),
          tags: allTags.map((item) => item.name),
          personalTags: allPersonalTags.map((item) => item.name),
        })
      })
      .catch((e) => {
        if (!active) return
        setSuggestionError(e instanceof Error ? e.message : '请稍后重试')
        void act(async () => {
          throw e
        })
      })
      .finally(() => {
        if (active) setSuggestionLoading(false)
      })
    return () => {
      active = false
    }
    // 主分类变化时按云端逻辑重新读取候选
  }, [draft.media_type])

  function applyCandidate(candidate: ExternalMediaCandidate) {
    setLocalCover(null)
    setDraft((prev) => ({
      ...prev,
      title: candidate.title,
      original_title: candidate.original_title ?? '',
      media_type: candidate.media_type,
      creator: candidate.creators.join('、'),
      genres_text: candidate.genres.join(', '),
      tags_text: candidate.tags.join(', '),
      summary: candidate.summary ?? '',
      description: candidate.description ?? '',
      external_cover_url: candidate.cover_url ?? candidate.thumbnail_url ?? '',
      external_cover_provider: candidate.provider,
      external_cover_id: candidate.external_id,
      cover_file_name: candidate.cover_url ? candidate.provider + ':' + candidate.external_id : '',
    }))
  }

  function applyCandidateCover(candidate: ExternalMediaCandidate) {
    setLocalCover(null)
    const coverUrl = candidate.cover_url ?? candidate.thumbnail_url ?? ''
    setDraft((prev) => ({
      ...prev,
      external_cover_url: coverUrl,
      external_cover_provider: candidate.provider,
      external_cover_id: candidate.external_id,
      cover_file_name: coverUrl ? candidate.provider + ':' + candidate.external_id : '',
    }))
  }

  function pickLocalCover() {
    if (!NativeModules.NestPhone) {
      Alert.alert('无法选择封面', '当前环境不支持选择文件')
      return
    }
    void act(async () => {
      const picked: unknown = await NativeModules.NestPhone.pick('image')
      if (!picked) return
      if (!isPickedImage(picked)) {
        Alert.alert('无法使用该文件', '没有读取到图片文件信息')
        return
      }
      const type = picked.type || ''
      if (type && !type.startsWith('image/')) {
        Alert.alert('无法使用该文件', '封面只允许上传图片文件')
        return
      }
      setLocalCover({
        uri: picked.uri,
        name: picked.name || '封面图片',
        type: type || 'image/jpeg',
      })
      setDraft((prev) => ({
        ...prev,
        cover_file_name: picked.name || '封面图片',
        external_cover_url: '',
        external_cover_provider: '',
        external_cover_id: '',
      }))
    })
  }

  function clearCover() {
    setLocalCover(null)
    if (editingId) {
      setDraft((prev) => ({
        ...prev,
        cover_file_name: saved.name,
        external_cover_url: saved.externalUrl,
        external_cover_provider: saved.provider,
        external_cover_id: saved.assetId,
      }))
      return
    }
    setDraft((prev) => ({
      ...prev,
      cover_file_name: '',
      external_cover_url: '',
      external_cover_provider: '',
      external_cover_id: '',
    }))
  }

  function searchExternalCover() {
    const keyword = coverKeyword.trim()
    if (!keyword) {
      setCoverResults([])
      setCoverSearched(false)
      return
    }
    void act(async () => {
      setCoverSearching(true)
      try {
        const params = [
          'keyword=' + encodeURIComponent(keyword),
          'media_type=' + encodeURIComponent(draft.media_type),
        ]
        if (coverProvider) params.push('provider=' + encodeURIComponent(coverProvider))
        const response = await api<ExternalMediaSearchResponse>(
          '/media/external/search?' + params.join('&'),
        )
        setCoverResults(response.items)
        setCoverSearched(true)
      } finally {
        setCoverSearching(false)
      }
    })
  }

  async function uploadCover(mediaId: string, file: PickedImage) {
    const body = new FormData()
    body.append('file', file as unknown as Blob)
    await api<MediaAsset>(
      '/media/' + encodeURIComponent(mediaId) + '/assets/upload-cover',
      'POST',
      body,
    )
  }

  async function importExternalCover(mediaId: string, title: string) {
    await api<MediaAsset>(
      '/media/' + encodeURIComponent(mediaId) + '/assets/import-cover',
      'POST',
      {
        external_url: draft.external_cover_url,
        source_provider: draft.external_cover_provider || null,
        source_asset_id: draft.external_cover_id || null,
        original_name: (title || 'cover') + '.jpg',
        set_primary: true,
      },
    )
  }

  function buildPayload(): MediaPayload {
    return {
      title: draft.title.trim(),
      original_title: draft.original_title.trim() || null,
      media_type: draft.media_type,
      status: draft.status,
      rating: draft.rating,
      creator: draft.creator.trim() || null,
      genres: parseTextList(draft.genres_text),
      tags: parseTextList(draft.tags_text),
      personal_tags: parseTextList(draft.personal_tags_text),
      summary: draft.summary.trim() || null,
      description: draft.description.trim() || null,
      is_visible: draft.is_visible,
    }
  }

  function submit() {
    if (!draft.title.trim()) {
      Alert.alert('无法保存', '名称不能为空')
      return
    }
    const local = localCover
    void act(async () => {
      const body = buildPayload()
      if (!editingId) {
        if (draft.external_cover_provider && draft.external_cover_id) {
          const imported = await api<MediaRecord>('/media/import', 'POST', {
            provider: draft.external_cover_provider,
            external_id: draft.external_cover_id,
            status: draft.status,
            rating: draft.rating,
            is_visible: draft.is_visible,
            localize_cover: Boolean(draft.external_cover_url),
          })
          const personalTags = parseTextList(draft.personal_tags_text)
          if (personalTags.length > 0) {
            await api('/media/' + encodeURIComponent(imported.id), 'PATCH', {
              personal_tags: personalTags,
            })
          }
        } else {
          const created = await api<MediaRecord>('/media', 'POST', body)
          if (local) {
            await uploadCover(created.id, local)
          } else if (draft.external_cover_url) {
            await importExternalCover(created.id, body.title)
          }
        }
        onSaved()
        onClose()
        Alert.alert('作品已创建')
        return
      }
      await api('/media/' + encodeURIComponent(editingId), 'PATCH', body)
      if (local) {
        await uploadCover(editingId, local)
      } else if (
        draft.external_cover_url &&
        draft.external_cover_url !== saved.externalUrl
      ) {
        await importExternalCover(editingId, body.title)
      }
      onSaved()
      onClose()
      Alert.alert('作品已更新')
    })
  }

  const starItems: string[][] = Array.from({ length: 13 }, (_, index) => {
    const value = index * 0.5
    const text = value === 0 ? '0 星' : value.toFixed(1).replace('.0', '') + ' 星'
    return [String(value), text]
  })
  const currentStar =
    draft.rating != null && draft.rating >= 3 ? String(ratingDisplay(draft.rating).starValue) : ''
  const specialRating =
    draft.rating === null ? 'none' : draft.rating === 1 ? '1' : draft.rating === 2 ? '2' : ''
  const currentPreview = localCover?.uri || draft.external_cover_url || saved.previewUrl
  const coverText =
    localCover?.name ||
    draft.cover_file_name ||
    draft.external_cover_url ||
    (saved.previewUrl ? '已保存封面' : '')
  const hasPendingCover =
    Boolean(localCover) ||
    (!!draft.external_cover_url &&
      (!editingId ||
        draft.external_cover_url !== saved.externalUrl ||
        draft.external_cover_provider !== saved.provider ||
        draft.external_cover_id !== saved.assetId))

  function tagSection(
    labelText: string,
    key: 'genres_text' | 'tags_text' | 'personal_tags_text',
    candidates: string[],
    all: string[],
  ) {
    const text = draft[key]
    const existing = new Set(parseTextList(text))
    const available = candidates.filter((item) => !existing.has(item))
    const allSet = new Set(all)
    const scopedSet = new Set(candidates)
    const cross = parseTextList(text).filter((item) => allSet.has(item) && !scopedSet.has(item))
    return (
      <React.Fragment key={key}>
        <Label>{labelText}</Label>
        <Field
          placeholder="多个值用逗号分隔"
          value={text}
          onChangeText={(value) => setField(key, value)}
        />
        {available.length > 0 && (
          <>
            <Label>已有{labelText}，点一下即可添加</Label>
            <View style={[s.row, { flexWrap: 'wrap' }]}>
              {available.map((name) => (
                <SuggestionChip
                  key={name}
                  label={name}
                  onPress={() => setField(key, appendTextItem(text, name))}
                />
              ))}
            </View>
          </>
        )}
        {cross.length > 0 && (
          <Label>当前主分类下未见这些已有{labelText}：{cross.join('、')}</Label>
        )}
      </React.Fragment>
    )
  }

  return (
    <Sheet
      title={editingId ? '编辑作品' : '新增作品'}
      busy={busy}
      action={{
        label: busy ? '保存中…' : editingId ? '保存' : '创建',
        onPress: submit,
        disabled: busy,
      }}
      close={onClose}
    >
      <Label>{editingId ? '修改后立即同步到博客作品推荐' : '补全作品信息，保存后可在博客展示'}</Label>
      <Label bold>基本信息</Label>
      <Label>名称 *</Label>
      <Field
        value={draft.title}
        maxLength={300}
        placeholder="作品名称"
        onChangeText={(value) => setField('title', value)}
      />
      <Label>原名</Label>
      <Field
        value={draft.original_title}
        maxLength={300}
        placeholder="原名 / 日文名，可留空"
        onChangeText={(value) => setField('original_title', value)}
      />
      <Label>主分类</Label>
      <Choices
        items={MEDIA_TYPE_OPTIONS.map((item) => [item.value, item.label])}
        value={draft.media_type}
        onChange={(value) => setField('media_type', value as MediaType)}
      />
      <Label>状态</Label>
      <Choices
        items={mediaStatusOptions(draft.media_type)}
        value={draft.status}
        onChange={(value) => setField('status', value as MediaStatus)}
      />
      <Label>评分</Label>
      <Label>{draft.rating == null ? '未评分' : ratingDisplay(draft.rating).summaryText}</Label>
      <Choices
        items={[
          ['none', '未评分'],
          ['1', '💣 雷区'],
          ['2', '💩 粪作'],
        ]}
        value={specialRating}
        onChange={(value) =>
          setField('rating', value === 'none' ? null : value === '1' ? 1 : value === '2' ? 2 : null)
        }
      />
      <Label>星级评分（0~6 星，可半星）</Label>
      <Choices
        items={starItems}
        value={currentStar}
        onChange={(value) => {
          if (value === '') return
          const stars = Number(value)
          setField('rating', stars <= 0 ? 3 : Math.round(stars * 2 + 3))
        }}
      />
      <Label>创作者</Label>
      <Field
        value={draft.creator}
        maxLength={200}
        placeholder="作者 / 导演 / 工作室 / 开发商"
        onChangeText={(value) => setField('creator', value)}
      />
      <Button
        plain
        label={creatorLoading ? '正在查询建议…' : '查询创作者建议'}
        disabled={creatorLoading || busy}
        onPress={() => void loadCreators(draft.creator)}
      />
      {creatorSuggestions.length > 0 && (
        <>
          <Label>已有创作者（点一下填入）</Label>
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            {creatorSuggestions.map((item) => (
              <SuggestionChip
                key={item.name}
                label={item.name + '（' + item.count + '）'}
                onPress={() => setField('creator', item.name)}
              />
            ))}
          </View>
        </>
      )}
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <View style={{ flex: 1 }}>
          <Label>公开展示</Label>
          <Label>{draft.is_visible ? '公开展示，关闭后不会出现在博客作品推荐里。' : '仅自己可见，关闭后不会出现在博客作品推荐里。'}</Label>
        </View>
        <ToggleSwitch
          label="公开展示"
          value={draft.is_visible}
          onValueChange={(value) => setField('is_visible', value)}
        />
      </View>

      <Label bold>分类与标签</Label>
      {suggestionLoading && <Label>正在读取标签建议…</Label>}
      {!!suggestionError && !suggestionLoading && (
        <Label>标签建议加载失败：{suggestionError}</Label>
      )}
      {tagSection('外部分类', 'genres_text', suggestions.genres, allSuggestions.genres)}
      {tagSection('外部标签', 'tags_text', suggestions.tags, allSuggestions.tags)}
      {tagSection('个人标签', 'personal_tags_text', suggestions.personalTags, allSuggestions.personalTags)}

      <Label bold>文案</Label>
      <Label>简介</Label>
      <Field
        multiline
        placeholder="一句话简介"
        value={draft.summary}
        onChangeText={(value) => setField('summary', value)}
        style={{ minHeight: 80, textAlignVertical: 'top' }}
      />
      <Label>描述</Label>
      <Field
        multiline
        placeholder="详细感受、评价或推荐理由"
        value={draft.description}
        onChangeText={(value) => setField('description', value)}
        style={{ minHeight: 120, textAlignVertical: 'top' }}
      />

      <Label bold>封面</Label>
      {(!!currentPreview || !!coverText) && (
        <View style={s.row}>
          <MediaImage uri={currentPreview} style={{ width: 96, height: 128, borderRadius: 12 }} />
          <View style={{ flex: 1 }}>
            <Label>{hasPendingCover ? '待上传封面' : '当前封面'}</Label>
            <Label>{coverText || '—'}</Label>
          </View>
        </View>
      )}
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        <SuggestionChip label="选择本地封面" onPress={pickLocalCover} disabled={busy} />
        {(!!localCover || !!draft.external_cover_url) && (
          <SuggestionChip label="清除封面" onPress={clearCover} disabled={busy} />
        )}
      </View>
      <Label>也可以搜索外部作品候选，或直接填写封面链接。</Label>
      <SearchInput
        value={coverKeyword}
        placeholder="搜索 Bangumi、起点、Google Books、AniList 等外部作品"
        onChangeText={setCoverKeyword}
        onSubmit={searchExternalCover}
        disabled={busy || coverSearching}
        loading={coverSearching}
      />
      <Choices items={COVER_PROVIDER_ITEMS} value={coverProvider} onChange={setCoverProvider} />
      {coverSearched && !coverSearching && coverResults.length === 0 && (
        <Label>没有找到外部候选，可以换个关键词或来源再试。</Label>
      )}
      {coverResults.map((candidate) => (
        <View
          key={candidate.provider + ':' + candidate.external_id}
          style={[s.card, { backgroundColor: c.card }]}
        >
          <View style={[s.row, { alignItems: 'flex-start' }]}>
            <MediaImage
              uri={candidate.thumbnail_url || candidate.cover_url}
              style={{ width: 56, height: 80, borderRadius: 8 }}
            />
            <View style={{ flex: 1 }}>
              <Text style={{ color: c.text, fontWeight: '600' }}>{candidate.title}</Text>
              <Label>
                {MEDIA_TYPE_LABEL[candidate.media_type]} · {candidate.provider}
              </Label>
              {candidate.creators.length > 0 && (
                <Label>{candidate.creators.join('、')}</Label>
              )}
            </View>
          </View>
          <View style={s.row}>
            <View style={{ flex: 1 }}>
              <Button
                plain
                label="使用全部信息"
                disabled={busy}
                onPress={() => applyCandidate(candidate)}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                plain
                label="只更新封面"
                disabled={busy}
                onPress={() => applyCandidateCover(candidate)}
              />
            </View>
          </View>
        </View>
      ))}
      <Label>封面链接（可选）</Label>
      <Field
        value={draft.external_cover_url}
        placeholder="https://…"
        autoCapitalize="none"
        autoCorrect={false}
        onChangeText={(value) =>
          setDraft((prev) => ({ ...prev, external_cover_url: value }))
        }
      />
      <Label>
        {editingId ? '保存后立即同步到博客作品推荐' : '名称和主分类为必填项'}
      </Label>
    </Sheet>
  )
}
