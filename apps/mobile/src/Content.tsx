import React, { useState } from 'react'
import { NativeModules, Image, Linking } from 'react-native'
import { Card, Choices, Label, Page, Pager, Sheet, confirm, useData } from './parts'
import { Button, Field } from './ui'
import type { ArticleRecord } from '../../../packages/modules/文章/src/types'
import type { UserMoment, MomentDraft } from '../../../packages/modules/动态/src/types'
import type { paths } from '../../../packages/api/src/generated/system'
type Material =
  paths['/materials']['get']['responses'][200]['content']['application/json']['items'][number]
type Kind = '动态' | '文章' | '资料库' | '博客管理'
type Blog = {
  id: string
  title: string
  revision: number
  has_unpublished_changes: boolean
  publication: null | { visibility: string; is_published: boolean; view_count: number }
}
type Entry = ArticleRecord | Material | UserMoment | Blog
const roots = {
  动态: '/moments',
  文章: '/articles',
  资料库: '/materials',
  博客管理: '/articles/blog',
}
const lists = {
  动态: '/moments/my/list',
  文章: '/articles/my/list',
  资料库: '/materials',
  博客管理: '/articles/blog/manage',
}
type Form = {
  draftId?: string
  pinned: boolean
  assets: { file_id: string; name: string }[]
  id?: string
  title: string
  text: string
  note: string
  visibility: string
  status: string
  type: string
  draft?: string
  images: MomentDraft['images']
  revision?: number
}
function form(x?: Entry | MomentDraft | null): Form {
  return {
    draftId: x && 'images' in x && !('created_at' in x) ? x.id : undefined,
    pinned: !!(x && 'pinned' in x && x.pinned),
    assets:
      x && 'assets' in x
        ? x.assets.map((a) => ({ file_id: a.file_id, name: a.file.original_name }))
        : [],
    id: x && 'created_at' in x ? x.id : undefined,
    title: x && 'title' in x ? (x.title ?? '') : '',
    text: x && 'content' in x ? x.content : x && 'content_text' in x ? (x.content_text ?? '') : '',
    note: x && 'note' in x ? (x.note ?? '') : x && 'location' in x ? (x.location ?? '') : '',
    visibility: x && 'visibility' in x ? x.visibility : 'login_required',
    status: x && 'type' in x ? x.status : 'pending',
    type: x && 'type' in x ? x.type : 'text',
    draft: x && 'images' in x && !('created_at' in x) ? x.updated_at : undefined,
    images: x && 'images' in x ? x.images : [],
    revision: x && 'revision' in x ? x.revision : undefined,
  }
}
export function Content({ kind }: { kind: Kind }) {
  const [page, setPage] = useState(1),
    [query, setQuery] = useState(''),
    [search, setSearch] = useState('')
  const [draft, set] = useState<Form>()
  const [trash, showTrash] = useState(false)
  const blog = kind === '博客管理',
    moment = kind === '动态',
    article = kind === '文章',
    material = kind === '资料库'
  const path =
    lists[kind] +
    '?page=' +
    page +
    '&page_size=15' +
    (blog ? '' : '&is_deleted=' + trash) +
    '&' +
    (article || blog ? 'search' : 'keyword') +
    '=' +
    encodeURIComponent(search)
  const source = useData((api) => api<{ items: Entry[]; pages: number }>(path), path)
  const { data, api, act, busy, reload, session } = source
  const root = roots[kind]
  function mutate(path: string, method: string, body?: unknown) {
    void act(async () => {
      await api(path, method, body)
      if (method === 'DELETE' && page > 1 && data?.items.length === 1) setPage(page - 1)
      else reload()
    })
  }
  function edit(x?: Entry) {
    void act(async () => {
      if (!x && moment) set(form(await api<MomentDraft | null>('/moments/draft')))
      else if (x && article) set(form(await api<ArticleRecord>('/articles/my/' + x.id)))
      else set(form(x))
    })
  }
  function save(d: Form, asDraft = false) {
    void act(async () => {
      if (
        article &&
        d.id &&
        (await api<ArticleRecord>('/articles/my/' + d.id)).revision !== d.revision
      )
        throw Error('文章已在其他设备修改，请先复制内容后重新打开')
      if (
        moment &&
        !d.id &&
        (await api<MomentDraft | null>('/moments/draft'))?.updated_at !== d.draft
      )
        throw Error('草稿已在其他设备修改，请先复制内容后重新打开')
      const body = article
        ? { title: d.title.trim(), content: d.text }
        : moment
          ? {
              content: d.text,
              location: d.note || null,
              visibility: d.visibility,
              pinned: d.pinned,
            }
          : {
              title: d.title.trim() || null,
              content_text: d.text || null,
              note: d.note || null,
              status: d.status,
              type: d.type,
              assets: d.assets.map(({ file_id }, sort_order) => ({ file_id, sort_order })),
            }
      const saved = await api<MomentDraft>(
        root + (d.id ? '/' + d.id : moment ? (asDraft ? '/draft' : '/publish') : ''),
        asDraft ? 'PUT' : d.id ? (moment ? 'PUT' : 'PATCH') : 'POST',
        body,
      )
      if (asDraft) {
        set(form(saved))
        return
      }
      set(undefined)
      reload()
    })
  }
  return (
    <Page source={source}>
      {!blog && (
        <Button
          disabled={busy}
          label={moment ? '写动态或继续草稿' : '新建' + (article ? '文章' : '资料')}
          onPress={() => edit()}
        />
      )}
      <Field
        placeholder="搜索，回车确认"
        value={query}
        returnKeyType="search"
        onChangeText={(v) => {
          setQuery(v)
          if (!v) {
            setSearch('')
            setPage(1)
          }
        }}
        onSubmitEditing={() => {
          setSearch(query.trim())
          setPage(1)
        }}
      />
      {!blog && (
        <Choices
          items={[
            ['0', '正常'],
            ['1', '回收站'],
          ]}
          value={trash ? '1' : '0'}
          onChange={(v) => {
            showTrash(v === '1')
            setPage(1)
          }}
        />
      )}
      {data?.items.length === 0 && <Label>暂无内容</Label>}
      {data?.items.map((x) => {
        if ('publication' in x) {
          const pub = x.publication
          return (
            <Card key={x.id}>
              <Label bold>{x.title}</Label>
              <Label>
                {pub?.is_published
                  ? (x.has_unpublished_changes ? '有未发布修改' : '已发布') +
                    ' · ' +
                    pub.view_count +
                    ' 次阅读'
                  : '未发布'}
              </Label>
              {['login_required', 'public'].map((v) => (
                <Button
                  key={v}
                  plain
                  label={v === 'public' ? '公开发布' : '仅登录用户可读'}
                  onPress={() =>
                    confirm(v === 'public' ? '确认公开发布？' : '确认登录后可读？', x.title, () =>
                      mutate(root + '/' + x.id + '/publish', 'POST', {
                        expected_revision: x.revision,
                        visibility: v,
                      }),
                    )
                  }
                />
              ))}
              {pub?.is_published && (
                <Button
                  plain
                  label="撤下"
                  onPress={() =>
                    confirm('撤下博客？', x.title, () =>
                      mutate(root + '/' + x.id + '/withdraw', 'POST'),
                    )
                  }
                />
              )}
            </Card>
          )
        }
        const d = form(x)
        return (
          <Card key={x.id} open={trash ? undefined : () => edit(x)}>
            <Label bold>{d.title || d.text.slice(0, 100) || '未命名'}</Label>
            {!!d.title && !!d.text && <Label>{d.text.slice(0, 120)}</Label>}
            <Label>
              {new Date(x.updated_at || x.created_at).toLocaleDateString()}
              {'images' in x
                ? ' · ' + x.images.length + ' 张图片'
                : 'assets' in x
                  ? ' · ' + x.assets.length + ' 个附件'
                  : ''}
            </Label>
            {material && d.type === 'link' && /^https?:\/\//i.test(d.text) && (
              <Button
                plain
                label="打开链接"
                onPress={() => void act(() => Linking.openURL(d.text))}
              />
            )}
            {trash ? (
              <Button
                plain
                label="恢复"
                onPress={() => mutate(root + '/' + x.id + '/restore', 'POST')}
              />
            ) : (
              <Button
                plain
                label="移入回收站"
                onPress={() =>
                  confirm('移入回收站？', d.title || d.text.slice(0, 50), () =>
                    mutate(root + '/' + x.id + '?permanent=false', 'DELETE'),
                  )
                }
              />
            )}
          </Card>
        )
      })}
      <Pager page={page} total={data?.pages ?? 0} set={setPage} />
      {draft && (
        <Sheet title={kind} busy={busy} close={() => set(undefined)}>
          {!moment && (
            <Field
              placeholder="标题"
              maxLength={300}
              value={draft.title}
              onChangeText={(title) => set({ ...draft, title })}
            />
          )}
          {material && !draft.id && (
            <Choices
              items={[
                ['text', '文本'],
                ['link', '链接'],
                ['file', '文件'],
                ['image', '图片'],
              ]}
              value={draft.type}
              onChange={(type) => set({ ...draft, type })}
            />
          )}
          <Field
            maxLength={moment ? 1000 : undefined}
            multiline
            textAlignVertical="top"
            style={{ minHeight: 170 }}
            placeholder={draft.type === 'link' ? '网址' : article ? 'Markdown 正文' : '内容'}
            value={draft.text}
            onChangeText={(text) => set({ ...draft, text })}
          />
          {(moment || article) && !!NativeModules.NestPhone && (
            <>
              {draft.id || draft.draftId ? (
                <Button
                  label={article ? '上传图片并插入正文' : '上传动态图片'}
                  disabled={busy}
                  plain
                  onPress={() =>
                    void act(async () => {
                      const file = await NativeModules.NestPhone.pick('image')
                      if (!file) return
                      const body = new FormData()
                      body.append('file', file)
                      const img = await api<MomentDraft['images'][number]>(
                        root + '/' + (draft.id ?? draft.draftId) + '/images',
                        'POST',
                        body,
                      )
                      if (article) set({ ...draft, text: draft.text + '\n\n![](' + img.url + ')' })
                      else if (draft.id) set({ ...draft, images: [...draft.images, img] })
                      else {
                        const current = await api<MomentDraft>('/moments/draft')
                        if (current.id !== draft.draftId) throw Error('草稿已变化，请重新打开')
                        set({ ...draft, images: current.images, draft: current.updated_at })
                      }
                    })
                  }
                />
              ) : (
                <Label>{moment ? '保存草稿后可上传图片' : '保存文章后可插入图片'}</Label>
              )}
            </>
          )}
          {!article && (
            <Field
              placeholder={moment ? '地点' : '备注'}
              value={draft.note}
              onChangeText={(note) => set({ ...draft, note })}
            />
          )}
          {material && draft.assets.map((a) => <Label key={a.file_id}>{a.name}</Label>)}
          {material && !!NativeModules.NestPhone && (
            <Button
              plain
              disabled={busy}
              label="上传附件到云端文件库"
              onPress={() =>
                void act(async () => {
                  const file = await NativeModules.NestPhone.pick(
                    draft.type === 'image' ? 'image' : 'file',
                  )
                  if (!file) return
                  const body = new FormData()
                  body.append('file', file)
                  const result = await api<{ id: string }>('/files', 'POST', body)
                  set({
                    ...draft,
                    assets: [...draft.assets, { file_id: result.id, name: file.name }],
                  })
                })
              }
            />
          )}
          {material && (
            <Choices
              value={draft.status}
              items={[
                ['pending', '待整理'],
                ['active', '使用中'],
                ['archived', '归档'],
              ]}
              onChange={(status) => set({ ...draft, status })}
            />
          )}
          {moment && (
            <>
              <Choices
                items={[
                  ['login_required', '登录可见'],
                  ['public', '公开'],
                ]}
                value={draft.visibility}
                onChange={(visibility) => set({ ...draft, visibility })}
              />
              <Label>随动态保留 {draft.images.length} 张图片</Label>
              {draft.images.map((i) => {
                const url = new URL(i.preview_url, session.base + '/')
                return url.origin === new URL(session.base).origin ? (
                  <Image
                    key={i.id}
                    style={{ height: 180 }}
                    resizeMode="contain"
                    source={{
                      uri: url.href,
                      headers: { Authorization: 'Bearer ' + session.token },
                    }}
                  />
                ) : null
              })}
              {!draft.id && (
                <Button
                  plain
                  disabled={busy}
                  label="保存云端草稿"
                  onPress={() => save(draft, true)}
                />
              )}
            </>
          )}
          <Button
            disabled={
              busy ||
              (article && !draft.title.trim()) ||
              (moment && !draft.text.trim() && !draft.images.length)
            }
            label={moment && !draft.id ? '发布动态' : '保存'}
            onPress={() =>
              moment
                ? confirm(
                    draft.visibility === 'public' ? '确认公开动态？' : '确认仅登录可见？',
                    draft.text.slice(0, 60),
                    () => save(draft),
                  )
                : save(draft)
            }
          />
        </Sheet>
      )}
    </Page>
  )
}
