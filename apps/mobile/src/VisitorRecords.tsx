// 访问记录：按访客聚合的访问列表，支持关键词搜索、排序、升降序与分页。
import React, { useEffect, useState } from 'react'
import { Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button, Field, styles as s } from './ui'
import { SearchFilterRow, SearchInput } from './searchFilter'
import { Card, Choices, Label, Page, Pager, Sheet, useData } from './parts'
import {
  访客列表地址,
  格式化时间,
  格式化数字,
  解析浏览器,
  type 访客记录,
  type 访客列表响应,
  type 访客排序字段,
} from './moderation/shared'

const 排序选项: Array<[访客排序字段, string]> = [
  ['last_visited_at', '最近访问'],
  ['visit_count', '访问次数'],
  ['first_visited_at', '首次访问'],
]

/** 访问记录页面：云端只提供按 IP、浏览器标识与路径聚合后的查询接口。 */
export function VisitorRecords() {
  const { colors: c } = useTheme()
  const [页, set页] = useState(1)
  const [搜索输入, set搜索输入] = useState('')
  const [搜索, set搜索] = useState('')
  const [排序字段, set排序字段] = useState<访客排序字段>('last_visited_at')
  const [排序方向, set排序方向] = useState<'asc' | 'desc'>('desc')
  const [详情, set详情] = useState<访客记录 | null>(null)

  const 查询键 = JSON.stringify([页, 搜索, 排序字段, 排序方向])
  const source = useData(
    (api) =>
      api<访客列表响应>(
        访客列表地址({ 页码: 页, 关键词: 搜索, 排序字段, 排序方向 }),
      ),
    查询键,
  )
  const { data, loading, error, reload } = source
  const 列表 = data?.items ?? []
  const 总页数 = data?.pages ?? 0
  const 排序标签 = 排序选项.find(([值]) => 值 === 排序字段)?.[1] ?? '最近访问'
  const 筛选数 =
    (排序字段 !== 'last_visited_at' ? 1 : 0) + (排序方向 !== 'desc' ? 1 : 0)

  // 筛选或清理后页码越界时回退到最后一页。
  useEffect(() => {
    if (!data) return
    if (页 > 1 && 页 > data.pages) set页(Math.max(1, data.pages))
  }, [data])

  function 提交搜索() {
    const 词 = 搜索输入.trim()
    set页(1)
    if (词 !== 搜索) set搜索(词)
    else if (页 === 1) reload()
  }

  function 清空搜索() {
    set搜索输入('')
    if (搜索) {
      set搜索('')
      set页(1)
    }
  }

  function 换排序字段(值: 访客排序字段) {
    set排序字段(值)
    set页(1)
  }

  function 切换排序方向() {
    set排序方向((旧) => (旧 === 'asc' ? 'desc' : 'asc'))
    set页(1)
  }

  return (
    <>
      <Page source={source}>
        <SearchFilterRow
          filter={{
            count: 筛选数,
            children: (
              <>
                <Label bold>排序</Label>
                <Choices
                  items={排序选项}
                  value={排序字段}
                  onChange={(值) => 换排序字段(值 as 访客排序字段)}
                />
                <Button
                  plain
                  label={
                    '当前按「' +
                    排序标签 +
                    '」' +
                    (排序方向 === 'asc' ? '升序' : '降序') +
                    '排列，点按切换方向'
                  }
                  onPress={切换排序方向}
                />
              </>
            ),
          }}
        >
          <SearchInput
            placeholder="搜索 IP、设备标识或路径，回车确认"
            maxLength={100}
            value={搜索输入}
            onChangeText={(值) => {
              set搜索输入(值)
              if (!值.trim() && 搜索) {
                set搜索('')
                set页(1)
              }
            }}
            onSubmit={提交搜索}
          />
        </SearchFilterRow>
        {!!搜索输入 && <Button plain label="清除搜索" onPress={清空搜索} />}
        <Label>
          {data
            ? '共 ' +
              格式化数字(data.total) +
              ' 条记录 · 累计 ' +
              格式化数字(data.total_visits) +
              ' 次访问 · ' +
              格式化数字(data.unique_visitors) +
              ' 个独立访客'
            : '正在读取访问记录…'}
        </Label>
        {!!error && <Button plain label="重新加载" onPress={reload} />}
        {loading && !data && <Label>正在读取访问记录…</Label>}
        {!loading && !error && data && 列表.length === 0 && (
          <Label>
            {搜索
              ? '没有匹配的访问记录，换个关键字试试'
              : '还没有访客访问记录，访客打开博客页面后就会开始记录'}
          </Label>
        )}
        {列表.map((记录) => (
          <Card key={记录.id} open={() => set详情(记录)}>
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <Text
                selectable
                style={{ color: c.text, fontWeight: '700', fontSize: 16, flex: 1 }}
              >
                {记录.ip || '未知 IP'}
              </Text>
              <Text style={{ color: c.primary, fontWeight: '600' }}>
                {'访问 ' + 格式化数字(记录.visit_count) + ' 次'}
              </Text>
            </View>
            <Text selectable numberOfLines={2} style={{ color: c.text }}>
              {记录.path || '/'}
            </Text>
            <Label>{'浏览器：' + 解析浏览器(记录.user_agent)}</Label>
            <Text numberOfLines={2} style={[s.small, { color: c.text }]}>
              {记录.user_agent || '未知设备'}
            </Text>
            <Label>
              {'最近 ' +
                格式化时间(记录.last_visited_at, true).slice(0, 16) +
                ' · 首次 ' +
                格式化时间(记录.first_visited_at, true).slice(0, 16)}
            </Label>
            <Button plain label="查看详情" onPress={() => set详情(记录)} />
          </Card>
        ))}
        <Pager
          page={页}
          total={总页数}
          set={(下一页) => {
            set页(下一页)
            set详情(null)
          }}
        />
        {data && 总页数 > 0 && 页 >= 总页数 && 列表.length > 0 && (
          <Label>{'已显示全部 ' + 格式化数字(data.total) + ' 条访问记录'}</Label>
        )}
        <Label>同一 IP、浏览器标识与路径会合并为一条记录，并累计访问次数。</Label>
      </Page>
      {详情 && (
        <Sheet title="访问详情" busy={false} close={() => set详情(null)}>
          <View style={[s.card, { backgroundColor: c.card }]}>
            <Label bold>{解析浏览器(详情.user_agent)}</Label>
            <Label>{'访问次数：' + 格式化数字(详情.visit_count)}</Label>
            <Label>{'首次访问：' + 格式化时间(详情.first_visited_at, true)}</Label>
            <Label>{'最近访问：' + 格式化时间(详情.last_visited_at, true)}</Label>
          </View>
          <View style={[s.card, { backgroundColor: c.card }]}>
            <Text selectable style={[s.small, { color: c.text }]}>
              {'IP：' + (详情.ip || '—')}
            </Text>
            <Text selectable style={[s.small, { color: c.text }]}>
              {'访问路径：' + (详情.path || '—')}
            </Text>
            <Text selectable style={[s.small, { color: c.text }]}>
              {'浏览器标识：' + (详情.user_agent || '未知设备')}
            </Text>
            <Text selectable style={[s.small, { color: c.text }]}>
              {'记录 ID：' + 详情.id}
            </Text>
          </View>
          <Label>同一 IP、浏览器标识与访问路径会合并为一条记录，并累计访问次数与首次、最近访问时间。</Label>
        </Sheet>
      )}
    </>
  )
}
