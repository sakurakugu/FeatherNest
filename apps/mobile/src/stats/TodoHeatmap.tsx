import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, ScrollView, Text, View, type ScrollViewInstance } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button } from '../ui'
import { Card, Label, useData } from '../parts'
import type { Todo } from '../cloud'
import type { CompletionHistoryResponse } from '../../../../packages/domain/src/todos/types'
import {
  buildHeatmapDays,
  buildHeatmapRange,
  buildMonthLabels,
  buildYearLabels,
  findTodayColumn,
  getHeatmapLevel,
  type HeatmapDay,
} from './heatmapModel'

const CELL = 15
const CELL_GAP = 3
const COLUMN_STEP = CELL + CELL_GAP
const YEAR_HEIGHT = 16
const YEAR_MARGIN = 4
const MONTH_HEIGHT = 16
const MONTH_MARGIN = 6
const HEADER_HEIGHT = YEAR_HEIGHT + YEAR_MARGIN + MONTH_HEIGHT + MONTH_MARGIN
const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日']

type HeatmapPalette = {
  emptyOdd: string
  emptyEven: string
  futureOdd: string
  futureEven: string
  levels: [string, string, string, string]
}

/** 与云端热力图相同的浅色与深色配色。 */
const LIGHT_PALETTE: HeatmapPalette = {
  emptyOdd: '#ebedf0',
  emptyEven: '#f3f4f6',
  futureOdd: '#d1d5db',
  futureEven: '#e5e7eb',
  levels: ['#9be9a8', '#40c463', '#30a14e', '#216e39'],
}
const DARK_PALETTE: HeatmapPalette = {
  emptyOdd: '#2d333b',
  emptyEven: '#1f2937',
  futureOdd: '#4b5563',
  futureEven: '#374151',
  levels: ['#1f6f4a', '#238636', '#2ea043', '#3fb950'],
}

function cellColor(day: HeatmapDay, level: number, palette: HeatmapPalette) {
  const evenMonth = (day.date.getMonth() + 1) % 2 === 0
  if (day.isFuture) return evenMonth ? palette.futureEven : palette.futureOdd
  if (day.completedCount <= 0) return evenMonth ? palette.emptyEven : palette.emptyOdd
  return palette.levels[Math.min(3, Math.max(0, level - 1))]
}

function scoreText(value: number) {
  return value.toFixed(2)
}

function countText(value: number) {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

function dayLabel(day: HeatmapDay) {
  if (day.completedCount <= 0) return day.dateKey + '，无完成记录'
  return (
    day.dateKey +
    '，热力得分 ' +
    scoreText(day.score) +
    '，完成次数 ' +
    day.completedCount +
    '，完成待办 ' +
    day.items.length
  )
}

function LegendSwatch({ a, b }: { a: string; b: string }) {
  return (
    <View
      style={{
        width: 12,
        height: 12,
        borderRadius: 2,
        overflow: 'hidden',
        flexDirection: 'row',
      }}
    >
      <View style={{ flex: 1, backgroundColor: a }} />
      <View style={{ flex: 1, backgroundColor: b }} />
    </View>
  )
}

/**
 * 待办完成热力图。
 * 完成次数、热力得分与明细来自完成历史接口（与云端热力图同一口径，含已删除待办的历史），
 * 已在统计页拉取的待办列表只用于判断历史里的待办今天是否仍然存在。
 */
export function TodoHeatmap({
  todos,
  refreshToken,
}: {
  todos: Todo[] | null
  refreshToken: string
}) {
  const { colors: c, dark } = useTheme()
  const [today] = useState(() => new Date())
  const range = useMemo(() => buildHeatmapRange(today), [today])
  const source = useData<CompletionHistoryResponse>(
    (api) =>
      api<CompletionHistoryResponse>(
        '/stats/todos/completion-history?start_date=' +
          range.startKey +
          '&end_date=' +
          range.endKey,
      ),
    'stats-todo-heatmap:' + range.startKey + ':' + range.endKey + ':' + refreshToken,
  )
  const history = source.data ?? null
  const days = useMemo(
    () => buildHeatmapDays(range, today, history),
    [range, today, history],
  )
  const weeksCount = Math.ceil(days.length / 7)
  const yearLabels = useMemo(() => buildYearLabels(days, weeksCount), [days, weeksCount])
  const monthLabels = useMemo(
    () => buildMonthLabels(days, weeksCount, range.start),
    [days, weeksCount, range.start],
  )
  const todayColumn = useMemo(() => findTodayColumn(days, today), [days, today])
  const maxScore = Math.max(1, history?.max_score ?? 0)
  const totalCompletedCount = history?.total_completed_count ?? 0
  const todoIds = useMemo(() => new Set((todos ?? []).map((todo) => todo.id)), [todos])
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null)
  const selectedDay = selectedDateKey
    ? days.find((day) => day.dateKey === selectedDateKey)
    : undefined
  const palette = dark ? DARK_PALETTE : LIGHT_PALETTE
  const hasHistory = history !== null
  const scroll = useRef<ScrollViewInstance>(null)
  const [viewportWidth, setViewportWidth] = useState(0)
  const showEmpty = hasHistory && totalCompletedCount === 0 && todos !== null && todos.length === 0

  // 与云端一致：数据就绪后把今天所在的周列滚动到可视区中间。
  useEffect(() => {
    if (viewportWidth <= 0) return
    const timer = setTimeout(() => {
      scroll.current?.scrollTo({
        x: Math.max(0, todayColumn * COLUMN_STEP - viewportWidth / 2 + CELL / 2),
        animated: false,
      })
    }, 100)
    return () => clearTimeout(timer)
  }, [viewportWidth, todayColumn, range.startKey, hasHistory])

  const legendItems = [
    { label: '无记录', a: palette.emptyOdd, b: palette.emptyEven },
    { label: '较少', a: palette.levels[0], b: palette.levels[0] },
    { label: '中等', a: palette.levels[1], b: palette.levels[1] },
    { label: '较多', a: palette.levels[2], b: palette.levels[3] },
    { label: '未来', a: palette.futureOdd, b: palette.futureEven },
  ]

  return (
    <Card>
      <Label bold>完成热力图</Label>
      <Label>按完成进度着色，同一待办单日最多记 1 分，已删除的记录都会保留</Label>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {legendItems.map((item) => (
          <View
            key={item.label}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
          >
            <LegendSwatch a={item.a} b={item.b} />
            <Text style={{ fontSize: 11, color: c.text, opacity: 0.7 }}>{item.label}</Text>
          </View>
        ))}
      </View>

      {source.loading && <Label>正在读取完成记录…</Label>}

      {!!source.error && (
        <>
          <Label>{source.error}</Label>
          <Button
            plain
            label="重新读取完成记录"
            disabled={source.loading || source.busy}
            onPress={source.reload}
          />
        </>
      )}

      {!source.loading && !source.error && history && (
        <>
          {todos === null && (
            <Label>
              待办明细加载失败，完成历史仍可查看；暂时无法确认历史里的待办是否仍然存在。
            </Label>
          )}

          {showEmpty ? (
            <Label>暂无待办或完成历史</Label>
          ) : (
            <>
              <Label>
                共完成 {countText(totalCompletedCount)} 次 · 热力总分{' '}
                {scoreText(history.total_score)} · 单日最高 {scoreText(history.max_score)}
              </Label>

              <View style={{ flexDirection: 'row', gap: 4, marginTop: 2 }}>
                <View style={{ width: 14, paddingTop: HEADER_HEIGHT, gap: CELL_GAP }}>
                  {WEEKDAYS.map((weekday) => (
                    <Text
                      key={weekday}
                      style={{
                        width: 14,
                        height: CELL,
                        lineHeight: CELL,
                        fontSize: 10,
                        textAlign: 'center',
                        color: c.text,
                        opacity: 0.55,
                      }}
                    >
                      {weekday}
                    </Text>
                  ))}
                </View>

                <ScrollView
                  ref={scroll}
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={{ flex: 1 }}
                  onLayout={(event) => setViewportWidth(event.nativeEvent.layout.width)}
                >
                  <View style={{ width: weeksCount * COLUMN_STEP }}>
                    <View style={{ height: YEAR_HEIGHT, marginBottom: YEAR_MARGIN }}>
                      {yearLabels.map((label) => (
                        <Text
                          key={label.key}
                          numberOfLines={1}
                          style={{
                            position: 'absolute',
                            left: (label.start - 1) * COLUMN_STEP,
                            width: label.span * COLUMN_STEP,
                            lineHeight: YEAR_HEIGHT,
                            fontSize: 11,
                            color: c.text,
                            opacity: 0.6,
                          }}
                        >
                          {label.label}
                        </Text>
                      ))}
                    </View>

                    <View style={{ height: MONTH_HEIGHT, marginBottom: MONTH_MARGIN }}>
                      {monthLabels.map((label) => (
                        <Text
                          key={label.key}
                          numberOfLines={1}
                          style={{
                            position: 'absolute',
                            left: (label.start - 1) * COLUMN_STEP,
                            width: label.span * COLUMN_STEP,
                            lineHeight: MONTH_HEIGHT,
                            fontSize: 11,
                            color: c.text,
                            opacity: label.isEven ? 0.5 : 0.65,
                          }}
                        >
                          {label.label}
                        </Text>
                      ))}
                    </View>

                    <View style={{ flexDirection: 'row', gap: CELL_GAP }}>
                      {Array.from({ length: weeksCount }, (_, weekIndex) => (
                        <View key={weekIndex} style={{ width: CELL, gap: CELL_GAP }}>
                          {Array.from({ length: 7 }, (_, weekdayIndex) => {
                            const day = days[weekIndex * 7 + weekdayIndex]
                            if (!day) {
                              return (
                                <View
                                  key={weekdayIndex}
                                  style={{ width: CELL, height: CELL }}
                                />
                              )
                            }
                            const level = getHeatmapLevel(day, maxScore)
                            const selected = day.dateKey === selectedDateKey
                            return (
                              <Pressable
                                key={day.dateKey}
                                accessibilityRole={day.completedCount > 0 ? 'button' : undefined}
                                accessibilityState={{
                                  selected,
                                  disabled: day.completedCount <= 0,
                                }}
                                accessibilityLabel={dayLabel(day)}
                                disabled={day.completedCount <= 0}
                                onPress={() => setSelectedDateKey(day.dateKey)}
                                hitSlop={3}
                                style={{
                                  width: CELL,
                                  height: CELL,
                                  borderRadius: 3,
                                  backgroundColor: cellColor(day, level, palette),
                                  borderWidth: day.isToday || selected ? 2 : 0,
                                  borderColor: day.isToday
                                    ? c.primary
                                    : selected
                                      ? c.text
                                      : 'transparent',
                                }}
                              />
                            )
                          })}
                        </View>
                      ))}
                    </View>
                  </View>
                </ScrollView>
              </View>

              <Label>左右滑动查看 · 点按有完成记录的格子查看当天明细</Label>

              {selectedDay && selectedDay.completedCount > 0 && (
                <View
                  style={{
                    gap: 8,
                    paddingTop: 10,
                    borderTopWidth: 1,
                    borderTopColor: c.border,
                  }}
                >
                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <Label bold>{selectedDay.dateKey} 完成记录</Label>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setSelectedDateKey(null)}
                      hitSlop={8}
                    >
                      <Text style={{ color: c.primary, fontSize: 13 }}>关闭</Text>
                    </Pressable>
                  </View>
                  <Label>
                    热力得分 {scoreText(selectedDay.score)} · 完成次数{' '}
                    {selectedDay.completedCount} · 完成待办 {selectedDay.items.length}
                  </Label>
                  {selectedDay.items.map((item, index) => (
                    <View
                      key={item.todo_id + ':' + index}
                      style={{
                        backgroundColor: c.background,
                        borderRadius: 12,
                        padding: 12,
                        gap: 4,
                      }}
                    >
                      <Text style={{ color: c.text, fontSize: 14, fontWeight: '600' }}>
                        {item.title}
                      </Text>
                      <Label>
                        完成 {item.completed_count} 次 · 热力贡献{' '}
                        {Math.round(item.normalized_score * 100)}%
                      </Label>
                      <Label>
                        {todoIds.has(item.todo_id) ? '当前仍存在' : '仅历史记录'}
                      </Label>
                    </View>
                  ))}
                </View>
              )}
            </>
          )}

          <Button
            plain
            label="刷新完成记录"
            disabled={source.loading || source.busy}
            onPress={source.reload}
          />
        </>
      )}
    </Card>
  )
}
