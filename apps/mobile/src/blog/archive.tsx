// 文章归档：按年月分组，点击进入文章详情。
import React, { useMemo } from 'react'
import { Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button, styles as s } from '../ui'
import { Card, Label, Page, useData } from '../parts'
import type { ArticleMetaRecord } from '../../../../packages/modules/文章/src/types'
import { articleDate, formatDate, timestamp } from './helpers'

export type ArchiveViewProps = {
  onBack: () => void
  onArticle: (slug: string) => void
}

type MonthGroup = { month: number; posts: ArticleMetaRecord[] }
type YearGroup = { year: number; count: number; months: MonthGroup[] }

function monthOf(date: string | null): { year: number; month: number } | null {
  if (!date) return null
  const parsed = new Date(date)
  if (!Number.isNaN(parsed.getTime())) {
    return { year: parsed.getFullYear(), month: parsed.getMonth() + 1 }
  }
  const match = /^(\d{4})-(\d{1,2})/.exec(date)
  if (match) return { year: Number(match[1]), month: Number(match[2]) }
  return null
}

export function ArchiveView({ onBack, onArticle }: ArchiveViewProps) {
  const { colors: c } = useTheme()
  const source = useData((api) => api<ArticleMetaRecord[]>('/articles/all-meta'), 'blog-archive')
  const { data } = source

  const groups = useMemo<YearGroup[]>(() => {
    const sorted = [...(data ?? [])].sort(
      (a, b) => timestamp(articleDate(b)) - timestamp(articleDate(a)),
    )
    const yearMap = new Map<number, Map<number, ArticleMetaRecord[]>>()
    for (const article of sorted) {
      const located = monthOf(articleDate(article))
      if (!located) continue
      let months = yearMap.get(located.year)
      if (!months) {
        months = new Map()
        yearMap.set(located.year, months)
      }
      const posts = months.get(located.month)
      if (posts) posts.push(article)
      else months.set(located.month, [article])
    }
    return Array.from(yearMap.entries())
      .sort((a, b) => b[0] - a[0])
      .map(([year, months]) => ({
        year,
        count: Array.from(months.values()).reduce((sum, list) => sum + list.length, 0),
        months: Array.from(months.entries())
          .sort((a, b) => b[0] - a[0])
          .map(([month, posts]) => ({ month, posts })),
      }))
  }, [data])

  return (
    <Page source={source}>
      <Button plain label="‹ 返回信息流" onPress={onBack} />
      <Text style={[s.heading, { color: c.text }]}>文章归档</Text>
      {data && <Label>共 {data.length} 篇文章</Label>}
      {data && groups.length === 0 && <Label>暂无文章</Label>}
      {groups.map((group) => (
        <View key={group.year} style={{ gap: 10 }}>
          <Text style={{ color: c.text, fontSize: 22, fontWeight: '700' }}>
            {group.year} 年 · {group.count} 篇
          </Text>
          {group.months.map((monthGroup) => (
            <View key={monthGroup.month} style={{ gap: 8 }}>
              <Label bold>{monthGroup.month} 月 · {monthGroup.posts.length} 篇</Label>
              {monthGroup.posts.map((article) => (
                <Card key={article.id} open={() => onArticle(article.slug)}>
                  <Label bold>{article.title}</Label>
                  <Label>
                    {formatDate(articleDate(article))} · {article.category?.name || '未分类'}
                    {article.tags.length
                      ? ' · ' + article.tags.map((tag) => '#' + tag.name).join(' ')
                      : ''}
                  </Label>
                </Card>
              ))}
            </View>
          ))}
        </View>
      ))}
    </Page>
  )
}