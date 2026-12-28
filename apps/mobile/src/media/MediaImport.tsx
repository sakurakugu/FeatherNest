import React, { useEffect, useState } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { Alert, Pressable, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button, Field, styles as s } from '../ui'
import { Choices, Label, Pager, Sheet, useService } from '../parts'
import {
  MEDIA_TYPE_LABEL,
  mediaStatusLabel,
  MediaImage,
  openHttpUrl,
} from './shared'
import type {
  ExternalImportCandidate,
  ExternalImportCommitItem,
  ExternalImportCommitResult,
  ExternalImportSyncResult,
} from '../../../../packages/modules/文娱/src/types'

const UID_KEY = 'feathernest:media-import:bilibili-uid'
const NEW_TARGET = '__new__'
const PAGE_SIZE = 12

const FIELD_LABELS: Record<string, string> = {
  original_title: '原名',
  creator: '创作者',
  summary: '简介',
  release_date: '发行日期',
  genres: '分类',
  tags: '标签',
  cover: '封面',
}

type ImportStage = 'source' | 'bilibili' | 'done'

function keyOf(candidate: { provider: string; external_id: string }) {
  return candidate.provider + ':' + candidate.external_id
}

function fieldUpdateText(fields: string[]) {
  if (fields.length === 0) return '已关联来源，没有需要补全的字段'
  return '已补全：' + fields.map((field) => FIELD_LABELS[field] || field).join('、')
}

function SummaryTile({ label, value, hint }: { label: string; value: number; hint: string }) {
  const { colors: c } = useTheme()
  return (
    <View
      style={{
        flexGrow: 1,
        flexBasis: 120,
        backgroundColor: c.background,
        borderRadius: 14,
        padding: 12,
        gap: 2,
      }}
    >
      <Text style={{ fontSize: 12, color: c.text, opacity: 0.65 }}>{label}</Text>
      <Text style={{ fontSize: 22, fontWeight: '700', color: c.text }}>{String(value)}</Text>
      <Text style={{ fontSize: 11, color: c.text, opacity: 0.55 }}>{hint}</Text>
    </View>
  )
}

function CheckPill({
  label,
  checked,
  onChange,
  disabled = false,
}: {
  label: string
  checked: boolean
  onChange: (value: boolean) => void
  disabled?: boolean
}) {
  const { colors: c } = useTheme()
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      disabled={disabled}
      onPress={() => onChange(!checked)}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 16,
        backgroundColor: checked ? c.primary : c.card,
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <Text style={{ color: checked ? c.background : c.text, fontSize: 15 }}>
        {checked ? '☑' : '☐'}
      </Text>
      <Text style={{ color: checked ? c.background : c.text, fontSize: 15 }}>{label}</Text>
    </Pressable>
  )
}

export type MediaImportProps = {
  onClose: () => void
  /** 导入完成后通知外层刷新列表。 */
  onImported: () => void
}

/** 导入外部作品：目前支持按 B站公开 UID 同步追番与追剧，审阅后确认导入。 */
export function MediaImport({ onClose, onImported }: MediaImportProps) {
  const { colors: c } = useTheme()
  const { api, act, busy } = useService()
  const [stage, setStage] = useState<ImportStage>('source')
  const [uid, setUid] = useState('')
  const [includeAnime, setIncludeAnime] = useState(true)
  const [includeDrama, setIncludeDrama] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [syncResult, setSyncResult] = useState<ExternalImportSyncResult | null>(null)
  const [keyword, setKeyword] = useState('')
  const [page, setPage] = useState(1)
  const [checked, setChecked] = useState<Record<string, boolean>>({})
  const [mergeTargets, setMergeTargets] = useState<Record<string, string>>({})
  const [showMerged, setShowMerged] = useState(false)
  const [committing, setCommitting] = useState(false)
  const [commitResult, setCommitResult] = useState<ExternalImportCommitResult | null>(null)

  useEffect(() => {
    let active = true
    void AsyncStorage.getItem(UID_KEY)
      .then((value) => {
        if (active && value) setUid((prev) => prev || value)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  const reviewItems: ExternalImportCandidate[] = syncResult?.review_items ?? []
  const lowerKeyword = keyword.trim().toLowerCase()
  const filtered = lowerKeyword
    ? reviewItems.filter((candidate) =>
        [candidate.title, candidate.original_title ?? '', candidate.external_id].some((text) =>
          text.toLowerCase().includes(lowerKeyword),
        ),
      )
    : reviewItems
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const currentItems = filtered.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  )
  const selectedCount = reviewItems.reduce(
    (count, candidate) => count + (checked[keyOf(candidate)] ? 1 : 0),
    0,
  )
  const allOnPage =
    currentItems.length > 0 && currentItems.every((candidate) => checked[keyOf(candidate)])
  const someOnPage = currentItems.some((candidate) => checked[keyOf(candidate)])

  useEffect(() => {
    if (page > totalPages) setPage(totalPages)
  }, [page, totalPages])

  const sheetBusy = busy || syncing || committing

  function initReview(items: ExternalImportCandidate[]) {
    const nextChecked: Record<string, boolean> = {}
    const nextTargets: Record<string, string> = {}
    for (const candidate of items) {
      const key = keyOf(candidate)
      nextChecked[key] = true
      nextTargets[key] = NEW_TARGET
    }
    setChecked(nextChecked)
    setMergeTargets(nextTargets)
    setKeyword('')
    setPage(1)
    setShowMerged(false)
  }

  function resetFlow() {
    setStage('source')
    setSyncResult(null)
    setCommitResult(null)
    setKeyword('')
    setPage(1)
    setChecked({})
    setMergeTargets({})
    setShowMerged(false)
  }

  function backToSource() {
    if (sheetBusy) return
    resetFlow()
  }

  function toggleItem(candidate: ExternalImportCandidate) {
    setChecked((prev) => ({ ...prev, [keyOf(candidate)]: !prev[keyOf(candidate)] }))
  }

  function setMergeTarget(candidate: ExternalImportCandidate, value: string) {
    setMergeTargets((prev) => ({
      ...prev,
      [keyOf(candidate)]: value || NEW_TARGET,
    }))
  }

  function togglePage() {
    const next = !allOnPage
    setChecked((prev) => {
      const copy = { ...prev }
      for (const candidate of currentItems) copy[keyOf(candidate)] = next
      return copy
    })
  }

  function selectFiltered() {
    setChecked((prev) => {
      const copy = { ...prev }
      for (const candidate of filtered) copy[keyOf(candidate)] = true
      return copy
    })
  }

  function clearSelection() {
    setChecked((prev) => {
      const copy = { ...prev }
      for (const candidate of reviewItems) copy[keyOf(candidate)] = false
      return copy
    })
  }

  function syncBilibili() {
    const value = uid.trim()
    if (!/^\d+$/.test(value)) {
      Alert.alert('无法同步', '请输入纯数字的 B站 UID')
      return
    }
    if (!includeAnime && !includeDrama) {
      Alert.alert('无法同步', '至少选择追番或追剧中的一种')
      return
    }
    void AsyncStorage.setItem(UID_KEY, value).catch(() => undefined)
    setUid(value)
    void act(async () => {
      setSyncing(true)
      try {
        const result = await api<ExternalImportSyncResult>(
          '/media/import/bilibili/sync',
          'POST',
          { uid: value, include_anime: includeAnime, include_drama: includeDrama },
        )
        setSyncResult(result)
        initReview(result.review_items)
        setCommitResult(null)
        if (result.total === 0) {
          Alert.alert('没有读取到 B站追番', '请确认 UID 和追番公开状态')
        }
      } finally {
        setSyncing(false)
      }
    })
  }

  function commitSelected() {
    if (committing) return
    const selected = reviewItems.filter((candidate) => checked[keyOf(candidate)])
    if (selected.length === 0) {
      Alert.alert('无法导入', '请先勾选要导入的作品')
      return
    }
    if (selected.length > 2000) {
      Alert.alert('无法导入', '单次最多导入 2000 条，请分多次确认')
      return
    }
    const items: ExternalImportCommitItem[] = selected.map((candidate) => {
      const target = mergeTargets[keyOf(candidate)]
      return {
        provider: candidate.provider,
        external_id: candidate.external_id,
        title: candidate.title,
        original_title: candidate.original_title,
        media_type: candidate.media_type,
        suggested_status: candidate.suggested_status,
        creator: candidate.creator,
        summary: candidate.summary,
        genres: [...candidate.genres],
        tags: [...candidate.tags],
        release_date: candidate.release_date,
        cover_url: candidate.cover_url,
        external_url: candidate.external_url,
        target_media_id: target && target !== NEW_TARGET ? target : null,
      }
    })
    void act(async () => {
      setCommitting(true)
      try {
        const result = await api<ExternalImportCommitResult>('/media/import/commit', 'POST', {
          items,
        })
        setCommitResult(result)
        setStage('done')
        onImported()
      } finally {
        setCommitting(false)
      }
    })
  }

  const footerNote = syncing
    ? '正在读取 B站追番…'
    : committing
      ? '正在写入本地作品…'
      : !syncResult
        ? '输入 UID 后开始同步'
        : reviewItems.length === 0
          ? '已有条目已自动合并，没有待审阅的新条目'
          : '已选 ' + selectedCount + ' / ' + reviewItems.length + ' 条待审阅作品'

  return (
    <Sheet title="导入外部作品" busy={sheetBusy} close={onClose}>
      {stage === 'source' && (
        <>
          <Label bold>选择导入来源</Label>
          <Label>
            目前支持从 B站账号读取追番与追剧。后续接入其他外部来源时，也会出现在这里。
          </Label>
          <CardSource onPress={() => setStage('bilibili')} />
          <Label>选择导入来源后继续</Label>
          <Button plain label="关闭" disabled={sheetBusy} onPress={onClose} />
        </>
      )}

      {stage === 'bilibili' && (
        <>
          <Button
            plain
            label="返回选择来源"
            disabled={sheetBusy}
            onPress={backToSource}
          />
          <Label bold>B站追番同步</Label>
          <Label>B站 UID</Label>
          <Field
            value={uid}
            maxLength={32}
            placeholder="输入你的 B站 UID（纯数字）"
            keyboardType="number-pad"
            autoCapitalize="none"
            onChangeText={setUid}
            onSubmitEditing={syncBilibili}
          />
          <Label>同步范围</Label>
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            <CheckPill
              label="追番"
              checked={includeAnime}
              onChange={setIncludeAnime}
              disabled={sheetBusy}
            />
            <CheckPill
              label="追剧"
              checked={includeDrama}
              onChange={setIncludeDrama}
              disabled={sheetBusy}
            />
          </View>
          <Button
            label={syncing ? '正在读取…' : syncResult ? '重新同步' : '开始同步'}
            disabled={sheetBusy}
            onPress={syncBilibili}
          />
          <Label>
            只需要公开 UID，不需要登录，也不会读取你的密码或观看记录。UID 会记在当前设备上；评分始终使用本地评分，新导入的作品保持未评分。
          </Label>
          <Label>
            相同来源自动合并：只补全为空的简介、分类、发行日期和封面，不覆盖本地评分、状态及个人标签。
          </Label>
          <Label>
            其他条目先预览：下方勾选确认后才会写入；如果本地有同名作品，可以逐条选择合并或新建。
          </Label>

          {syncResult && (
            <>
              <Label bold>本次同步结果</Label>
              <View style={[s.row, { flexWrap: 'wrap' }]}>
                <SummaryTile label="读取" value={syncResult.total} hint="条 B站记录" />
                <SummaryTile
                  label="自动合并"
                  value={syncResult.merged.length}
                  hint="条已有作品"
                />
                <SummaryTile
                  label="待审阅"
                  value={syncResult.review_items.length}
                  hint="条新作品"
                />
                <SummaryTile
                  label="回收站跳过"
                  value={syncResult.skipped_deleted_count}
                  hint="条已删除作品"
                />
              </View>

              {syncResult.merged.length > 0 && (
                <>
                  <Button
                    plain
                    label={
                      showMerged
                        ? '收起已自动合并的 ' + syncResult.merged.length + ' 条作品'
                        : '查看已自动合并的 ' + syncResult.merged.length + ' 条作品'
                    }
                    disabled={sheetBusy}
                    onPress={() => setShowMerged((value) => !value)}
                  />
                  {showMerged &&
                    syncResult.merged.map((item) => (
                      <View key={item.media_id} style={[s.card, { backgroundColor: c.card }]}>
                        <Text style={{ color: c.text, fontWeight: '600' }}>{item.title}</Text>
                        <Label>{fieldUpdateText(item.updated_fields)}</Label>
                      </View>
                    ))}
                </>
              )}

              {reviewItems.length > 0 ? (
                <>
                  <Label bold>待审阅的新作品</Label>
                  <Label>
                    勾选确认后才会写入。同名提示只是候选，不会自动按标题合并。
                  </Label>
                  <Label>{'已选 ' + selectedCount + ' / ' + reviewItems.length}</Label>
                  <View style={[s.row, { flexWrap: 'wrap' }]}>
                    <Button
                      plain
                      label="全选筛选结果"
                      disabled={sheetBusy}
                      onPress={selectFiltered}
                    />
                    <Button plain label="清空选择" disabled={sheetBusy} onPress={clearSelection} />
                  </View>
                  <Field
                    value={keyword}
                    placeholder="搜索标题或 B站 season id"
                    onChangeText={(value) => {
                      setKeyword(value)
                      setPage(1)
                    }}
                  />
                  <CheckPill
                    label="本页全选"
                    checked={allOnPage}
                    onChange={togglePage}
                    disabled={sheetBusy || currentItems.length === 0}
                  />
                  {someOnPage && !allOnPage && currentItems.length > 0 && (
                    <Label>当前页部分选中</Label>
                  )}

                  {currentItems.map((candidate) => {
                    const key = keyOf(candidate)
                    const selected = Boolean(checked[key])
                    const matches = candidate.existing_matches
                    return (
                      <View
                        key={key}
                        style={[
                          s.card,
                          {
                            backgroundColor: c.card,
                            borderWidth: 1,
                            borderColor: selected ? c.primary : 'transparent',
                          },
                        ]}
                      >
                        <View style={[s.row, { alignItems: 'flex-start' }]}>
                          <Pressable
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: selected }}
                            accessibilityLabel={'选择 ' + candidate.title}
                            onPress={() => toggleItem(candidate)}
                            style={{
                              paddingHorizontal: 8,
                              paddingVertical: 8,
                              borderRadius: 12,
                              backgroundColor: c.background,
                            }}
                          >
                            <Text style={{ color: c.text, fontSize: 20 }}>
                              {selected ? '☑' : '☐'}
                            </Text>
                          </Pressable>
                          <MediaImage
                            uri={candidate.cover_url}
                            style={{ width: 56, height: 80, borderRadius: 8 }}
                          />
                          <View style={{ flex: 1 }}>
                            <Text style={{ color: c.text, fontWeight: '600' }}>
                              {candidate.title}
                            </Text>
                            <Label>
                              {MEDIA_TYPE_LABEL[candidate.media_type]} ·{' '}
                              {mediaStatusLabel(candidate.media_type, candidate.suggested_status)}
                            </Label>
                            {!!candidate.external_url && (
                              <Button
                                plain
                                label="打开 B站页面"
                                onPress={() => openHttpUrl(candidate.external_url)}
                              />
                            )}
                          </View>
                        </View>
                        <Text style={{ color: c.text, opacity: 0.85 }} numberOfLines={3}>
                          {candidate.summary || '暂无简介'}
                        </Text>
                        {candidate.genres.length > 0 && (
                          <Text style={[s.small, { color: c.text }]}>
                            {'分类：' + candidate.genres.slice(0, 6).join('、') +
                              (candidate.genres.length > 6
                                ? ' +' + (candidate.genres.length - 6)
                                : '')}
                          </Text>
                        )}
                        {matches.length > 0 && (
                          <>
                            <Label>本地有同名作品，可选择合并：</Label>
                            <Choices
                              items={[
                                [NEW_TARGET, '作为新作品导入'],
                                ...matches.map((match) => [
                                  match.media_id,
                                  '合并到「' + match.title + '」· ' +
                                    mediaStatusLabel(match.media_type, match.status),
                                ]),
                              ]}
                              value={mergeTargets[key] || NEW_TARGET}
                              onChange={(value) => setMergeTarget(candidate, value)}
                            />
                          </>
                        )}
                      </View>
                    )
                  })}

                  {filtered.length === 0 && <Label>没有符合条件的待审阅作品</Label>}
                  {filtered.length > PAGE_SIZE && (
                    <Pager page={currentPage} total={totalPages} set={setPage} />
                  )}
                  <Label>{footerNote}</Label>
                  <View style={[s.row, { flexWrap: 'wrap' }]}>
                    <Button
                      plain
                      label="关闭"
                      disabled={sheetBusy}
                      onPress={onClose}
                    />
                  </View>
                  <Button
                    label={'导入所选（' + selectedCount + '）'}
                    disabled={sheetBusy || selectedCount === 0}
                    onPress={commitSelected}
                  />
                </>
              ) : (
                <>
                  <Label>本次没有需要审阅的新作品。已有条目已自动合并，可在上方展开查看。</Label>
                  <Label>{footerNote}</Label>
                  <View style={[s.row, { flexWrap: 'wrap' }]}>
                    <Button plain label="关闭" disabled={sheetBusy} onPress={onClose} />
                  </View>
                </>
              )}
            </>
          )}
        </>
      )}

      {stage === 'done' && commitResult && (
        <>
          <Label bold>导入完成</Label>
          <Text style={{ fontSize: 22, fontWeight: '700', color: c.text }}>
            已新增 {commitResult.created_count} 条，合并 {commitResult.merged_count} 条。
          </Text>
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            <SummaryTile
              label="新增"
              value={commitResult.created_count}
              hint="条新作品"
            />
            <SummaryTile
              label="合并"
              value={commitResult.merged_count}
              hint="条已有作品"
            />
            <SummaryTile
              label="回收站跳过"
              value={commitResult.skipped_deleted_count}
              hint="条已删除作品"
            />
          </View>
          <Label>
            新导入的作品保持未评分，请稍后在作品列表中按自己的体验评分。导入的作品默认公开，可在编辑中调整展示状态。
          </Label>
          <Button plain label="再导入一批" disabled={sheetBusy} onPress={resetFlow} />
          <Label>导入结果已保存</Label>
          <Button label="完成" disabled={sheetBusy} onPress={onClose} />
        </>
      )}
    </Sheet>
  )
}

function CardSource({ onPress }: { onPress: () => void }) {
  const { colors: c } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="选择 B站追番导入来源"
      onPress={onPress}
      style={({ pressed }) => [
        s.card,
        { backgroundColor: c.card, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <View style={[s.row, { alignItems: 'flex-start' }]}>
        <Text
          style={{
            fontSize: 24,
            fontWeight: '700',
            color: c.primary,
            width: 34,
            textAlign: 'center',
          }}
        >
          B
        </Text>
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.text, fontSize: 17, fontWeight: '600' }}>B站追番</Text>
          <Label>通过公开 UID 同步追番与追剧</Label>
          <Label>已绑定来源的作品自动合并，其余作品先预览审阅再导入。</Label>
        </View>
        <Text style={{ color: c.primary, fontSize: 20 }}>›</Text>
      </View>
    </Pressable>
  )
}
