// 动态详情：正文、图片、位置、时间、可见性、点赞、浏览与评论。
import React, { useEffect, useMemo, useState } from 'react'
import { Alert, Image, Pressable, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button, styles as s } from '../ui'
import { Label, useData } from '../parts'
import type {
  MomentLikeResult,
  MomentViewResult,
  PublishedMoment,
} from '../../../../packages/modules/动态/src/types'
import { MarkdownView, parseMarkdown } from './markdown'
import { CommentsPanel } from './comments'
import { DetailPage, ImagePreview } from './chrome'
import { formatDateTime, imageSource, type CommentVisibilityMode } from './helpers'

export type MomentDetailProps = {
  id: string
  onBack: () => void
  commentVisibility: CommentVisibilityMode | null
}

export function MomentDetail({ id, onBack, commentVisibility }: MomentDetailProps) {
  const { colors: c } = useTheme()
  const source = useData<PublishedMoment>(
    (api) => api<PublishedMoment>('/moments/public/' + encodeURIComponent(id)),
    id,
  )
  const { data, loading, error, api, act, busy, session, signedIn, requireLogin } = source
  const doc = useMemo(() => parseMarkdown(data?.content ?? ''), [data?.content])
  const [liked, setLiked] = useState(false)
  const [likeCount, setLikeCount] = useState(0)
  const [viewCount, setViewCount] = useState(0)
  const [preview, setPreview] = useState('')

  useEffect(() => {
    if (!data) return
    setLiked(data.liked)
    setLikeCount(data.like_count)
    setViewCount(data.view_count)
  }, [data])

  // 记录动态浏览，失败时仍展示内容。
  useEffect(() => {
    if (!data) return
    let cancelled = false
    void api<MomentViewResult>('/moments/' + encodeURIComponent(data.id) + '/view', 'POST')
      .then((result) => {
        if (!cancelled && typeof result?.view_count === 'number') setViewCount(result.view_count)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [data?.id])

  function toggleLike() {
    if (!signedIn) {
      requireLogin()
      return
    }
    if (busy || !data) return
    void act(async () => {
      const result = await api<MomentLikeResult>(
        '/moments/' + encodeURIComponent(data.id) + '/like',
        liked ? 'DELETE' : 'POST',
      )
      setLiked(result.liked)
      setLikeCount(result.like_count)
      if (!result.changed) {
        Alert.alert('提示', result.liked ? '已经点过赞了' : '当前还没有点赞')
      }
    })
  }

  const authorName = data?.user?.username || 'Sakurakugu'
  const initial = authorName.trim().slice(0, 1) || '栖'
  const edited =
    data && Date.parse(data.last_edited_at) > Date.parse(data.published_at)
      ? data.last_edited_at
      : null
  const previewSource = preview ? imageSource(preview, session) : undefined

  return (
    <>
      <DetailPage source={source}>
        <Button plain label="‹ 返回" onPress={onBack} />
        {!data ? (
          loading ? (
            <Label>动态加载中…</Label>
          ) : (
            <Label>{error ? '动态加载失败：' + error : '动态不存在或需要登录后查看'}</Label>
          )
        ) : (
          <View style={{ gap: 14 }}>
            <View style={[s.card, { backgroundColor: c.card }]}>
              <View style={s.row}>
                <View
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: 24,
                    backgroundColor: c.border,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text style={{ color: c.text, fontSize: 20, fontWeight: '600' }}>{initial}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.text, fontSize: 17, fontWeight: '700' }}>
                    {authorName}
                  </Text>
                  <Label>
                    {formatDateTime(data.published_at)}
                    {edited ? ' · 编辑于 ' + formatDateTime(edited) : ''}
                  </Label>
                </View>
              </View>
              <View style={[s.row, { flexWrap: 'wrap' }]}>
                {!!data.pinned && <Label>置顶</Label>}
                {data.visibility === 'login_required' && <Label>仅登录可见</Label>}
                {!!data.location && <Label>位置：{data.location}</Label>}
              </View>
              <MarkdownView
                doc={doc}
                session={session}
                onImagePress={(url) => setPreview(url)}
              />
              {data.images.length > 0 && (
                <View style={{ gap: 10 }}>
                  <Label>图片（{data.images.length}）</Label>
                  {data.images.map((image, index) => {
                    const source = imageSource(
                      image.thumbnail_url || image.preview_url || image.url,
                      session,
                    )
                    if (!source) return null
                    return (
                      <Pressable
                        key={image.id}
                        onPress={() => setPreview(image.preview_url || image.url)}
                        accessibilityLabel={'查看第 ' + (index + 1) + ' 张图片'}
                      >
                        <Image
                          source={source}
                          style={{
                            width: '100%',
                            height: 220,
                            borderRadius: 12,
                            backgroundColor: c.border,
                          }}
                          resizeMode="cover"
                        />
                      </Pressable>
                    )
                  })}
                </View>
              )}
              <Label>浏览 {viewCount}</Label>
            </View>

            <Button
              label={(liked ? '已点赞 · ' : '点赞 · ') + likeCount}
              disabled={busy}
              onPress={toggleLike}
            />

            <CommentsPanel
              path={'/moments/' + id}
              title="动态"
              visibility={commentVisibility}
            />
          </View>
        )}
      </DetailPage>
      <ImagePreview
        visible={!!preview}
        source={previewSource}
        onClose={() => setPreview('')}
      />
    </>
  )
}