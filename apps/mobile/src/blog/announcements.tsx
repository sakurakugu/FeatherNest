// 首页公告轮播栏与公告列表页。
import React, { useEffect, useState } from 'react'
import { Keyboard, Pressable, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { Button, styles as s } from '../ui'
import { SearchInput } from '../searchFilter'
import { Card, Label, Page } from '../parts'
import type { AnnouncementRecord } from '../../../../packages/domain/src/system/types'
import { formatDate, formatDateTime, type LoadSource } from './helpers'

const CLOSED_KEY = 'blogClosedAnnouncements'

export type AnnouncementCarouselProps = {
  items: AnnouncementRecord[]
  loading: boolean
}

export function AnnouncementCarousel({ items, loading }: AnnouncementCarouselProps) {
  const { colors: c } = useTheme()
  const [closed, setClosed] = useState<string[] | null>(null)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})

  useEffect(() => {
    let alive = true
    AsyncStorage.getItem(CLOSED_KEY)
      .then((raw) => {
        if (!alive) return
        try {
          const parsed = JSON.parse(raw || '[]')
          setClosed(Array.isArray(parsed) ? parsed.map(String) : [])
        } catch {
          setClosed([])
        }
      })
      .catch(() => {
        if (alive) setClosed([])
      })
    return () => {
      alive = false
    }
  }, [])

  function dismiss(id: string) {
    setClosed((prev) => {
      const list = prev ?? []
      if (list.includes(id)) return list
      const next = [...list, id]
      void AsyncStorage.setItem(CLOSED_KEY, JSON.stringify(next)).catch(() => undefined)
      return next
    })
  }

  if (closed === null) return null
  const visible = items
    .filter((item) => !closed.includes(String(item.id)))
    .slice(0, 3)

  if (visible.length === 0) {
    if (!loading) return null
    return (
      <View style={[s.card, { backgroundColor: c.card }]}>
        <Label>公告加载中…</Label>
      </View>
    )
  }

  return (
    <View style={[s.card, { backgroundColor: c.card }]}>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Text style={{ color: c.text, fontSize: 16, fontWeight: '700' }}>公告</Text>
        <Label>{items.length} 条</Label>
      </View>
      {visible.map((item) => {
        const hasContent = item.content.trim().length > 0
        const isOpen = !!expanded[item.id]
        return (
          <View key={item.id} style={{ gap: 4 }}>
            <Pressable
              onPress={() => hasContent && setExpanded((prev) => ({ ...prev, [item.id]: !prev[item.id] }))}
            >
              <Text style={{ color: c.text, fontSize: 15, fontWeight: '600', lineHeight: 21 }}>
                {item.title}
              </Text>
              <Label>{formatDate(item.created_at)}{hasContent ? (isOpen ? ' · 点击收起' : ' · 点击展开') : ''}</Label>
            </Pressable>
            {hasContent && isOpen && (
              <Text style={{ color: c.text, fontSize: 14, lineHeight: 21 }}>{item.content}</Text>
            )}
            {(isOpen || !hasContent) && (
              <View style={{ alignSelf: 'flex-start' }}>
                <Button compact plain label="不再显示" onPress={() => dismiss(String(item.id))} />
              </View>
            )}
          </View>
        )
      })}
    </View>
  )
}

export type AnnouncementsViewProps = {
  items: AnnouncementRecord[]
  source: LoadSource
  onBack: () => void
  initialSearch?: string
}

export function AnnouncementsView({
  items,
  source,
  onBack,
  initialSearch = '',
}: AnnouncementsViewProps) {
  const { colors: c } = useTheme()
  const [query, setQuery] = useState(initialSearch)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const keyword = query.trim().toLowerCase()
  const filtered = keyword
    ? items.filter((item) => (item.title + ' ' + item.content).toLowerCase().includes(keyword))
    : items

  return (
    <Page source={source}>
      <View style={[s.row, { alignItems: 'center' }]}>
        <Button plain label="‹ 返回" onPress={onBack} />
        <SearchInput
          placeholder="搜索公告，输入关键词"
          value={query}
          onChangeText={setQuery}
          onSubmit={() => Keyboard.dismiss()}
        />
      </View>
      <Text style={[s.heading, { color: c.text }]}>公告</Text>
      {!source.loading && filtered.length === 0 && (
        <Label>{keyword ? '没有找到相关公告' : '暂无通知'}</Label>
      )}
      {filtered.map((item) => {
        const isOpen = !!expanded[item.id]
        return (
          <Card
            key={item.id}
            open={() => setExpanded((prev) => ({ ...prev, [item.id]: !prev[item.id] }))}
          >
            <Label bold>{item.title}</Label>
            <Label>{formatDateTime(item.created_at)}</Label>
            {isOpen ? (
              <Text style={{ color: c.text, fontSize: 14, lineHeight: 22 }}>{item.content}</Text>
            ) : (
              <Label>点击展开公告内容</Label>
            )}
          </Card>
        )
      })}
    </Page>
  )
}