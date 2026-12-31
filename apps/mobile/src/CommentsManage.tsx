// 评论管理：状态与来源筛选、搜索、分页、回复折叠、审核、删除、批量操作与详情。
import React, { useEffect, useRef, useState } from 'react'
import { Alert, Image, Linking, Pressable, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button, Field, styles as s } from './ui'
import { SearchFilterRow, SearchInput } from './searchFilter'
import { Choices, Label, Page, Pager, Sheet, confirm, useData } from './parts'
import {
  评论列表地址,
  评论状态文案,
  归一化评论统计,
  格式化时间,
  相对时间,
  生成评论线程,
  站点链接,
  type 评论排序字段,
  type 评论列表响应,
  type 评论记录,
  type 评论筛选状态,
  type 评论批量操作,
  type 评论状态值,
} from './moderation/shared'

export type CommentsManageProps = {
  /** 从全站搜索带入的关键词，变化时会重新搜索 */
  initialSearch?: string
  /** 待审核数量变化时通知外层，便于刷新入口角标 */
  onPendingChange?: (pending: number) => void
}

const 状态页签: Array<[评论筛选状态, string]> = [
  ['', '全部'],
  ['pending', '待审核'],
  ['approved', '已通过'],
  ['rejected', '已拒绝'],
  ['trash', '回收站'],
]

const 排序项: Array<[评论排序字段, string]> = [
  ['created_at', '评论时间'],
  ['like_count', '点赞数'],
  ['nickname', '评论者'],
  ['target_title', '目标页面'],
]

/** 评论者头像：有 Gravatar 时显示图片，加载失败或为空时用昵称首字兜底。 */
function 评论头像({ 记录, 尺寸 }: { 记录: 评论记录; 尺寸: number }) {
  const { colors: c } = useTheme()
  const [加载失败, set加载失败] = useState(false)
  const 首字 = (记录.nickname || '匿').trim().slice(0, 1) || '匿'
  if (记录.avatar && !加载失败) {
    return (
      <Image
        source={{ uri: 记录.avatar }}
        onError={() => set加载失败(true)}
        style={{ width: 尺寸, height: 尺寸, borderRadius: 尺寸 / 2, backgroundColor: c.border }}
      />
    )
  }
  return (
    <View
      style={{
        width: 尺寸,
        height: 尺寸,
        borderRadius: 尺寸 / 2,
        backgroundColor: c.border,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: c.text, fontSize: 尺寸 * 0.42 }}>{首字}</Text>
    </View>
  )
}

/** 评论管理页面，使用外层 Access 提供的当前登录会话。 */
export function CommentsManage({ initialSearch = '', onPendingChange }: CommentsManageProps) {
  const { colors: c } = useTheme()
  const [页, set页] = useState(1)
  const [状态, set状态] = useState<评论筛选状态>('')
  const [路径, set路径] = useState('')
  const [搜索输入, set搜索输入] = useState(initialSearch)
  const [搜索, set搜索] = useState(initialSearch.trim())
  const [排序字段, set排序字段] = useState<评论排序字段 | ''>('')
  const [排序方向, set排序方向] = useState<'asc' | 'desc'>('desc')
  const [多选, set多选] = useState(false)
  const [选中, set选中] = useState<string[]>([])
  const [展开回复, set展开回复] = useState<Record<string, boolean>>({})
  const [展开正文, set展开正文] = useState<Record<string, boolean>>({})
  const [详情, set详情] = useState<评论记录 | null>(null)
  const [回复目标, set回复目标] = useState<评论记录 | null>(null)
  const [回复内容, set回复内容] = useState('')
  const [提示, set提示] = useState('')
  const 长按 = useRef(false)

  // 全站搜索带入的新关键词：同步输入框并回到第一页。
  useEffect(() => {
    set搜索输入(initialSearch)
    set搜索(initialSearch.trim())
    set页(1)
    set多选(false)
    set选中([])
    set展开回复({})
    set提示('')
  }, [initialSearch])

  const 查询键 = JSON.stringify([页, 状态, 路径, 搜索, 排序字段, 排序方向])
  const source = useData(
    (api) =>
      api<评论列表响应>(
        评论列表地址({
          页码: 页,
          状态,
          路径,
          搜索,
          排序字段,
          排序方向,
        }),
      ),
    查询键,
  )
  const { data, loading, error, reload, api, act, busy, session } = source
  const 统计 = 归一化评论统计(data?.counts)
  const 条目 = data?.items ?? []
  const 线程 = 生成评论线程(条目)
  const 回收站 = 状态 === 'trash'
  const 总页数 = data?.pages ?? 0
  const 全部选中 = 条目.length > 0 && 条目.every((项) => 选中.includes(项.id))

  // 删除或筛选后页码越界时回退到最后一页，与云端管理页一致。
  useEffect(() => {
    if (!data) return
    if (页 > 1 && 页 > data.pages) set页(Math.max(1, data.pages))
  }, [data])

  // 每次完整刷新后退出多选，避免残留看不见的已选项。
  useEffect(() => {
    if (!data) return
    set多选(false)
    set选中([])
  }, [data])

  useEffect(() => {
    if (data) onPendingChange?.(统计.pending)
  }, [data])

  function 退出多选() {
    set多选(false)
    set选中([])
  }

  function 页签计数(值: 评论筛选状态) {
    if (值 === '') return 统计.total
    if (值 === 'pending') return 统计.pending
    if (值 === 'approved') return 统计.approved
    if (值 === 'rejected') return 统计.rejected
    return 统计.trash
  }

  function 切换状态(值: 评论筛选状态) {
    if (值 === 状态) return
    set状态(值)
    set页(1)
    set提示('')
    set展开回复({})
    退出多选()
  }

  function 切换路径(值: string) {
    set路径((旧) => (旧 === 值 ? '' : 值))
    set页(1)
    set提示('')
    set展开回复({})
    退出多选()
  }

  function 提交搜索() {
    const 词 = 搜索输入.trim()
    set页(1)
    set提示('')
    set展开回复({})
    退出多选()
    if (词 !== 搜索) set搜索(词)
    else if (页 === 1) reload()
  }

  function 清空搜索() {
    set搜索输入('')
    if (搜索) {
      set搜索('')
      set页(1)
      退出多选()
    }
  }

  function 切换排序(字段: 评论排序字段) {
    if (排序字段 !== 字段) {
      set排序字段(字段)
      set排序方向('asc')
    } else if (排序方向 === 'asc') {
      set排序方向('desc')
    } else {
      set排序字段('')
      set排序方向('desc')
    }
    set页(1)
    退出多选()
  }

  function 清除筛选() {
    if (!路径) return
    set路径('')
    set页(1)
    退出多选()
  }

  function 进入多选(项?: 评论记录) {
    if (回收站) return
    set多选(true)
    if (项 && !选中.includes(项.id)) set选中((旧) => [...旧, 项.id])
  }

  function 切换选中(id: string) {
    if (!选中.includes(id)) {
      set选中((旧) => [...旧, id])
      return
    }
    const 剩余 = 选中.filter((项) => 项 !== id)
    set选中(剩余)
    if (!剩余.length) set多选(false)
  }

  function 切换全选() {
    if (全部选中) set选中([])
    else set选中(条目.map((项) => 项.id))
  }

  function 打开页面(目标路径: string) {
    if (!目标路径) return
    void Linking.openURL(站点链接(session.base, 目标路径)).catch(() =>
      Alert.alert('无法打开页面', '请检查链接或稍后重试'),
    )
  }

  function 审核(项: 评论记录, 新状态: 评论状态值) {
    if (busy) return
    void act(async () => {
      await api('/comments/admin/' + encodeURIComponent(项.id), 'PATCH', { status: 新状态 })
      set提示(新状态 === 'approved' ? '评论已通过，前台可见' : '评论已拒绝，前台不可见')
      reload()
    })
  }

  function 删除(项: 评论记录, 永久: boolean) {
    confirm(
      永久 ? '彻底删除这条评论？' : '删除这条评论？',
      永久 ? '彻底删除后无法恢复。' : '删除后进入回收站，可随时恢复。',
      () =>
        void act(async () => {
          await api(
            '/comments/admin/' +
              encodeURIComponent(项.id) +
              '?permanent=' +
              (永久 ? 'true' : 'false'),
            'DELETE',
          )
          set提示(永久 ? '评论已彻底删除' : '评论已移入回收站')
          if (详情?.id === 项.id) set详情(null)
          reload()
        }),
    )
  }

  function 恢复(项: 评论记录) {
    if (busy) return
    void act(async () => {
      await api('/comments/admin/' + encodeURIComponent(项.id) + '/restore', 'POST')
      set提示('评论已恢复')
      reload()
    })
  }

  function 批量(操作: 评论批量操作) {
    if (!选中.length || busy) return
    const 执行 = () =>
      void act(async () => {
        const 结果 = await api<{ updated: number }>('/comments/admin/batch', 'POST', {
          ids: 选中,
          action: 操作,
        })
        const 文案 = 操作 === 'approve' ? '通过' : 操作 === 'reject' ? '拒绝' : '删除'
        set提示('已批量' + 文案 + ' ' + (结果?.updated ?? 0) + ' 条评论')
        退出多选()
        reload()
      })
    if (操作 === 'delete') confirm('批量删除选中的评论？', '删除后可在回收站恢复。', 执行)
    else 执行()
  }

  function 打开回复(项: 评论记录) {
    set回复目标(项)
    set回复内容('')
  }

  function 关闭回复() {
    if (busy) return
    set回复目标(null)
    set回复内容('')
  }

  function 提交回复() {
    const 内容 = 回复内容.trim()
    if (!内容) {
      Alert.alert('请输入回复内容')
      return
    }
    if (!回复目标 || busy) return
    void act(async () => {
      await api('/comments/admin/' + encodeURIComponent(回复目标.id) + '/reply', 'POST', {
        content: 内容,
      })
      set回复目标(null)
      set回复内容('')
      set提示('回复已发送')
      reload()
    })
  }

  function 评论卡片(项: 评论记录, 是回复: boolean) {
    const 已选 = 选中.includes(项.id)
    const 已展开 = !!展开正文[项.id]
    const 可展开 = 项.content.length > 80
    return (
      <Pressable
        key={项.id}
        delayLongPress={350}
        accessibilityRole={多选 ? 'checkbox' : 'button'}
        accessibilityState={多选 ? { checked: 已选 } : undefined}
        accessibilityLabel={(多选 ? (已选 ? '取消选择 ' : '选择 ') : '查看评论详情：') + 项.nickname}
        onPressIn={() => {
          长按.current = false
        }}
        onLongPress={() => {
          if (回收站) return
          长按.current = true
          进入多选(项)
        }}
        onPress={() => {
          if (长按.current) {
            长按.current = false
            return
          }
          if (多选) 切换选中(项.id)
          else set详情(项)
        }}
        style={({ pressed }) => [
          s.card,
          {
            backgroundColor: c.card,
            opacity: pressed ? 0.8 : 1,
            borderWidth: 已选 ? 1 : 0,
            borderColor: c.primary,
          },
        ]}
      >
        <View style={[s.row, { alignItems: 'flex-start' }]}>
          <评论头像 记录={项} 尺寸={是回复 ? 28 : 36} />
          <View style={{ flex: 1, gap: 2 }}>
            <View style={[s.row, { flexWrap: 'wrap', gap: 6 }]}>
              <Text style={{ color: c.text, fontWeight: '700', fontSize: 15 }}>
                {项.nickname || '匿名'}
              </Text>
              {项.is_admin && (
                <Text
                  style={{
                    color: c.primary,
                    borderWidth: 1,
                    borderColor: c.primary,
                    borderRadius: 6,
                    paddingHorizontal: 4,
                    fontSize: 11,
                    overflow: 'hidden',
                  }}
                >
                  站长
                </Text>
              )}
              {项.status === 'pending' && (
                <Text style={{ color: c.notification, fontSize: 11 }}>待审核</Text>
              )}
            </View>
            {!!项.email && (
              <Text numberOfLines={1} style={[s.small, { color: c.text }]}>
                {项.email}
              </Text>
            )}
          </View>
          <Text
            style={{
              color: 项.status === 'rejected' ? c.notification : c.primary,
              fontSize: 13,
            }}
          >
            {评论状态文案(项.status)}
          </Text>
        </View>

        {!!项.parent_id && (
          <Text style={[s.small, { color: c.text }]}>
            {'回复 @' + (项.reply_to_nickname || '已删除的评论')}
          </Text>
        )}

        <Pressable
          onPress={() => {
            if (多选) 切换选中(项.id)
            else set展开正文((旧) => ({ ...旧, [项.id]: !旧[项.id] }))
          }}
        >
          <Text
            style={{ color: c.text, fontSize: 15, lineHeight: 24 }}
            numberOfLines={已展开 ? undefined : 4}
          >
            {项.content}
          </Text>
        </Pressable>
        {可展开 && !多选 && (
          <Pressable
            accessibilityRole="button"
            onPress={() => set展开正文((旧) => ({ ...旧, [项.id]: !旧[项.id] }))}
          >
            <Text style={{ color: c.primary, fontSize: 13 }}>
              {已展开 ? '收起正文' : '展开全文'}
            </Text>
          </Pressable>
        )}

        <View style={{ gap: 2 }}>
          <Pressable accessibilityRole="link" onPress={() => 打开页面(项.target_path)}>
            <Text style={{ color: c.primary, fontSize: 14, fontWeight: '600' }}>
              {项.target_title?.trim() || '未命名页面'}
            </Text>
          </Pressable>
          <Text
            selectable
            numberOfLines={2}
            style={[s.small, { color: c.text }]}
          >
            {项.target_path}
          </Text>
        </View>

        <View style={[s.row, { flexWrap: 'wrap' }]}>
          <Label>{相对时间(项.created_at)}</Label>
          <Label>{'点赞 ' + 项.like_count}</Label>
          {项.is_deleted && <Label>已删除</Label>}
        </View>

        <View style={[s.row, { flexWrap: 'wrap', justifyContent: 'space-between' }]}>
          {回收站 ? (
            <>
              <Button plain label="恢复" disabled={busy} onPress={() => 恢复(项)} />
              <Button plain label="彻底删除" disabled={busy} onPress={() => 删除(项, true)} />
              <Button plain label="详情" onPress={() => set详情(项)} />
            </>
          ) : (
            <>
              <Button
                plain
                label="通过"
                disabled={busy || 项.status === 'approved'}
                onPress={() => 审核(项, 'approved')}
              />
              <Button
                plain
                label="拒绝"
                disabled={busy || 项.status === 'rejected'}
                onPress={() => 审核(项, 'rejected')}
              />
              <Button plain label="回复" disabled={busy} onPress={() => 打开回复(项)} />
              <Button plain label="删除" disabled={busy} onPress={() => 删除(项, false)} />
              <Button plain label="详情" onPress={() => set详情(项)} />
            </>
          )}
        </View>
      </Pressable>
    )
  }

  const 排序字段名 = 排序项.find(([值]) => 值 === 排序字段)?.[1] ?? ''
  const 筛选数 = (状态 ? 1 : 0) + (路径 ? 1 : 0) + (排序字段 ? 1 : 0)

  return (
    <>
      <Page source={source}>
        <SearchFilterRow
          filter={{
            count: 筛选数,
            children: (
              <>
                <Label bold>状态</Label>
                <Choices
                  items={状态页签.map(([值, 标签]) => [
                    值 || 'all',
                    标签 + ' ' + 页签计数(值),
                  ])}
                  value={状态 || 'all'}
                  onChange={(值) => 切换状态((值 === 'all' ? '' : 值) as 评论筛选状态)}
                />
                <Label bold>来源页面</Label>
                {统计.paths.length === 0 ? (
                  <Label>暂无可筛选页面</Label>
                ) : (
                  <View style={[s.row, { flexWrap: 'wrap' }]}>
                    {统计.paths.map((项) => {
                      const 被选 = 路径 === 项.path
                      return (
                        <Pressable
                          key={项.path}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: 被选 }}
                          accessibilityLabel={
                            (项.title?.trim() || 项.path) + '，' + 项.count + ' 条评论'
                          }
                          onPress={() => 切换路径(项.path)}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 6,
                            maxWidth: '100%',
                            paddingHorizontal: 12,
                            paddingVertical: 8,
                            borderRadius: 16,
                            backgroundColor: 被选 ? c.primary : c.background,
                          }}
                        >
                          <Text
                            numberOfLines={1}
                            style={{
                              color: 被选 ? c.background : c.text,
                              flexShrink: 1,
                            }}
                          >
                            {项.title?.trim() || 项.path}
                          </Text>
                          <Text
                            style={{
                              color: 被选 ? c.background : c.text,
                              opacity: 0.7,
                              fontSize: 12,
                            }}
                          >
                            {项.count}
                          </Text>
                        </Pressable>
                      )
                    })}
                  </View>
                )}
                <Label bold>排序</Label>
                <Choices
                  items={排序项.map(([值, 标签]) => [
                    值,
                    标签 + (排序字段 === 值 ? (排序方向 === 'asc' ? ' ↑' : ' ↓') : ''),
                  ])}
                  value={排序字段}
                  onChange={(值) => 切换排序(值 as 评论排序字段)}
                />
                <Label>
                  {排序字段
                    ? '当前排序：' + 排序字段名 + (排序方向 === 'asc' ? ' · 升序' : ' · 降序')
                    : '默认排序：评论时间 · 降序'}
                </Label>
                {!!排序字段 && (
                  <Button
                    plain
                    label="清除排序"
                    onPress={() => {
                      set排序字段('')
                      set排序方向('desc')
                      set页(1)
                    }}
                  />
                )}
                {筛选数 > 0 && <Button plain label="清除筛选" onPress={清除筛选} />}
              </>
            ),
          }}
        >
          <SearchInput
            placeholder="搜索昵称、内容或邮箱，回车确认"
            maxLength={200}
            value={搜索输入}
            onChangeText={(值) => {
              set搜索输入(值)
              if (!值.trim() && 搜索) {
                set搜索('')
                set页(1)
                退出多选()
              }
            }}
            onSubmit={提交搜索}
          />
        </SearchFilterRow>
        {!!搜索输入 && <Button plain label="清除搜索" onPress={清空搜索} />}
        {回收站 && (
          <Text style={[s.heading, { color: c.text }]}>评论回收站</Text>
        )}
        <Label>
          {data
            ? 回收站
              ? '共 ' + 统计.trash + ' 条已删除评论'
              : '共 ' + 统计.total + ' 条评论 · ' + 统计.pending + ' 条待审核'
            : '正在读取评论…'}
        </Label>
        {!回收站 && (
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            <Button
              plain
              label={多选 ? '退出多选' : '多选'}
              onPress={() => (多选 ? 退出多选() : 进入多选())}
            />
          </View>
        )}
        {!!提示 && <Label>{提示}</Label>}
        {多选 && !回收站 && (
          <View style={[s.card, { backgroundColor: c.card }]}>
            <Label bold>{'已选 ' + 选中.length + ' 项'}</Label>
            <Button
              plain
              label={全部选中 ? '取消全选当前页' : '全选当前页'}
              disabled={!条目.length}
              onPress={切换全选}
            />
            {选中.length > 0 && (
              <View style={[s.row, { flexWrap: 'wrap' }]}>
                <Button label="批量通过" disabled={busy} onPress={() => 批量('approve')} />
                <Button plain label="批量拒绝" disabled={busy} onPress={() => 批量('reject')} />
                <Button plain label="批量删除" disabled={busy} onPress={() => 批量('delete')} />
              </View>
            )}
            <Button plain label="退出多选" onPress={退出多选} />
            <Label>长按任意评论也可进入多选；全选包含本页已折叠的回复。</Label>
          </View>
        )}
        {!!error && <Button plain label="重新加载" onPress={reload} />}
        {loading && !data && <Label>正在读取评论…</Label>}
        {!loading && !error && data && 条目.length === 0 && (
          <Label>
            {回收站
              ? '回收站暂无评论'
              : 搜索 || 路径 || 状态
                ? '暂无符合条件的评论'
                : '暂无评论'}
          </Label>
        )}
        {线程.map((线程项) => {
          const 已展开 = !!展开回复[线程项.根评论.id]
          return (
            <View key={线程项.根评论.id} style={{ gap: 10 }}>
              {评论卡片(线程项.根评论, false)}
              {线程项.回复.length > 0 && (
                <Button
                  plain
                  label={(已展开 ? '收起 ' : '展开 ') + 线程项.回复.length + ' 条回复'}
                  onPress={() =>
                    set展开回复((旧) => ({
                      ...旧,
                      [线程项.根评论.id]: !旧[线程项.根评论.id],
                    }))
                  }
                />
              )}
              {已展开 &&
                线程项.回复.map((回复项) => (
                  <View
                    key={回复项.id}
                    style={{
                      marginLeft: 14,
                      paddingLeft: 10,
                      borderLeftWidth: 2,
                      borderLeftColor: c.border,
                    }}
                  >
                    {评论卡片(回复项, true)}
                  </View>
                ))}
            </View>
          )
        })}
        {条目.length > 0 && (
          <Label>
            {'本页共 ' +
              条目.length +
              ' 条评论' +
              (线程.some((项) => 项.回复.length > 0)
                ? '，回复已归入所属评论，点按「展开回复」查看。'
                : '。')}
          </Label>
        )}
        <Pager
          page={页}
          total={总页数}
          set={(下一页) => {
            set页(下一页)
            退出多选()
            set展开回复({})
          }}
        />
        {data && 总页数 > 0 && 页 >= 总页数 && 条目.length > 0 && (
          <Label>{'已显示全部 ' + data.total + ' 条匹配评论'}</Label>
        )}
      </Page>
      {详情 && (
        <Sheet title="评论详情" busy={false} close={() => set详情(null)}>
          <View style={[s.card, { backgroundColor: c.card }]}>
            <View style={[s.row, { alignItems: 'flex-start' }]}>
              <评论头像 记录={详情} 尺寸={36} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: c.text, fontWeight: '700', fontSize: 16 }}>
                  {详情.nickname || '匿名'}
                </Text>
                <Label>
                  {评论状态文案(详情.status)}
                  {详情.is_admin ? ' · 站长' : ''}
                  {详情.is_deleted ? ' · 已删除' : ''}
                </Label>
              </View>
            </View>
            {!!详情.parent_id && (
              <Label>{'回复 @' + (详情.reply_to_nickname || '已删除的评论')}</Label>
            )}
            <Text selectable style={{ color: c.text, fontSize: 16, lineHeight: 25 }}>
              {详情.content}
            </Text>
          </View>
          <View style={[s.card, { backgroundColor: c.card }]}>
            <Label>评论 ID：{详情.id}</Label>
            <Label>点赞：{详情.like_count}</Label>
            <Label>评论时间：{格式化时间(详情.created_at)}</Label>
            <Label>更新时间：{格式化时间(详情.updated_at)}</Label>
            {详情.is_deleted && <Label>删除时间：{格式化时间(详情.deleted_at)}</Label>}
            <Text selectable style={[s.small, { color: c.text }]}>
              {'邮箱：' + (详情.email || '—')}
            </Text>
            <Text selectable style={[s.small, { color: c.text }]}>
              {'IP：' + (详情.ip_address || '—')}
            </Text>
            <Text selectable style={[s.small, { color: c.text }]}>
              {'浏览器标识：' + (详情.user_agent || '—')}
            </Text>
            <Text selectable style={[s.small, { color: c.text }]}>
              {'目标标题：' + (详情.target_title?.trim() || '未命名页面')}
            </Text>
            <Text selectable style={[s.small, { color: c.text }]}>
              {'目标路径：' + 详情.target_path}
            </Text>
            {!!详情.parent_id && <Label>所属一级评论：{详情.parent_id}</Label>}
            {!!详情.reply_to_id && <Label>被回复评论：{详情.reply_to_id}</Label>}
          </View>
          <Button plain label="打开目标页面" onPress={() => 打开页面(详情.target_path)} />
          {!详情.is_deleted && (
            <Button
              label="回复这条评论"
              disabled={busy}
              onPress={() => {
                const 目标 = 详情
                set详情(null)
                set回复目标(目标)
                set回复内容('')
              }}
            />
          )}
        </Sheet>
      )}
      {回复目标 && (
        <Sheet
          title="回复评论"
          busy={busy}
          action={{
            label: busy ? '发送中…' : '发送',
            onPress: 提交回复,
            disabled: busy || !回复内容.trim(),
          }}
          close={关闭回复}
        >
          <Label>以站长身份回复，回复后直接显示在前台。</Label>
          <View style={[s.card, { backgroundColor: c.card }]}>
            <View style={[s.row, { flexWrap: 'wrap' }]}>
              <Text style={{ color: c.text, fontWeight: '700' }}>{回复目标.nickname}</Text>
              <Label>{相对时间(回复目标.created_at)}</Label>
            </View>
            <Text style={{ color: c.text }} numberOfLines={4}>
              {回复目标.content}
            </Text>
            <Label>{回复目标.target_title?.trim() || 回复目标.target_path}</Label>
          </View>
          <Field
            multiline
            maxLength={2000}
            placeholder="写下你要回复的内容…"
            value={回复内容}
            onChangeText={set回复内容}
            style={{ minHeight: 140, textAlignVertical: 'top' }}
          />
          <Label>{回复内容.length + ' / 2000'}</Label>
        </Sheet>
      )}
    </>
  )
}
