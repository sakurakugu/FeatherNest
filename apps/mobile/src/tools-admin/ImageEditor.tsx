import { useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, Alert, Image, ScrollView, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Field } from '../ui'
import { CropOverlay } from './CropOverlay'
import {
  ActionButton,
  ChipGroup,
  EmptyHint,
  KeyValueRows,
  Notice,
  ToolCard,
  ValueSlider,
} from './controls'
import {
  encodeImage,
  formatBytes,
  mimeExtension,
  sniffSourceFormat,
  type ExportMime,
  type ImageCanvas,
} from './imageCodec'
import {
  DEFAULT_ADJUSTMENTS,
  centeredAspectCrop,
  clampCrop,
  cropImage,
  resizeImage,
  rotateSize,
  scaledSize,
  transformImage,
  type Adjustments,
  type CropRect,
} from './imageOps'
import {
  buildOutputFileName,
  loadPickedImage,
  pickNativeFile,
  saveBytesToChosenDirectory,
  toDataUri,
  type LoadedImage,
} from './imageIO'

type Rotation = 0 | 90 | 180 | 270
type AspectPreset = 'free' | '1:1' | '4:3' | '16:9' | '3:4'

const ASPECT_RATIO: Record<AspectPreset, number | null> = {
  free: null,
  '1:1': 1,
  '4:3': 4 / 3,
  '16:9': 16 / 9,
  '3:4': 3 / 4,
}
const ASPECT_OPTIONS: Array<[AspectPreset, string]> = [
  ['free', '自由'],
  ['1:1', '1:1'],
  ['4:3', '4:3'],
  ['16:9', '16:9'],
  ['3:4', '3:4'],
]
const FORMAT_OPTIONS: Array<[ExportMime, string]> = [
  ['image/png', 'PNG'],
  ['image/jpeg', 'JPG'],
]

function wait(ms = 24) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : '操作失败，请稍后重试'
}

export function ImageEditor() {
  const { colors: c } = useTheme()
  const [loaded, setLoaded] = useState<LoadedImage | null>(null)
  const [previewSmall, setPreviewSmall] = useState<ImageCanvas | null>(null)
  const [previewUri, setPreviewUri] = useState('')
  const [previewBusy, setPreviewBusy] = useState(false)
  const [rotation, setRotation] = useState<Rotation>(0)
  const [flipX, setFlipX] = useState(false)
  const [flipY, setFlipY] = useState(false)
  const [adjustments, setAdjustments] = useState<Adjustments>({ ...DEFAULT_ADJUSTMENTS })
  const [aspect, setAspect] = useState<AspectPreset>('free')
  const [crop, setCrop] = useState<CropRect | null>(null)
  const [exportFormat, setExportFormat] = useState<ExportMime>('image/png')
  const [quality, setQuality] = useState(92)
  const [scalePercent, setScalePercent] = useState(100)
  const [exportName, setExportName] = useState('edited-image')
  const [busy, setBusy] = useState(false)
  const [busyLabel, setBusyLabel] = useState('')
  const [notice, setNotice] = useState<{ tone: 'info' | 'warning' | 'error' | 'success'; text: string } | null>(null)
  const [stageWidth, setStageWidth] = useState(0)

  const sourceWidth = loaded?.canvas.width ?? 0
  const sourceHeight = loaded?.canvas.height ?? 0
  const transformedSize = useMemo(
    () => rotateSize({ width: sourceWidth, height: sourceHeight }, rotation),
    [sourceWidth, sourceHeight, rotation],
  )

  // 使用小尺寸副本生成预览，拖动滑块时只重算预览，不阻塞原图导出。
  useEffect(() => {
    if (!previewSmall) {
      setPreviewUri('')
      return
    }
    let cancelled = false
    setPreviewBusy(true)
    const timer = setTimeout(() => {
      try {
        const small = transformImage(previewSmall, { rotation, flipX, flipY, adjustments })
        const bytes = encodeImage(small, 'image/jpeg', 80)
        if (!cancelled) setPreviewUri(toDataUri(bytes, 'image/jpeg'))
      } catch (error) {
        if (!cancelled) {
          setPreviewUri('')
          setNotice({ tone: 'error', text: '预览生成失败：' + errorText(error) })
        }
      } finally {
        if (!cancelled) setPreviewBusy(false)
      }
    }, 180)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [previewSmall, rotation, flipX, flipY, adjustments])

  function resetTransforms() {
    setRotation(0)
    setFlipX(false)
    setFlipY(false)
    setAdjustments({ ...DEFAULT_ADJUSTMENTS })
    setAspect('free')
    setScalePercent(100)
    setExportFormat('image/png')
    setQuality(92)
  }

  async function chooseImage() {
    if (busy) return
    setBusy(true)
    setBusyLabel('正在读取图片…')
    setNotice(null)
    try {
      const picked = await pickNativeFile('image')
      if (!picked) return
      await wait(30)
      const image = await loadPickedImage(picked)
      const small = scaledSize(image.canvas.width, image.canvas.height, 720)
      setLoaded(image)
      setPreviewSmall(resizeImage(image.canvas, small.width, small.height))
      setPreviewUri('')
      setCrop({ x: 0, y: 0, width: image.canvas.width, height: image.canvas.height })
      setExportName((picked.name.replace(/\.[^.]+$/, '').trim() || 'edited-image') + '-edited')
      resetTransforms()
      setNotice({
        tone: 'success',
        text: '已载入 ' + picked.name + '（' + image.canvas.width + ' × ' + image.canvas.height + '）',
      })
    } catch (error) {
      Alert.alert('无法载入图片', errorText(error))
    } finally {
      setBusy(false)
      setBusyLabel('')
    }
  }

  function clearImage() {
    if (busy) return
    setLoaded(null)
    setPreviewSmall(null)
    setPreviewUri('')
    setCrop(null)
    setExportName('edited-image')
    setNotice(null)
    setRotation(0)
    setFlipX(false)
    setFlipY(false)
    setAdjustments({ ...DEFAULT_ADJUSTMENTS })
    setAspect('free')
    setScalePercent(100)
    setExportFormat('image/png')
    setQuality(92)
  }

  function rotateBy(delta: 90 | -90) {
    if (!loaded) return
    const next = (((rotation + delta) % 360) + 360) % 360 as Rotation
    setRotation(next)
    const dims = rotateSize({ width: sourceWidth, height: sourceHeight }, next)
    setCrop(centeredAspectCrop(dims.width, dims.height, ASPECT_RATIO[aspect]))
  }

  function chooseAspect(next: AspectPreset) {
    setAspect(next)
    if (next !== 'free' && loaded) {
      setCrop(centeredAspectCrop(transformedSize.width, transformedSize.height, ASPECT_RATIO[next]))
    }
  }

  function selectWhole() {
    if (!loaded) return
    setAspect('free')
    setCrop({ x: 0, y: 0, width: transformedSize.width, height: transformedSize.height })
  }

  function fitCurrentAspect() {
    if (!loaded) return
    setCrop(
      centeredAspectCrop(
        transformedSize.width,
        transformedSize.height,
        ASPECT_RATIO[aspect],
      ),
    )
  }

  function resetAdjustments() {
    setAdjustments({ ...DEFAULT_ADJUSTMENTS })
  }

  function setAdjustment<K extends keyof Adjustments>(key: K, value: Adjustments[K]) {
    setAdjustments((prev) => ({ ...prev, [key]: value }))
  }

  const safeCrop =
    crop && loaded
      ? clampCrop(crop, transformedSize.width, transformedSize.height)
      : null
  const outputWidth = safeCrop ? Math.max(1, Math.round((safeCrop.width * scalePercent) / 100)) : 0
  const outputHeight = safeCrop ? Math.max(1, Math.round((safeCrop.height * scalePercent) / 100)) : 0
  const tooLarge = outputWidth * outputHeight > 40_000_000

  async function exportImage() {
    if (!loaded || !safeCrop || busy) return
    if (tooLarge) {
      setNotice({ tone: 'warning', text: '输出尺寸过大（超过 4000 万像素），请缩小裁剪或缩放比例' })
      return
    }
    setBusy(true)
    setBusyLabel('正在生成导出图片…')
    setNotice(null)
    await wait(40)
    try {
      const transformed = transformImage(loaded.canvas, {
        rotation,
        flipX,
        flipY,
        adjustments,
      })
      const cropped = cropImage(
        transformed,
        clampCrop(safeCrop, transformed.width, transformed.height),
      )
      const finalImage =
        scalePercent === 100
          ? cropped
          : resizeImage(cropped, outputWidth, outputHeight)
      const bytes = encodeImage(finalImage, exportFormat, quality)
      setBusyLabel('请选择保存目录…')
      const filename = buildOutputFileName(
        exportName,
        mimeExtension(exportFormat),
        'edited-image',
      )
      const result = await saveBytesToChosenDirectory(filename, exportFormat, bytes)
      if (!result) {
        setNotice({ tone: 'info', text: '没有选择保存目录，本次未保存文件。' })
        return
      }
      setNotice({
        tone: 'success',
        text: result.message + '（' + formatBytes(bytes.length) + '，' + finalImage.width + ' × ' + finalImage.height + '）',
      })
    } catch (error) {
      setNotice({ tone: 'error', text: '导出失败：' + errorText(error) })
    } finally {
      setBusy(false)
      setBusyLabel('')
    }
  }

  const formatLabel = loaded
    ? sniffSourceFormat(loaded.bytes) === 'png'
      ? 'PNG'
      : 'JPEG'
    : '' 

  const stageHeight = 340
  const displayScale =
    stageWidth > 0 && transformedSize.width > 0
      ? Math.min(stageWidth / transformedSize.width, stageHeight / transformedSize.height)
      : 0
  const boxWidth = Math.max(1, Math.round(transformedSize.width * displayScale))
  const boxHeight = Math.max(1, Math.round(transformedSize.height * displayScale))

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 60 }}
    >
      <Notice
        text="本地纯 JS 处理：支持 JPG、PNG 输入和 PNG、JPG 输出；不保留 EXIF/ICC，不支持 WebP、AVIF、动图。大于 2400 万像素的图片会被拒绝载入。"
      />
      <ToolCard title="选择图片">
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <ActionButton
              label={busy ? busyLabel || '处理中…' : '选择图片'}
              busy={busy}
              disabled={busy}
              onPress={() => void chooseImage()}
            />
          </View>
          <View style={{ flex: 1 }}>
            <ActionButton
              label="清空图片"
              tone="soft"
              disabled={!loaded || busy}
              onPress={clearImage}
            />
          </View>
        </View>
        {loaded ? (
          <KeyValueRows
            rows={[
              ['文件名', loaded.picked.name],
              ['格式', formatLabel + ' · ' + (loaded.picked.type || '未知 MIME')],
              ['源图尺寸', sourceWidth + ' × ' + sourceHeight],
              ['文件体积', formatBytes(loaded.bytes.length)],
            ]}
          />
        ) : (
          <EmptyHint text="还没有选择图片，点击“选择图片”开始" />
        )}
      </ToolCard>

      {loaded && (
        <>
          <ToolCard
            title="预览与裁剪"
            subtitle="拖动选框可移动，拖四角可缩放；旋转后按当前比例重新选区"
          >
            <View
              onLayout={(event) => setStageWidth(Math.max(1, Math.floor(event.nativeEvent.layout.width)))}
              style={{ minHeight: 80, justifyContent: 'center' }}
            >
              {previewUri ? (
                <View style={{ width: stageWidth, height: boxHeight, alignItems: 'center', justifyContent: 'center' }}>
                  <View style={{ width: boxWidth, height: boxHeight }}>
                    <Image
                      source={{ uri: previewUri }}
                      resizeMode="stretch"
                      style={{ width: boxWidth, height: boxHeight, backgroundColor: '#e9eeea' }}
                    />
                    {crop && (
                      <CropOverlay
                        width={boxWidth}
                        height={boxHeight}
                        fullWidth={transformedSize.width}
                        fullHeight={transformedSize.height}
                        crop={safeCrop ?? crop}
                        aspectRatio={ASPECT_RATIO[aspect]}
                        onChange={(next) =>
                          setCrop(clampCrop(next, transformedSize.width, transformedSize.height))
                        }
                      />
                    )}
                  </View>
                </View>
              ) : (
                <EmptyHint text={previewBusy ? '正在生成预览…' : '暂无预览'} />
              )}
              {previewBusy && (
                <View style={{ position: 'absolute', right: 6, top: 6, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <ActivityIndicator size="small" color={c.primary} />
                  <Text style={{ color: c.text, fontSize: 12 }}>更新中</Text>
                </View>
              )}
            </View>
            <Text style={{ color: c.text, fontSize: 13, fontWeight: '700' }}>
              输出选区 {safeCrop?.width ?? 0} × {safeCrop?.height ?? 0}
            </Text>
            <ChipGroup
              items={ASPECT_OPTIONS}
              value={aspect}
              onChange={chooseAspect}
              disabled={busy}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <ActionButton label="整张选中" tone="soft" compact onPress={selectWhole} disabled={busy} />
              </View>
              <View style={{ flex: 1 }}>
                <ActionButton label="适配当前比例" tone="soft" compact onPress={fitCurrentAspect} disabled={busy} />
              </View>
            </View>
          </ToolCard>

          <ToolCard title="变换">
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <ActionButton label="左转 90°" tone="soft" compact disabled={busy} onPress={() => rotateBy(-90)} />
              </View>
              <View style={{ flex: 1 }}>
                <ActionButton label="右转 90°" tone="soft" compact disabled={busy} onPress={() => rotateBy(90)} />
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <ActionButton
                  label={flipX ? '水平翻转 ✓' : '水平翻转'}
                  tone={flipX ? 'primary' : 'soft'}
                  compact
                  disabled={busy}
                  onPress={() => setFlipX((value) => !value)}
                />
              </View>
              <View style={{ flex: 1 }}>
                <ActionButton
                  label={flipY ? '垂直翻转 ✓' : '垂直翻转'}
                  tone={flipY ? 'primary' : 'soft'}
                  compact
                  disabled={busy}
                  onPress={() => setFlipY((value) => !value)}
                />
              </View>
            </View>
            <Text style={{ color: c.text, fontSize: 13, fontWeight: '700' }}>
              旋转 {rotation}° · 变换后尺寸 {transformedSize.width} × {transformedSize.height}
            </Text>
          </ToolCard>

          <ToolCard title="调整">
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
              <ActionButton label="重置调整" tone="soft" compact disabled={busy} onPress={resetAdjustments} />
            </View>
            <ValueSlider
              label="亮度"
              value={adjustments.brightness}
              min={0}
              max={200}
              onChange={(value) => setAdjustment('brightness', value)}
              disabled={busy}
              formatValue={(value) => value + '%'}
            />
            <ValueSlider
              label="对比度"
              value={adjustments.contrast}
              min={0}
              max={200}
              onChange={(value) => setAdjustment('contrast', value)}
              disabled={busy}
              formatValue={(value) => value + '%'}
            />
            <ValueSlider
              label="饱和度"
              value={adjustments.saturation}
              min={0}
              max={200}
              onChange={(value) => setAdjustment('saturation', value)}
              disabled={busy}
              formatValue={(value) => value + '%'}
            />
            <ValueSlider
              label="灰度"
              value={adjustments.grayscale}
              min={0}
              max={100}
              onChange={(value) => setAdjustment('grayscale', value)}
              disabled={busy}
              formatValue={(value) => value + '%'}
            />
            <ValueSlider
              label="模糊"
              value={adjustments.blur}
              min={0}
              max={12}
              step={0.5}
              onChange={(value) => setAdjustment('blur', value)}
              disabled={busy}
              formatValue={(value) => value.toFixed(1) + ' px'}
            />
          </ToolCard>

          <ToolCard title="导出" subtitle="保存时通过系统目录选择器选择位置（Android SAF）">
            <Field
              value={exportName}
              onChangeText={setExportName}
              placeholder="文件名（不含扩展名）"
              autoCapitalize="none"
              editable={!busy}
            />
            <ChipGroup
              items={FORMAT_OPTIONS}
              value={exportFormat}
              onChange={setExportFormat}
              disabled={busy}
            />
            <Notice text="WebP / AVIF 输出在当前 Android 纯 JS 环境中不可用，已禁用。" tone="info" />
            {exportFormat === 'image/jpeg' && (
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
            <ValueSlider
              label="输出缩放"
              value={scalePercent}
              min={10}
              max={200}
              step={5}
              onChange={setScalePercent}
              disabled={busy}
              formatValue={(value) => value + '%'}
            />
            <KeyValueRows
              rows={[
                ['输出尺寸', outputWidth + ' × ' + outputHeight],
                ['扩展名', '.' + mimeExtension(exportFormat)],
                ['文件体积', '导出时生成'],
              ]}
            />
            {tooLarge && <Notice text="输出像素超过 4000 万，请缩小选区或缩放比例。" tone="warning" />}
            <ActionButton
              label={busy ? busyLabel || '处理中…' : '生成并保存到目录'}
              busy={busy}
              disabled={!safeCrop || busy || tooLarge}
              onPress={() => void exportImage()}
            />
          </ToolCard>
        </>
      )}
      {notice && <Notice text={notice.text} tone={notice.tone} />}
    </ScrollView>
  )
}
