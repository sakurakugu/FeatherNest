import React, { useRef, useState } from 'react'
import { ScrollView, Text, View, type ScrollViewInstance } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { useHeaderRefresh } from './headerRefresh'
import { Card, Label, Page, useData } from './parts'
import type { Todo } from './cloud'
import type {
  BlogStats,
  DashboardStats,
  RecentViewItem,
} from '../../../packages/domain/src/system/types'
import { SystemStatusPanel } from './stats/SystemStatusPanel'
import { TodoHeatmap } from './stats/TodoHeatmap'

type StatsData = {
  dashboard: DashboardStats
  blog: BlogStats | null
  todos: Todo[] | null
  updatedAt: string
}

const CHART_HEIGHT = 150

function pad(value: number) {
  return String(value).padStart(2, '0')
}
function formatNumber(value: number) {
  const rounded = Number.isFinite(value) ? Math.round(value) : 0
  const sign = rounded < 0 ? '-' : ''
  const body = String(Math.abs(rounded))
  return sign + body.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}
function formatMoney(value: number) {
  const sign = value < 0 ? '-' : ''
  const abs = Math.abs(value)
  return sign + '¥' + formatNumber(Math.floor(abs / 100)) + '.' + String(abs % 100).padStart(2, '0')
}
function formatTime(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return (
    date.getFullYear() +
    '-' +
    pad(date.getMonth() + 1) +
    '-' +
    pad(date.getDate()) +
    ' ' +
    pad(date.getHours()) +
    ':' +
    pad(date.getMinutes()) +
    ':' +
    pad(date.getSeconds())
  )
}
function formatDate(value: string | null) {
  if (!value) return '暂无'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
}
/** 取本地时区下的日期键，用于比较待办到期日。 */
function localDateKey(value: string | null | undefined) {
  if (!value) return ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
}

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  const { colors: c } = useTheme()
  return (
    <View
      style={{
        flexGrow: 1,
        flexBasis: 130,
        backgroundColor: c.background,
        borderRadius: 14,
        padding: 12,
        gap: 3,
      }}
    >
      <Text style={{ fontSize: 12, color: c.text, opacity: 0.65 }}>{label}</Text>
      <Text style={{ fontSize: 20, fontWeight: '700', color: c.text }}>{value}</Text>
      {!!hint && <Text style={{ fontSize: 11, color: c.text, opacity: 0.55 }}>{hint}</Text>}
    </View>
  )
}

/** 用横向滚动条与 View 柱形展示最近 365 天的文章访问趋势。 */
function TrendChart({ views }: { views: RecentViewItem[] }) {
  const { colors: c } = useTheme()
  const scroll = useRef<ScrollViewInstance>(null)
  const total = views.reduce((sum, item) => sum + item.count, 0)
  const maxCount = Math.max(0, ...views.map((item) => item.count))
  const average = views.length > 0 ? Math.round(total / views.length) : 0
  const top = Math.max(1, maxCount)

  return (
    <Card>
      <Label bold>最近 365 天文章访问趋势</Label>
      <Label>
        合计 {formatNumber(total)} 次 · 日均 {formatNumber(average)} 次
      </Label>
      {total <= 0 ? (
        <Label>近 365 天还没有文章访问记录，打开博客文章后就会开始统计。</Label>
      ) : (
        <>
          <Label>左右滑动查看 · 峰值 {formatNumber(maxCount)} 次</Label>
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
            <View style={{ height: CHART_HEIGHT, justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 10, color: c.text, opacity: 0.6 }}>
                {formatNumber(top)}
              </Text>
              <Text style={{ fontSize: 10, color: c.text, opacity: 0.6 }}>
                {formatNumber(Math.round(top / 2))}
              </Text>
              <Text style={{ fontSize: 10, color: c.text, opacity: 0.6 }}>0</Text>
            </View>
            <ScrollView
              ref={scroll}
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ flex: 1 }}
              onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
            >
              <View
                style={{
                  height: CHART_HEIGHT,
                  flexDirection: 'row',
                  alignItems: 'flex-end',
                  gap: 3,
                }}
              >
                {views.map((item, index) => {
                  const height =
                    item.count > 0
                      ? Math.max(2, Math.round((item.count / top) * (CHART_HEIGHT - 2)))
                      : 2
                  const latest = index === views.length - 1
                  return (
                    <View
                      key={item.date}
                      accessibilityLabel={item.date + '，访问 ' + item.count + ' 次'}
                      style={{
                        width: 6,
                        height,
                        borderTopLeftRadius: 2,
                        borderTopRightRadius: 2,
                        backgroundColor: item.count > 0 ? c.primary : c.border,
                        opacity: item.count > 0 ? (latest ? 1 : 0.72) : 0.9,
                      }}
                    />
                  )
                })}
              </View>
            </ScrollView>
          </View>
          <Label>
            {views[0]?.date} 至 {views[views.length - 1]?.date}
          </Label>
        </>
      )}
    </Card>
  )
}

export function Stats() {
  const source = useData(async (api) => {
    // 博客、待办失败不阻塞仪表盘；只有仪表盘失败时整页报错。
    const [dashboard, blog, todos] = await Promise.allSettled([
      api<DashboardStats>('/stats/dashboard'),
      api<BlogStats>('/stats/blog'),
      api<Todo[]>('/todos?is_deleted=false'),
    ])
    if (dashboard.status === 'rejected') throw dashboard.reason
    return {
      dashboard: dashboard.value,
      blog: blog.status === 'fulfilled' ? blog.value : null,
      todos: todos.status === 'fulfilled' ? todos.value : null,
      updatedAt: new Date().toISOString(),
    } satisfies StatsData
  }, 'stats-dashboard')
  const { data, reload } = source
  const [refreshSignal, setRefreshSignal] = useState(0)
  // 刷新统计时同时通知系统状态面板静默刷新，与云端统计页的刷新行为一致。
  const refreshAll = () => {
    reload()
    setRefreshSignal((value) => value + 1)
  }
  useHeaderRefresh(source.loading, refreshAll)
  const d = data?.dashboard
  const blog = data?.blog ?? null
  const todos = data?.todos ?? null

  const recent = d?.recent_views ?? []
  const recent7 = recent.slice(-7).reduce((sum, item) => sum + item.count, 0)
  const averageWords =
    d && d.total_articles > 0
      ? Math.round((blog?.total_words ?? 0) / d.total_articles)
      : 0

  const activeTodos = todos ? todos.filter((item) => !item.is_deleted) : null
  const inProgress = activeTodos ? activeTodos.filter((item) => item.status === 'todo').length : 0
  const done = activeTodos ? activeTodos.filter((item) => item.status === 'done').length : 0
  const todayKey = localDateKey(new Date().toISOString())
  const overdue = activeTodos
    ? activeTodos.filter((item) => {
        const due = localDateKey(item.end_date)
        return item.status === 'todo' && !!due && due < todayKey
      }).length
    : 0
  const dueToday = activeTodos
    ? activeTodos.filter(
        (item) => item.status === 'todo' && localDateKey(item.end_date) === todayKey,
      ).length
    : 0

  const now = new Date()
  const monthLabel = now.getFullYear() + ' 年 ' + (now.getMonth() + 1) + ' 月'

  return (
    <Page source={{ loading: source.loading, error: source.error, reload: refreshAll }}>
      {source.loading && !data && <Label>正在加载统计数据…</Label>}
      {data && d && (
        <>
          <Label>数据更新于 {formatTime(data.updatedAt)}</Label>

          <Card>
            <Label bold>内容</Label>
            {blog === null && (
              <Label>博客统计加载失败，分类、标签与字数暂时无法显示</Label>
            )}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Metric label="已发布文章" value={formatNumber(d.total_articles)} />
              <Metric label="文章浏览量" value={formatNumber(d.total_views)} />
              <Metric label="近 7 天访问" value={formatNumber(recent7)} />
              <Metric
                label="文章分类"
                value={blog === null ? '—' : formatNumber(blog.total_categories)}
              />
              <Metric
                label="文章标签"
                value={blog === null ? '—' : formatNumber(blog.total_tags)}
              />
              <Metric
                label="文章总字数"
                value={blog === null ? '—' : formatNumber(blog.total_words)}
              />
              <Metric
                label="文章平均字数"
                value={blog === null ? '—' : formatNumber(averageWords)}
              />
            </View>
            <Label>最近发布：{formatDate(blog?.last_published_at ?? null)}</Label>
          </Card>

          <Card>
            <Label bold>待办</Label>
            {todos === null && (
              <Label>待办明细加载失败，进行中与已完成数量暂时无法显示</Label>
            )}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Metric
                label="待办总数"
                value={formatNumber(d.total_todos)}
                hint={
                  todos === null
                    ? undefined
                    : '逾期 ' + formatNumber(overdue) + ' 项 · 今日到期 ' + formatNumber(dueToday) + ' 项'
                }
              />
              <Metric
                label="进行中"
                value={todos === null ? '—' : formatNumber(inProgress)}
              />
              <Metric label="已完成" value={todos === null ? '—' : formatNumber(done)} />
            </View>
          </Card>

          <Card>
            <Label bold>财务 · {monthLabel}</Label>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Metric
                label="本月结余"
                value={formatMoney(d.current_month_bill_net_cent)}
              />
              <Metric
                label="本月收入"
                value={formatMoney(d.current_month_bill_income_cent)}
              />
              <Metric
                label="本月支出"
                value={formatMoney(d.current_month_bill_expense_cent)}
              />
              <Metric
                label="本月记录数"
                value={formatNumber(d.current_month_bill_record_count)}
              />
            </View>
          </Card>

          <TrendChart views={recent} />

          <TodoHeatmap todos={activeTodos} refreshToken={data.updatedAt} />

          <Label>下拉页面或点按标题栏右上角刷新可重新获取统计与系统状态。</Label>
        </>
      )}

      <SystemStatusPanel key="stats-system-status" refreshSignal={refreshSignal} />
    </Page>
  )
}
