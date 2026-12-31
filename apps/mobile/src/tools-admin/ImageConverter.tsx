import { useState } from 'react'
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { themeTint, useAppearance } from '../appearance'
import { Field } from '../ui'
import { ActionButton, ChipGroup, EmptyHint, KeyValueRows, Notice, ToolCard, ValueSlider } from './controls'
import { encodeImage, formatBytes, mimeExtension, type ExportMime } from './imageCodec'
import {
  buildOutputFileName,
  chooseSaveDirectory,
  loadPickedImage,
  pickNativeFile,
  writeBytesToSaveDirectory,
  type LoadedImage,
} from './imageIO'

type ConvertItem = { id: string; loaded: LoadedImage; key: string }
type ViewMode = 'list' | 'cards'

let idSeed = 0
function nextItemId() {
  idSeed += 1
  return Date.now().toString(36) + '-' + idSeed
}

function wait(ms = 24) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : '操作失败，请稍后重试'
}

function baseName(name: string): string {
  return name.replace(/\.[^.]+$/, '').trim() || 'image'
}

export function ImageConverter() {
  const { colors: c } = useTheme()
  const { hue } = useAppearance()
  const [items, setItems] = useState<ConvertItem[]>([])
  const [activeId, setActiveId] = useState('')
  const [format, setFormat] = useState<ExportMime>('image/png')
  const [quality, setQuality] = useState(92)
  const [name, setName] = useState('image')
  const [viewMode, setViewMode] = useState<ViewMode>('list')
  const [busy, setBusy] = useState(false)
  const [busyLabel, setBusyLabel] = useState('')
  const [notice, setNotice] = useState<{ tone: 'info' | 'warning' | 'error' | 'success'; text: string } | null>(null)
  const [convertedCount, setConvertedCount] = useState(0)

  const active = items.find((item) => item.id === activeId) ?? null
  const activeIndex = items.findIndex((item) => item.id === activeId)

  function selectItem(item: ConvertItem) {
    setActiveId(item.id)
    setName(baseName(item.loaded.picked.name))
  }

  function removeItem(id: string) {
    const index = items.findIndex((item) => item.id === id)
    if (index < 0) return
    const next = items.filter((item) => item.id !== id)
    setItems(next)
    if (activeId === id) {
      const replacement = next[Math.min(index, next.length - 1)]
      setActiveId(replacement?.id ?? '')
      setName(replacement ? baseName(replacement.loaded.picked.name) : 'image')
    }
  }

  function clearAll() {
    if (busy) return
    setItems([])
    setActiveId('')
    setName('image')
    setNotice(null)
    setConvertedCount(0)
  }

  async function addImage() {
    if (busy) return
    setBusy(true)
    setBusyLabel('正在读取图片…')
    setNotice(null)
    try {
      const picked = await pickNativeFile('image')
      if (!picked) return
      await wait(30)
      const loaded = await loadPickedImage(picked)
      const key = [picked.name, loaded.bytes.length, loaded.canvas.width, loaded.canvas.height].join('__')
      if (items.some((item) => item.key === key)) {
        setNotice({ tone: 'warning', text: '该图片已在列表中，已跳过：' + picked.name })
        return
      }
      const item: ConvertItem = { id: nextItemId(), loaded, key }
      setItems((prev) => [...prev, item])
      setActiveId(item.id)
      setName(baseName(picked.name))
      setNotice({
        tone: 'success',
        text: '已载入 ' + picked.name + '（' + loaded.canvas.width + ' × ' + loaded.canvas.height + '）',
      })
    } catch (error) {
      Alert.alert('无法载入图片', errorText(error))
    } finally {
      setBusy(false)
      setBusyLabel('')
    }
  }

  async function convertItems(targets: ConvertItem[]) {
    if (!targets.length || busy) return
    setBusy(true)
    setBusyLabel('请选择保存目录…')
    setNotice(null)
    await wait(30)
    try {
      const directory = await chooseSaveDirectory()
      if (!directory) {
        setNotice({ tone: 'info', text: '没有选择保存目录，本次未输出文件。' })
        return
      }
      const extension = mimeExtension(format)
      let saved = 0
      const errors: string[] = []
      for (let index = 0; index < targets.length; index++) {
        const item = targets[index]
        setBusyLabel('正在转换 ' + (index + 1) + ' / ' + targets.length + '…')
        await wait(16)
        try {
          const bytes = encodeImage(item.loaded.canvas, format, quality)
          const useCustomName = targets.length === 1 && item.id === activeId
          const filename = buildOutputFileName(
            useCustomName ? name : baseName(item.loaded.picked.name),
            extension,
            'image',
          )
          await writeBytesToSaveDirectory(directory, filename, format, bytes)
          saved += 1
        } catch (error) {
          errors.push(item.loaded.picked.name + '：' + errorText(error))
        }
      }
      setConvertedCount((count) => count + saved)
      if (errors.length) {
        setNotice({
          tone: 'warning',
          text: '已保存 ' + saved + ' 张，失败 ' + errors.length + ' 张。' + errors.slice(0, 2).join('；'),
        })
      } else {
        setNotice({
          tone: 'success',
          text: '已保存 ' + saved + ' 张 ' + format.replace('image/', '').toUpperCase() + ' 图片到所选目录。',
        })
      }
    } catch (error) {
      setNotice({ tone: 'error', text: '转换失败：' + errorText(error) })
    } finally {
      setBusy(false)
      setBusyLabel('')
    }
  }

  function renderListItem(item: ConvertItem, index: number) {
    const activeItem = item.id === activeId
    const loaded = item.loaded
    return (
      <Pressable
        key={item.id}
        accessibilityRole="radio"
        accessibilityState={{ checked: activeItem }}
        onPress={() => selectItem(item)}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          padding: 8,
          borderRadius: 14,
          borderWidth: 1,
          borderColor: activeItem ? c.primary : 'transparent',
          backgroundColor: activeItem ? themeTint(hue, 0.14) : 'transparent',
        }}
      >
        <Image
          source={{ uri: loaded.picked.uri }}
          style={{ width: 52, height: 52, borderRadius: 10, backgroundColor: c.border }}
          resizeMode="cover"
        />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ color: c.text, fontSize: 14, fontWeight: '600' }}>
            {(index + 1) + '. ' + loaded.picked.name}
          </Text>
          <Text style={{ color: c.text, opacity: 0.6, fontSize: 12, marginTop: 2 }}>
            {loaded.canvas.width} × {loaded.canvas.height} · {formatBytes(loaded.bytes.length)}
          </Text>
        </View>
        <ActionButton
          label="移除"
          compact
          tone="soft"
          disabled={busy}
          onPress={() => removeItem(item.id)}
        />
      </Pressable>
    )
  }

  function renderCardItem(item: ConvertItem, index: number) {
    const activeItem = item.id === activeId
    return (
      <Pressable
        key={item.id}
        accessibilityRole="radio"
        accessibilityState={{ checked: activeItem }}
        onPress={() => selectItem(item)}
        style={{
          width: '47.5%',
          borderRadius: 16,
          borderWidth: 1,
          borderColor: activeItem ? c.primary : c.border,
          overflow: 'hidden',
          backgroundColor: activeItem ? themeTint(hue, 0.1) : 'transparent',
        }}
      >
        <Image
          source={{ uri: item.loaded.picked.uri }}
          style={{ width: '100%', aspectRatio: 1, backgroundColor: c.border }}
          resizeMode="cover"
        />
        <View style={{ padding: 8, gap: 4 }}>
          <Text numberOfLines={1} style={{ color: c.text, fontSize: 13, fontWeight: '600' }}>
            {(index + 1) + '. ' + item.loaded.picked.name}
          </Text>
          <Text style={{ color: c.text, opacity: 0.6, fontSize: 11 }}>
            {item.loaded.canvas.width} × {item.loaded.canvas.height} · {formatBytes(item.loaded.bytes.length)}
          </Text>
          <ActionButton
            label="移除"
            compact
            tone="soft"
            disabled={busy}
            onPress={() => removeItem(item.id)}
          />
        </View>
      </Pressable>
    )
  }

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 60 }}
    >
      <Notice text="本地纯 JS 批量转换：支持 JPG、PNG 输入，输出 PNG、JPG；不保留 EXIF/ICC，JPG 会把透明区域填白。WebP、AVIF 当前不可用（已禁用）。每次系统选择器返回一张图片，可继续添加。" />
      <ToolCard title="选择图片">
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <ActionButton
              label={busy ? busyLabel || '处理中…' : items.length ? '继续添加' : '选择图片'}
              busy={busy}
              disabled={busy}
              onPress={() => void addImage()}
            />
          </View>
          <View style={{ flex: 1 }}>
            <ActionButton
              label="清空全部"
              tone="soft"
              disabled={!items.length || busy}
              onPress={clearAll}
            />
          </View>
        </View>
        {active ? (
          <KeyValueRows
            rows={[
              ['当前文件', active.loaded.picked.name],
              ['当前尺寸', active.loaded.canvas.width + ' × ' + active.loaded.canvas.height],
              ['当前体积', formatBytes(active.loaded.bytes.length)],
              ['浏览', activeIndex + 1 + ' / ' + items.length],
            ]}
          />
        ) : (
          <EmptyHint text="还没有待转换图片" />
        )}
      </ToolCard>

      <ToolCard title="导出设置">
        <Field
          value={name}
          onChangeText={setName}
          placeholder="文件名（不含扩展名）"
          autoCapitalize="none"
          editable={!!active && !busy}
        />
        <Text style={{ color: c.text, opacity: 0.7, fontSize: 13 }}>目标格式</Text>
        <ChipGroup
          items={[[ 'image/png' as ExportMime, 'PNG' ], [ 'image/jpeg' as ExportMime, 'JPG' ], [ 'image/webp' as ExportMime, 'WEBP（不支持）' ], [ 'image/avif' as ExportMime, 'AVIF（不支持）' ]]}
          value={format}
          onChange={(value) => {
            if (value === 'image/png' || value === 'image/jpeg') setFormat(value)
            else setNotice({ tone: 'warning', text: '当前 Android 纯 JS 方案不支持导出 ' + (value === 'image/webp' ? 'WebP' : 'AVIF') + '，请选择 PNG 或 JPG。' })
          }}
          disabled={busy}
        />
        {format === 'image/jpeg' && (
          <ValueSlider
            label="JPG 质量"
            value={quality}
            min={60}
            max={100}
            onChange={setQuality}
            disabled={busy}
            formatValue={(value) => value + '%'}
          />
        )}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <ActionButton
              label="转换选中"
              disabled={!active || busy}
              onPress={() => void convertItems(active ? [active] : [])}
            />
          </View>
          <View style={{ flex: 1 }}>
            <ActionButton
              label="转换全部"
              tone="soft"
              disabled={!items.length || busy}
              onPress={() => void convertItems(items)}
            />
          </View>
        </View>
        {convertedCount > 0 && (
          <Text style={{ color: c.text, opacity: 0.65, fontSize: 12 }}>
            本次已导出 {convertedCount} 张
          </Text>
        )}
      </ToolCard>

      <ToolCard
        title="图片列表"
        subtitle={
          items.length
            ? '共 ' + items.length + ' 张，当前第 ' + (activeIndex >= 0 ? activeIndex + 1 : 0) + ' 张'
            : '还没有图片'
        }
      >
        <ChipGroup
          items={[['list', '列表视图'], ['cards', '卡片视图']]}
          value={viewMode}
          onChange={setViewMode}
        />
        {!items.length ? (
          <EmptyHint text="先添加一张图片开始转换" />
        ) : viewMode === 'list' ? (
          <View style={{ gap: 6 }}>{items.map(renderListItem)}</View>
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {items.map(renderCardItem)}
          </View>
        )}
        {!!active && (
          <Text style={{ color: c.text, opacity: 0.62, fontSize: 12, lineHeight: 18 }}>
            当前将导出：{name || 'image'}.{mimeExtension(format)}　·　输出约 {active.loaded.canvas.width} × {active.loaded.canvas.height}
          </Text>
        )}
      </ToolCard>
      {notice && <Notice text={notice.text} tone={notice.tone} />}
      {busy && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'center' }}>
          <ActivityIndicator color={c.primary} />
          <Text style={{ color: c.text, fontSize: 13 }}>{busyLabel || '处理中…'}</Text>
        </View>
      )}
    </ScrollView>
  )
}
