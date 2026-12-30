import { useEffect, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Field } from '../ui'
import { ToggleSwitch } from '../ToggleSwitch'
import { ActionButton, ChipGroup, EmptyHint, KeyValueRows, Notice, ToolCard, ValueSlider } from './controls'
import { encodeImage, formatBytes, mimeExtension, type ExportMime } from './imageCodec'
import {
  DEFAULT_STITCH_OPTIONS,
  buildStitchLayout,
  renderStitch,
  stitchTargetMax,
  type GridAspect,
  type GridFit,
  type StitchLayoutMode,
  type StitchOptions,
} from './imageOps'
import {
  buildOutputFileName,
  loadPickedImage,
  pickNativeFile,
  saveBytesToChosenDirectory,
  toDataUri,
  type LoadedImage,
} from './imageIO'

type StitchItem = { id: string; loaded: LoadedImage; key: string }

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
  return name.replace(/\.[^.]+$/, '').trim() || 'stitched-image'
}

const LAYOUT_OPTIONS: Array<[StitchLayoutMode, string]> = [
  ['horizontal', '横向拼接'],
  ['vertical', '纵向拼接'],
  ['subtitle', '字幕拼接'],
  ['grid', '宫格排版'],
]
const GRID_ASPECT_OPTIONS: Array<[GridAspect, string]> = [
  ['1:1', '1:1'],
  ['4:3', '4:3'],
  ['3:4', '3:4'],
  ['16:9', '16:9'],
]
const GRID_FIT_OPTIONS: Array<[GridFit, string]> = [
  ['cover', '铺满单元'],
  ['contain', '完整显示'],
]
const FORMAT_OPTIONS: Array<[ExportMime, string]> = [
  ['image/png', 'PNG'],
  ['image/jpeg', 'JPG'],
]
const BACKGROUND_PRESETS = ['#f4f7f5', '#ffffff', '#f5efe6', '#eff6ff', '#111827']

function formatPixelCount(value: number): string {
  if (value < 10000) return value + ' px'
  if (value < 1000000) return (value / 1000).toFixed(1) + ' Kpx'
  return (value / 1000000).toFixed(2) + ' Mpx'
}

export function ImageStitcher() {
  const { colors: c } = useTheme()
  const [items, setItems] = useState<StitchItem[]>([])
  const [options, setOptions] = useState<StitchOptions>({ ...DEFAULT_STITCH_OPTIONS })
  const [activeId, setActiveId] = useState('')
  const [format, setFormat] = useState<ExportMime>('image/png')
  const [quality, setQuality] = useState(92)
  const [name, setName] = useState('stitched-image')
  const [previewUri, setPreviewUri] = useState('')
  const [previewBusy, setPreviewBusy] = useState(false)
  const [busy, setBusy] = useState(false)
  const [busyLabel, setBusyLabel] = useState('')
  const [notice, setNotice] = useState<{ tone: 'info' | 'warning' | 'error' | 'success'; text: string } | null>(null)
  const [stageWidth, setStageWidth] = useState(0)
  const [zoom, setZoom] = useState(false)

  const sizes = useMemo(
    () => items.map((item) => ({ width: item.loaded.canvas.width, height: item.loaded.canvas.height })),
    [items],
  )
  const layout = useMemo(() => buildStitchLayout(sizes, options), [sizes, options])
  const targetMax = stitchTargetMax(sizes, options.layout)
  const active = items.find((item) => item.id === activeId) ?? null
  const activeIndex = items.findIndex((item) => item.id === activeId)

  const outputWidth = layout ? Math.max(1, Math.round(layout.width)) : 0
  const outputHeight = layout ? Math.max(1, Math.round(layout.height)) : 0
  const outputTooLarge = outputWidth * outputHeight > 64_000_000

  useEffect(() => {
    if (!sizes.length) return
    setOptions((prev) => (prev.targetSize > targetMax ? { ...prev, targetSize: targetMax } : prev))
  }, [targetMax, sizes.length])

  useEffect(() => {
    if (!items.length || !layout) {
      setPreviewUri('')
      return
    }
    let cancelled = false
    setPreviewBusy(true)
    const timer = setTimeout(() => {
      try {
        const previewScale = Math.min(1, 640 / Math.max(layout.width, layout.height))
        const scaled: StitchOptions = {
          ...options,
          targetSize: Math.max(20, options.targetSize * previewScale),
          gap: options.gap * previewScale,
          padding: options.padding * previewScale,
        }
        const preview = renderStitch(items.map((item) => item.loaded.canvas), scaled)
        if (!cancelled && preview) {
          const bytes = encodeImage(preview, 'image/jpeg', 82)
          setPreviewUri(toDataUri(bytes, 'image/jpeg'))
        }
      } catch (error) {
        if (!cancelled) setNotice({ tone: 'error', text: '预览生成失败：' + errorText(error) })
      } finally {
        if (!cancelled) setPreviewBusy(false)
      }
    }, 200)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [items, options, layout])

  function patchOptions(patch: Partial<StitchOptions>) {
    setOptions((prev) => ({ ...prev, ...patch }))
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
      const item: StitchItem = { id: nextItemId(), loaded, key }
      const nextItems = [...items, item]
      setItems(nextItems)
      const nextSizes = nextItems.map((it) => ({
        width: it.loaded.canvas.width,
        height: it.loaded.canvas.height,
      }))
      setOptions((prev) => ({
        ...prev,
        targetSize: stitchTargetMax(nextSizes, prev.layout),
      }))
      if (!items.length) {
        setActiveId(item.id)
        setName(baseName(picked.name) + '-stitched')
      }
      setNotice({
        tone: 'success',
        text: '已载入第 ' + nextItems.length + ' 张：' + picked.name,
      })
    } catch (error) {
      Alert.alert('无法载入图片', errorText(error))
    } finally {
      setBusy(false)
      setBusyLabel('')
    }
  }

  function clearAll() {
    if (busy) return
    setItems([])
    setActiveId('')
    setName('stitched-image')
    setPreviewUri('')
    setNotice(null)
  }

  function moveItem(index: number, delta: number) {
    const target = index + delta
    if (index < 0 || target < 0 || target >= items.length) return
    const next = [...items]
    const [moving] = next.splice(index, 1)
    next.splice(target, 0, moving)
    setItems(next)
  }

  function removeItem(id: string) {
    const index = items.findIndex((item) => item.id === id)
    if (index < 0) return
    const next = items.filter((item) => item.id !== id)
    setItems(next)
    if (activeId === id) {
      const replacement = next[Math.min(index, next.length - 1)]
      setActiveId(replacement?.id ?? '')
    }
    if (!next.length) {
      setName('stitched-image')
      setNotice(null)
    }
  }

  async function exportStitched() {
    if (!items.length || !layout || busy) return
    if (outputTooLarge) {
      setNotice({ tone: 'warning', text: '拼接结果超过 6400 万像素，请调小目标尺寸、间距或列数' })
      return
    }
    setBusy(true)
    setBusyLabel('正在生成拼接图片…')
    setNotice(null)
    await wait(40)
    try {
      const image = renderStitch(items.map((item) => item.loaded.canvas), options)
      if (!image) throw Error('当前没有可导出的拼接结果')
      const bytes = encodeImage(image, format, quality)
      const filename = buildOutputFileName(name, mimeExtension(format), 'stitched-image')
      setBusyLabel('请选择保存目录…')
      const result = await saveBytesToChosenDirectory(filename, format, bytes)
      if (!result) {
        setNotice({ tone: 'info', text: '没有选择保存目录，本次未保存文件。' })
        return
      }
      setNotice({
        tone: 'success',
        text: result.message + '（' + formatBytes(bytes.length) + '，' + image.width + ' × ' + image.height + '）',
      })
    } catch (error) {
      setNotice({ tone: 'error', text: '拼接导出失败：' + errorText(error) })
    } finally {
      setBusy(false)
      setBusyLabel('')
    }
  }

  const layoutHint =
    options.layout === 'horizontal'
      ? '所有图片按统一高度缩放后横向拼接。'
      : options.layout === 'vertical'
        ? '所有图片按统一宽度缩放后纵向拼接。'
        : options.layout === 'subtitle'
          ? '第一张完整保留，后续只截取底部指定比例再纵向拼接。'
          : '宫格以目标尺寸作为单元宽度，高度由单元比例决定。'
  const targetLabel =
    options.layout === 'horizontal'
      ? '统一高度'
      : options.layout === 'grid'
        ? '单元宽度'
        : '统一宽度'
  const previewHeight = 320
  const previewScale =
    stageWidth > 0 && previewUri && layout
      ? Math.min(stageWidth / layout.width, previewHeight / layout.height, 1)
      : 0
  const previewBoxWidth = layout ? Math.max(1, Math.round(layout.width * previewScale)) : 1
  const previewBoxHeight = layout ? Math.max(1, Math.round(layout.height * previewScale)) : 1

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 60 }}
    >
      <Notice text="本地纯 JS 拼接：支持横向、纵向、字幕条、宫格（比例/裁切/留白）、间距边距、透明或纯色背景。支持 JPG、PNG 输入输出，不保留 EXIF；WebP、AVIF 不可用。每次选择器添加一张，可继续添加。" />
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
            <ActionButton label="清空全部" tone="soft" disabled={!items.length || busy} onPress={clearAll} />
          </View>
        </View>
        {active ? (
          <KeyValueRows
            rows={[
              ['当前文件', active.loaded.picked.name],
              ['当前尺寸', active.loaded.canvas.width + ' × ' + active.loaded.canvas.height],
              ['当前体积', formatBytes(active.loaded.bytes.length)],
              ['顺序', activeIndex + 1 + ' / ' + items.length],
            ]}
          />
        ) : (
          <EmptyHint text="先选择多张图片开始拼接" />
        )}
      </ToolCard>

      <ToolCard title="拼接设置" subtitle={layoutHint}>
        <ChipGroup
          items={LAYOUT_OPTIONS}
          value={options.layout}
          onChange={(value) => patchOptions({ layout: value })}
          disabled={!items.length || busy}
        />
        <ValueSlider
          label={targetLabel}
          value={options.targetSize}
          min={120}
          max={Math.max(120, targetMax)}
          step={10}
          onChange={(value) => patchOptions({ targetSize: Math.round(value) })}
          disabled={!items.length || busy}
          formatValue={(value) => Math.round(value) + ' px'}
        />
        {options.layout === 'grid' && (
          <>
            <ValueSlider
              label="每行列数"
              value={options.columns}
              min={1}
              max={8}
              onChange={(value) => patchOptions({ columns: Math.round(value) })}
              disabled={!items.length || busy}
              formatValue={(value) => Math.round(value) + ' 列'}
            />
            <Text style={{ color: c.text, opacity: 0.7, fontSize: 13 }}>单元比例</Text>
            <ChipGroup
              items={GRID_ASPECT_OPTIONS}
              value={options.gridAspect}
              onChange={(value) => patchOptions({ gridAspect: value })}
              disabled={!items.length || busy}
            />
            <Text style={{ color: c.text, opacity: 0.7, fontSize: 13 }}>填充方式</Text>
            <ChipGroup
              items={GRID_FIT_OPTIONS}
              value={options.gridFit}
              onChange={(value) => patchOptions({ gridFit: value })}
              disabled={!items.length || busy}
            />
          </>
        )}
        {options.layout === 'subtitle' && (
          <ValueSlider
            label="后续图片保留底部比例"
            value={options.subtitleCropRatio}
            min={0}
            max={100}
            onChange={(value) => patchOptions({ subtitleCropRatio: Math.round(value) })}
            disabled={!items.length || busy}
            formatValue={(value) => Math.round(value) + '%'}
          />
        )}
        <ValueSlider
          label="图片间距"
          value={options.gap}
          min={0}
          max={120}
          onChange={(value) => patchOptions({ gap: Math.round(value) })}
          disabled={!items.length || busy}
          formatValue={(value) => Math.round(value) + ' px'}
        />
        <ValueSlider
          label="画布边框"
          value={options.padding}
          min={0}
          max={180}
          onChange={(value) => patchOptions({ padding: Math.round(value) })}
          disabled={!items.length || busy}
          formatValue={(value) => Math.round(value) + ' px'}
        />
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={{ color: c.text, fontSize: 14 }}>透明背景</Text>
          <ToggleSwitch
            label="透明背景"
            value={options.transparentBackground}
            onValueChange={(value) => patchOptions({ transparentBackground: value })}
            disabled={!items.length || busy}
          />
        </View>
        <Field
          value={options.backgroundColor}
          onChangeText={(value) => patchOptions({ backgroundColor: value })}
          placeholder="背景颜色，例如 #f4f7f5"
          autoCapitalize="none"
          editable={!options.transparentBackground && !!items.length && !busy}
        />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {BACKGROUND_PRESETS.map((color) => (
            <Pressable
              key={color}
              accessibilityRole="button"
              accessibilityLabel={'背景颜色 ' + color}
              accessibilityState={{ selected: options.backgroundColor.toLowerCase() === color }}
              disabled={!items.length || busy || options.transparentBackground}
              onPress={() => patchOptions({ backgroundColor: color })}
              style={{
                width: 34,
                height: 34,
                borderRadius: 17,
                backgroundColor: color,
                borderWidth: 2,
                borderColor: options.backgroundColor.toLowerCase() === color ? c.primary : c.border,
                opacity: !items.length || busy || options.transparentBackground ? 0.4 : 1,
              }}
            />
          ))}
        </View>
        {options.transparentBackground && format === 'image/jpeg' && (
          <Notice text="JPG 不支持透明背景，导出时会自动填充白色。" tone="warning" />
        )}
        {!options.transparentBackground && (
          <Text style={{ color: c.text, opacity: 0.6, fontSize: 12 }}>
            当前导出使用纯色背景；颜色格式不合法时回退为 #f4f7f5。
          </Text>
        )}
      </ToolCard>

      <ToolCard title="预览画布">
        <View
          onLayout={(event) => setStageWidth(Math.max(1, Math.floor(event.nativeEvent.layout.width)))}
          style={{ minHeight: 100, alignItems: 'center', justifyContent: 'center' }}
        >
          {previewUri && layout ? (
            <Pressable
              accessibilityRole="imagebutton"
              accessibilityLabel="查看拼接预览大图"
              onPress={() => setZoom(true)}
              style={{ width: stageWidth, height: previewHeight, alignItems: 'center', justifyContent: 'center' }}
            >
              <Image
                source={{ uri: previewUri }}
                resizeMode="contain"
                style={{ width: Math.max(1, previewBoxWidth), height: Math.max(1, previewBoxHeight) }}
              />
            </Pressable>
          ) : (
            <EmptyHint text={previewBusy ? '正在生成预览…' : '先选择多张图片开始拼接'} />
          )}
          {previewBusy && (
            <View style={{ position: 'absolute', right: 4, top: 4, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <ActivityIndicator size="small" color={c.primary} />
              <Text style={{ color: c.text, fontSize: 12 }}>更新中</Text>
            </View>
          )}
        </View>
        <Text style={{ color: c.text, opacity: 0.62, fontSize: 12 }}>
          点击预览可查看大图；实际导出按真实像素尺寸生成。
        </Text>
      </ToolCard>

      <ToolCard title="导出">
        <Field
          value={name}
          onChangeText={setName}
          placeholder="文件名（不含扩展名）"
          autoCapitalize="none"
          editable={!!items.length && !busy}
        />
        <Text style={{ color: c.text, opacity: 0.7, fontSize: 13 }}>格式</Text>
        <ChipGroup items={FORMAT_OPTIONS} value={format} onChange={setFormat} disabled={!items.length || busy} />
        <Notice text="WebP、AVIF 输出在当前 Android 纯 JS 环境中不可用，已禁用。" />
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
        <KeyValueRows
          rows={[
            ['输出尺寸', layout ? outputWidth + ' × ' + outputHeight : '未生成'],
            ['像素规模', layout ? formatPixelCount(outputWidth * outputHeight) : '0 px'],
            ['扩展名', '.' + mimeExtension(format)],
          ]}
        />
        {outputTooLarge && <Notice text="输出超过 6400 万像素，请调小尺寸/间距/列数。" tone="warning" />}
        <ActionButton
          label={busy ? busyLabel || '处理中…' : '生成并保存到目录'}
          busy={busy}
          disabled={!items.length || !layout || busy || outputTooLarge}
          onPress={() => void exportStitched()}
        />
      </ToolCard>

      <ToolCard
        title="图片顺序"
        subtitle={items.length ? '共 ' + items.length + ' 张，点按设为当前' : '图片列表为空'}
      >
        {!items.length ? (
          <EmptyHint text="图片列表为空" />
        ) : (
          <View style={{ gap: 8 }}>
            {items.map((item, index) => {
              const isActive = item.id === activeId
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: isActive }}
                  onPress={() => setActiveId(item.id)}
                  style={{
                    borderRadius: 14,
                    borderWidth: 1,
                    borderColor: isActive ? c.primary : c.border,
                    padding: 8,
                    gap: 8,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Text style={{ color: c.text, width: 20, fontWeight: '700' }}>{index + 1}</Text>
                    <Image
                      source={{ uri: item.loaded.picked.uri }}
                      style={{ width: 46, height: 46, borderRadius: 8, backgroundColor: c.border }}
                    />
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={{ color: c.text, fontSize: 13, fontWeight: '600' }}>
                        {item.loaded.picked.name}
                      </Text>
                      <Text style={{ color: c.text, opacity: 0.6, fontSize: 11 }}>
                        {item.loaded.canvas.width} × {item.loaded.canvas.height} · {formatBytes(item.loaded.bytes.length)}
                      </Text>
                    </View>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                    <ActionButton label="上移" compact tone="soft" disabled={index === 0 || busy} onPress={() => moveItem(index, -1)} />
                    <ActionButton label="下移" compact tone="soft" disabled={index === items.length - 1 || busy} onPress={() => moveItem(index, 1)} />
                    <ActionButton label="移除" compact tone="soft" disabled={busy} onPress={() => removeItem(item.id)} />
                  </View>
                </Pressable>
              )
            })}
          </View>
        )}
      </ToolCard>

      {notice && <Notice text={notice.text} tone={notice.tone} />}
      {busy && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'center' }}>
          <ActivityIndicator color={c.primary} />
          <Text style={{ color: c.text, fontSize: 13 }}>{busyLabel || '处理中…'}</Text>
        </View>
      )}

      <Modal visible={zoom && !!previewUri} transparent animationType="fade" onRequestClose={() => setZoom(false)}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="关闭大图预览"
          onPress={() => setZoom(false)}
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', alignItems: 'center', justifyContent: 'center', padding: 12 }}
        >
          {!!previewUri && (
            <Image source={{ uri: previewUri }} resizeMode="contain" style={{ width: '100%', height: '85%' }} />
          )}
          <Text style={{ color: '#fff', fontSize: 14, marginTop: 12 }}>点按任意位置关闭</Text>
        </Pressable>
      </Modal>
    </ScrollView>
  )
}
