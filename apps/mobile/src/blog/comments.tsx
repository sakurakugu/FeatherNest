// 评论区：读取、发表、回复、点赞与分页。
import React, { useEffect, useState } from 'react'
import { Alert, Image, Linking, Pressable, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button, Field, styles as s } from '../ui'
import { Choices, Label, Pager, useData } from '../parts'
import Storage from '@react-native-async-storage/async-storage'
import type {
  CommentLikeResult,
  CommentPage,
  CommentSort,
  CommentSubmitResult,
  CommentView,
} from '../../../../packages/modules/博客/src/comments/types'
import { errorText, qs, relativeTime, type CommentVisibilityMode } from './helpers'
import { useSiteAuthor } from '../useSiteAuthor'

const PAGE_SIZE = 10
const MAX_LENGTH = 2000

export type CommentsPanelProps = {
  path: string
  title: string
  visibility: CommentVisibilityMode | null
}

export function CommentsPanel({ path, title, visibility }: CommentsPanelProps) {
  const { colors: c } = useTheme()
  if (!visibility || visibility === 'hidden') return null
  if (visibility === 'closed') {
    return (
      <View style={[s.card, { backgroundColor: c.card }]}>
        <Label bold>评论区已关闭</Label>
        <Label>站点当前暂不开放评论功能，稍后再来看看。</Label>
      </View>
    )
  }
  return <ActiveComments path={path} title={title} />
}

function ActiveComments({ path, title }: { path: string; title: string }) {
  const { colors: c } = useTheme()
  const adminNickname = useSiteAuthor()
  const [page, setPage] = useState(1)
  const [sort, setSort] = useState<CommentSort>('newest')
  const [text, setText] = useState('')
  const [notice, setNotice] = useState('')
  const [replyTo, setReplyTo] = useState<CommentView | null>(null)
  const [replyText, setReplyText] = useState('')
  const [liking, setLiking] = useState<Record<string, boolean>>({})
  const [list, setList] = useState<CommentView[]>([])
  const [nickname, setNickname] = useState('')
  const [email, setEmail] = useState('')

  const source = useData(
    (api) =>
      api<CommentPage>(
        '/comments' +
          qs({
            path,
            page,
            page_size: PAGE_SIZE,
            sort,
            include_pending: true,
          }),
      ),
    path + '|' + page + '|' + sort,
  )
  const { data, loading, error, reload, api, act, busy, signedIn } = source

  // 游客身份保存在本机，与网页端评论编辑器的记忆行为保持一致。
  useEffect(() => {
    void Storage.multiGet(['comment-author-name', 'comment-author-email'])
      .then((values) => {
        setNickname(values[0]?.[1] ?? '')
        setEmail(values[1]?.[1] ?? '')
      })
      .catch(() => undefined)
  }, [])

  function saveIdentity() {
    void Storage.multiSet([
      ['comment-author-name', nickname.trim()],
      ['comment-author-email', email.trim()],
    ]).catch(() => undefined)
  }

  useEffect(() => {
    setList(data?.items ?? [])
  }, [data])

  function applyLike(id: string, liked: boolean, likeCount: number) {
    setList((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, liked, like_count: likeCount }
          : {
              ...item,
              replies: (item.replies ?? []).map((reply) =>
                reply.id === id ? { ...reply, liked, like_count: likeCount } : reply,
              ),
            },
      ),
    )
  }

  function toggleLike(comment: CommentView) {
    if (liking[comment.id]) return
    setLiking((prev) => ({ ...prev, [comment.id]: true }))
    void act(async () => {
      try {
        const result = await api<CommentLikeResult>(
          '/comments/' + comment.id + '/like',
          comment.liked ? 'DELETE' : 'POST',
        )
        applyLike(comment.id, result.liked, result.like_count)
        if (!result.changed) {
          setNotice(result.liked ? '已经点过赞了' : '当前还没有点赞')
        }
      } finally {
        setLiking((prev) => {
          const next = { ...prev }
          delete next[comment.id]
          return next
        })
      }
    })
  }

  // 站长登录时使用站长身份直接通过审核；游客需要填写昵称和可选邮箱。
  function identityOrWarn(): { nickname: string; email: string | null } | null {
    if (signedIn) return { nickname: adminNickname, email: null }
    const name = nickname.trim()
    if (!name) {
      Alert.alert('请填写昵称', '游客评论需要先填写昵称。')
      return null
    }
    if (name.length > 30) {
      Alert.alert('提示', '昵称不能超过 30 个字符')
      return null
    }
    const mail = email.trim()
    if (mail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) {
      Alert.alert('提示', '邮箱格式不正确')
      return null
    }
    saveIdentity()
    return { nickname: name, email: mail || null }
  }

  function submitRoot() {
    if (busy) return
    const content = text.trim()
    if (!content) return
    if (content.length > MAX_LENGTH) {
      Alert.alert('提示', '评论内容不能超过 ' + MAX_LENGTH + ' 个字符')
      return
    }
    const identity = identityOrWarn()
    if (!identity) return
    void act(async () => {
      const result = await api<CommentSubmitResult>('/comments', 'POST', {
        path,
        title: title.trim() || null,
        nickname: identity.nickname,
        email: identity.email,
        content,
      })
      setText('')
      setNotice(result.message)
      if (sort !== 'oldest') {
        if (page === 1) reload()
        else setPage(1)
      } else {
        reload()
      }
    })
  }

  function submitReply() {
    const target = replyTo
    if (!target || busy) return
    const content = replyText.trim()
    if (!content) return
    if (content.length > MAX_LENGTH) {
      Alert.alert('提示', '评论内容不能超过 ' + MAX_LENGTH + ' 个字符')
      return
    }
    const identity = identityOrWarn()
    if (!identity) return
    void act(async () => {
      const result = await api<CommentSubmitResult>('/comments', 'POST', {
        path,
        title: title.trim() || null,
        nickname: identity.nickname,
        email: identity.email,
        content,
        parent_id: target.id,
      })
      setReplyText('')
      setReplyTo(null)
      setNotice(result.message)
      reload()
    })
  }

  const replyForm = () => (
    <View style={[s.card, { backgroundColor: c.background }]}>
      <Label bold>回复 @{replyTo?.nickname ?? ''}</Label>
      <Field
        multiline
        maxLength={MAX_LENGTH}
        style={{ minHeight: 80 }}
        placeholder={'回复 @' + (replyTo?.nickname ?? '') + '…'}
        value={replyText}
        onChangeText={setReplyText}
      />
      <View style={s.row}>
        <View style={{ flex: 1 }}>
          <Button
            label="发布回复"
            disabled={busy || !replyText.trim()}
            onPress={submitReply}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            plain
            label="取消"
            disabled={busy}
            onPress={() => {
              setReplyTo(null)
              setReplyText('')
            }}
          />
        </View>
      </View>
    </View>
  )

  return (
    <View style={[s.card, { backgroundColor: c.card }]}>
      <Label bold>评论区</Label>
      <Label>分享你的想法，与大家交流讨论</Label>
      <Label>共 {data?.total ?? 0} 条评论</Label>
      {signedIn ? (
        <Label>以站长身份评论（{adminNickname}）</Label>
      ) : (
        <>
          <Field
            placeholder="昵称（必填）"
            maxLength={30}
            value={nickname}
            onChangeText={setNickname}
          />
          <Field
            placeholder="邮箱（选填，不公开）"
            keyboardType="email-address"
            autoCapitalize="none"
            value={email}
            onChangeText={setEmail}
          />
        </>
      )}
      <Field
        multiline
        maxLength={MAX_LENGTH}
        style={{ minHeight: 96 }}
        placeholder="友善发言，分享你的想法…"
        value={text}
        onChangeText={(value) => {
          setText(value)
          if (notice) setNotice('')
        }}
      />
      <Label>{text.length} / {MAX_LENGTH}</Label>
      <Button label="发表评论" disabled={busy || !text.trim()} onPress={submitRoot} />
      {!!notice && <Label>{notice}</Label>}
      <Choices
        items={[
          ['newest', '最新'],
          ['oldest', '最旧'],
          ['hot', '最热'],
        ]}
        value={sort}
        onChange={(value) => {
          setSort(value as CommentSort)
          setPage(1)
          setReplyTo(null)
          setNotice('')
        }}
      />
      {!!error && (
        <>
          <Label>评论加载失败：{error}</Label>
          <Button plain label="重试" onPress={reload} />
        </>
      )}
      {loading && !data && <Label>评论加载中…</Label>}
      {list.map((comment) => (
        <View key={comment.id} style={{ gap: 8 }}>
          <CommentItem
            comment={comment}
            liking={!!liking[comment.id]}
            onLike={toggleLike}
            onReply={(target) => {
              setReplyTo(target)
              setReplyText('')
            }}
          />
          {replyTo?.id === comment.id && replyForm()}
          {(comment.replies ?? []).map((reply) => (
            <View
              key={reply.id}
              style={{
                marginLeft: 16,
                paddingLeft: 10,
                borderLeftWidth: 2,
                borderLeftColor: c.border,
                gap: 8,
              }}
            >
              <CommentItem
                comment={reply}
                isReply
                liking={!!liking[reply.id]}
                onLike={toggleLike}
                onReply={(target) => {
                  setReplyTo(target)
                  setReplyText('')
                }}
              />
              {replyTo?.id === reply.id && replyForm()}
            </View>
          ))}
        </View>
      ))}
      {!loading && !error && list.length === 0 && <Label>还没有评论，来抢沙发吧</Label>}
      <Pager
        page={page}
        total={data?.pages ?? 0}
        set={(value) => {
          setPage(value)
          setReplyTo(null)
        }}
      />
    </View>
  )
}

type CommentItemProps = {
  comment: CommentView
  isReply?: boolean
  liking: boolean
  onLike: (comment: CommentView) => void
  onReply: (comment: CommentView) => void
}

function CommentItem({ comment, isReply = false, liking, onLike, onReply }: CommentItemProps) {
  const { colors: c } = useTheme()
  const size = isReply ? 28 : 36
  const initial = comment.nickname.trim().slice(0, 1) || '访'
  const metaSize = isReply ? 12 : 14
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {comment.avatar ? (
        <Image
          source={{ uri: comment.avatar }}
          style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.border }}
        />
      ) : (
        <View
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: c.border,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: c.text, fontSize: isReply ? 12 : 15 }}>{initial}</Text>
        </View>
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
          <Text style={{ color: c.text, fontWeight: '600', fontSize: metaSize }}>
            {comment.nickname}
          </Text>
          {comment.is_admin && (
            <Text style={{ color: c.primary, fontSize: 11, borderWidth: 1, borderColor: c.primary, paddingHorizontal: 4, borderRadius: 4 }}>
              博主
            </Text>
          )}
          {comment.status === 'pending' && (
            <Text style={{ color: c.notification, fontSize: 11 }}>待审核</Text>
          )}
          <Text style={{ color: c.text, opacity: 0.55, fontSize: 11 }}>
            {relativeTime(comment.created_at)}
          </Text>
        </View>
        <CommentBody
          content={comment.content}
          prefix={comment.reply_to_nickname ? '回复 @' + comment.reply_to_nickname + '：' : ''}
          fontSize={isReply ? 14 : 15}
        />
        <View style={{ flexDirection: 'row', gap: 16, marginTop: 2 }}>
          <Pressable disabled={liking} onPress={() => onLike(comment)}>
            <Text
              style={{
                color: comment.liked ? c.notification : c.text,
                opacity: comment.liked ? 1 : 0.65,
                fontSize: 12,
              }}
            >
              {comment.liked ? '已赞' : '点赞'}{comment.like_count > 0 ? ' ' + comment.like_count : ''}
            </Text>
          </Pressable>
          <Pressable onPress={() => onReply(comment)}>
            <Text style={{ color: c.text, opacity: 0.65, fontSize: 12 }}>回复</Text>
          </Pressable>
        </View>
      </View>
    </View>
  )
}

function CommentBody({
  content,
  prefix = '',
  fontSize = 15,
}: {
  content: string
  prefix?: string
  fontSize?: number
}) {
  const { colors: c } = useTheme()
  const parts = content.split(/(https?:\/\/[^\s<>]+)/g)
  return (
    <Text style={{ color: c.text, fontSize, lineHeight: fontSize * 1.55 }}>
      {!!prefix && <Text style={{ color: c.text, opacity: 0.6 }}>{prefix}</Text>}
      {parts.map((part, index) =>
        /^https?:\/\//.test(part) ? (
          <Text
            key={index}
            style={{ color: c.primary, textDecorationLine: 'underline' }}
            onPress={() => void Linking.openURL(part).catch(() => undefined)}
          >
            {part}
          </Text>
        ) : (
          part
        ),
      )}
    </Text>
  )
}