import type { ImageCanvas } from './imageCodec'

export type CropRect = { x: number; y: number; width: number; height: number }
export type Adjustments = {
  brightness: number
  contrast: number
  saturation: number
  grayscale: number
  blur: number
}

export const DEFAULT_ADJUSTMENTS: Adjustments = {
  brightness: 100,
  contrast: 100,
  saturation: 100,
  grayscale: 0,
  blur: 0,
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function rotateSize(size: { width: number; height: number }, rotation: number) {
  const normalized = ((rotation % 360) + 360) % 360
  return normalized === 90 || normalized === 270
    ? { width: size.height, height: size.width }
    : { width: size.width, height: size.height }
}

export function scaledSize(width: number, height: number, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(width, height))
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    scale,
  }
}

/** 双线性缩放，透明通道原样插值。 */
export function resizeImage(image: ImageCanvas, width: number, height: number): ImageCanvas {
  if (width === image.width && height === image.height) return image
  const out = new Uint8Array(width * height * 4)
  const ratioX = image.width / width
  const ratioY = image.height / height
  const source = image.data
  const srcWidth = image.width
  const srcHeight = image.height
  for (let y = 0; y < height; y++) {
    const fy = clamp((y + 0.5) * ratioY - 0.5, 0, srcHeight - 1)
    const y0 = Math.floor(fy)
    const y1 = Math.min(srcHeight - 1, y0 + 1)
    const wy = fy - y0
    for (let x = 0; x < width; x++) {
      const fx = clamp((x + 0.5) * ratioX - 0.5, 0, srcWidth - 1)
      const x0 = Math.floor(fx)
      const x1 = Math.min(srcWidth - 1, x0 + 1)
      const wx = fx - x0
      const a = (y0 * srcWidth + x0) * 4
      const b = (y0 * srcWidth + x1) * 4
      const c = (y1 * srcWidth + x0) * 4
      const d = (y1 * srcWidth + x1) * 4
      const o = (y * width + x) * 4
      for (let k = 0; k < 4; k++) {
        const top = source[a + k] + (source[b + k] - source[a + k]) * wx
        const bottom = source[c + k] + (source[d + k] - source[c + k]) * wx
        out[o + k] = Math.round(top + (bottom - top) * wy)
      }
    }
  }
  return { width, height, data: out }
}

export function rotateImage(image: ImageCanvas, direction: 'cw' | 'ccw' | 'half'): ImageCanvas {
  if (direction === 'half') {
    const { width, height, data } = image
    const out = new Uint8Array(data.length)
    for (let i = 0; i < width * height; i++) {
      out.set(data.subarray(i * 4, i * 4 + 4), (width * height - 1 - i) * 4)
    }
    return { width, height, data: out }
  }
  const { width, height, data } = image
  const out = new Uint8Array(data.length)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const nx = direction === 'cw' ? height - 1 - y : y
      const ny = direction === 'cw' ? x : width - 1 - x
      out.set(data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4), (ny * height + nx) * 4)
    }
  }
  return { width: height, height: width, data: out }
}

export function flipImage(image: ImageCanvas, horizontal: boolean): ImageCanvas {
  const { width, height, data } = image
  const out = new Uint8Array(data.length)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sx = horizontal ? width - 1 - x : x
      const sy = horizontal ? y : height - 1 - y
      out.set(data.subarray((sy * width + sx) * 4, (sy * width + sx) * 4 + 4), (y * width + x) * 4)
    }
  }
  return { width, height, data: out }
}

export function clampCrop(rect: CropRect, width: number, height: number): CropRect {
  const w = clamp(Math.round(rect.width), 1, width)
  const h = clamp(Math.round(rect.height), 1, height)
  const x = clamp(Math.round(rect.x), 0, Math.max(0, width - w))
  const y = clamp(Math.round(rect.y), 0, Math.max(0, height - h))
  return { x, y, width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) }
}

export function cropImage(image: ImageCanvas, rect: CropRect): ImageCanvas {
  const safe = clampCrop(rect, image.width, image.height)
  if (safe.width === image.width && safe.height === image.height && safe.x === 0 && safe.y === 0) return image
  const out = new Uint8Array(safe.width * safe.height * 4)
  for (let y = 0; y < safe.height; y++) {
    const start = ((safe.y + y) * image.width + safe.x) * 4
    out.set(image.data.subarray(start, start + safe.width * 4), y * safe.width * 4)
  }
  return { width: safe.width, height: safe.height, data: out }
}

/** 按当前宽高比生成居中的最大选区（比例用 width / height 表示）。 */
export function centeredAspectCrop(width: number, height: number, aspect: number | null): CropRect {
  if (!aspect) return { x: 0, y: 0, width, height }
  let w = width
  let h = Math.round(width / aspect)
  if (h > height) {
    h = height
    w = Math.round(height * aspect)
  }
  w = Math.max(1, Math.min(width, w))
  h = Math.max(1, Math.min(height, h))
  return { x: Math.round((width - w) / 2), y: Math.round((height - h) / 2), width: w, height: h }
}

function boxBlurPass(image: ImageCanvas, radius: number, horizontal: boolean): ImageCanvas {
  const { width, height, data } = image
  const out = new Uint8Array(data.length)
  const windowSize = radius * 2 + 1
  const lineCount = horizontal ? height : width
  const lineLength = horizontal ? width : height
  for (let line = 0; line < lineCount; line++) {
    const sums = [0, 0, 0, 0]
    for (let offset = -radius; offset <= radius; offset++) {
      const p = clamp(offset, 0, lineLength - 1)
      const index = horizontal ? (line * width + p) * 4 : (p * width + line) * 4
      for (let k = 0; k < 4; k++) sums[k] += data[index + k]
    }
    for (let p = 0; p < lineLength; p++) {
      const target = horizontal ? (line * width + p) * 4 : (p * width + line) * 4
      for (let k = 0; k < 4; k++) out[target + k] = Math.round(sums[k] / windowSize)
      const removeAt = clamp(p - radius, 0, lineLength - 1)
      const addAt = clamp(p + radius + 1, 0, lineLength - 1)
      const removeIndex = horizontal ? (line * width + removeAt) * 4 : (removeAt * width + line) * 4
      const addIndex = horizontal ? (line * width + addAt) * 4 : (addAt * width + line) * 4
      for (let k = 0; k < 4; k++) sums[k] += data[addIndex + k] - data[removeIndex + k]
    }
  }
  return { width, height, data: out }
}

/** 亮度/对比度/饱和度/灰度逐像素处理，阴影方向与 CSS filter 常用参数一致。 */
export function adjustPixels(image: ImageCanvas, adjustments: Adjustments): ImageCanvas {
  const { width, height, data } = image
  const brightness = adjustments.brightness / 100
  const contrast = adjustments.contrast / 100
  const saturation = adjustments.saturation / 100
  const grayscale = adjustments.grayscale / 100
  if (brightness === 1 && contrast === 1 && saturation === 1 && grayscale === 0) return image
  const out = new Uint8Array(data.length)
  for (let i = 0; i < data.length; i += 4) {
    let r = data[i] * brightness
    let g = data[i + 1] * brightness
    let b = data[i + 2] * brightness
    r = (r - 128) * contrast + 128
    g = (g - 128) * contrast + 128
    b = (b - 128) * contrast + 128
    const luminance = 0.213 * r + 0.715 * g + 0.072 * b
    r = luminance + (r - luminance) * saturation
    g = luminance + (g - luminance) * saturation
    b = luminance + (b - luminance) * saturation
    const gray = 0.213 * r + 0.715 * g + 0.072 * b
    r += (gray - r) * grayscale
    g += (gray - g) * grayscale
    b += (gray - b) * grayscale
    out[i] = clamp(Math.round(r), 0, 255)
    out[i + 1] = clamp(Math.round(g), 0, 255)
    out[i + 2] = clamp(Math.round(b), 0, 255)
    out[i + 3] = data[i + 3]
  }
  return { width, height, data: out }
}

/** 使用盒式模糊近似 CSS blur(px)，只用于本地预览与导出。 */
export function blurImage(image: ImageCanvas, blur: number): ImageCanvas {
  const radius = Math.round(blur)
  if (radius <= 0) return image
  const safeRadius = Math.min(radius, 24)
  return boxBlurPass(boxBlurPass(image, safeRadius, true), safeRadius, false)
}

export type EditTransform = {
  rotation: 0 | 90 | 180 | 270
  flipX: boolean
  flipY: boolean
  adjustments: Adjustments
}

export function transformImage(image: ImageCanvas, transform: EditTransform): ImageCanvas {
  // 与云端 Canvas 的 translate → scale(flip) → rotate → drawImage 顺序一致：
  // 先旋转，再按画布方向水平/垂直翻转。
  let result = image
  if (transform.rotation === 90) result = rotateImage(result, 'cw')
  else if (transform.rotation === 180) result = rotateImage(result, 'half')
  else if (transform.rotation === 270) result = rotateImage(result, 'ccw')
  if (transform.flipX) result = flipImage(result, true)
  if (transform.flipY) result = flipImage(result, false)
  result = adjustPixels(result, transform.adjustments)
  if (transform.adjustments.blur > 0) result = blurImage(result, transform.adjustments.blur)
  return result
}

export type StitchLayoutMode = 'horizontal' | 'vertical' | 'grid' | 'subtitle'
export type GridAspect = '1:1' | '4:3' | '3:4' | '16:9'
export type GridFit = 'cover' | 'contain'
export type StitchOptions = {
  layout: StitchLayoutMode
  targetSize: number
  columns: number
  gap: number
  padding: number
  subtitleCropRatio: number
  gridAspect: GridAspect
  gridFit: GridFit
  transparentBackground: boolean
  backgroundColor: string
}
export type StitchItem = {
  index: number
  source: CropRect
  cell: CropRect
  draw: CropRect
  needsClip: boolean
}
export type StitchLayout = { width: number; height: number; items: StitchItem[] }

export const DEFAULT_STITCH_OPTIONS: StitchOptions = {
  layout: 'horizontal',
  targetSize: 480,
  columns: 3,
  gap: 24,
  padding: 24,
  subtitleCropRatio: 15,
  gridAspect: '1:1',
  gridFit: 'cover',
  transparentBackground: false,
  backgroundColor: '#f4f7f5',
}

export function gridAspectRatio(aspect: GridAspect): number {
  if (aspect === '4:3') return 4 / 3
  if (aspect === '3:4') return 3 / 4
  if (aspect === '16:9') return 16 / 9
  return 1
}

export function stitchTargetMax(sizes: { width: number; height: number }[], layout: StitchLayoutMode): number {
  if (!sizes.length) return 1600
  const values = layout === 'horizontal' ? sizes.map((s) => s.height) : sizes.map((s) => s.width)
  return Math.max(120, Math.round(Math.max(...values)))
}

export function buildStitchLayout(
  sizes: { width: number; height: number }[],
  options: StitchOptions,
): StitchLayout | null {
  if (!sizes.length) return null
  const gap = Math.max(0, options.gap)
  const padding = Math.max(0, options.padding)
  const targetSize = Math.max(40, options.targetSize)
  const items: StitchItem[] = []
  if (options.layout === 'horizontal') {
    let currentX = padding
    sizes.forEach((size, index) => {
      const ratio = size.width / size.height
      const drawWidth = targetSize * ratio
      items.push({
        index,
        source: { x: 0, y: 0, width: size.width, height: size.height },
        cell: { x: currentX, y: padding, width: drawWidth, height: targetSize },
        draw: { x: currentX, y: padding, width: drawWidth, height: targetSize },
        needsClip: false,
      })
      currentX += drawWidth + gap
    })
    return { width: currentX - gap + padding, height: targetSize + padding * 2, items }
  }
  if (options.layout === 'vertical') {
    let currentY = padding
    sizes.forEach((size, index) => {
      const ratio = size.height / size.width
      const drawHeight = targetSize * ratio
      items.push({
        index,
        source: { x: 0, y: 0, width: size.width, height: size.height },
        cell: { x: padding, y: currentY, width: targetSize, height: drawHeight },
        draw: { x: padding, y: currentY, width: targetSize, height: drawHeight },
        needsClip: false,
      })
      currentY += drawHeight + gap
    })
    return { width: targetSize + padding * 2, height: currentY - gap + padding, items }
  }
  if (options.layout === 'subtitle') {
    let currentY = padding
    const keepRatio = clamp(options.subtitleCropRatio, 0, 100) / 100
    sizes.forEach((size, index) => {
      const sourceHeight = index === 0 ? size.height : Math.max(1, Math.round(size.height * keepRatio))
      const sourceY = index === 0 ? 0 : size.height - sourceHeight
      const drawHeight = targetSize * (sourceHeight / size.width)
      items.push({
        index,
        source: { x: 0, y: sourceY, width: size.width, height: sourceHeight },
        cell: { x: padding, y: currentY, width: targetSize, height: drawHeight },
        draw: { x: padding, y: currentY, width: targetSize, height: drawHeight },
        needsClip: false,
      })
      currentY += drawHeight + gap
    })
    return { width: targetSize + padding * 2, height: currentY - gap + padding, items }
  }
  const columns = clamp(Math.round(options.columns), 1, 8)
  const aspect = gridAspectRatio(options.gridAspect)
  const cellWidth = targetSize
  const cellHeight = targetSize / aspect
  const rows = Math.ceil(sizes.length / columns)
  const width = padding * 2 + columns * cellWidth + Math.max(columns - 1, 0) * gap
  const height = padding * 2 + rows * cellHeight + Math.max(rows - 1, 0) * gap
  sizes.forEach((size, index) => {
    const row = Math.floor(index / columns)
    const column = index % columns
    const cellX = padding + column * (cellWidth + gap)
    const cellY = padding + row * (cellHeight + gap)
    const scale = options.gridFit === 'cover'
      ? Math.max(cellWidth / size.width, cellHeight / size.height)
      : Math.min(cellWidth / size.width, cellHeight / size.height)
    const drawWidth = size.width * scale
    const drawHeight = size.height * scale
    items.push({
      index,
      source: { x: 0, y: 0, width: size.width, height: size.height },
      cell: { x: cellX, y: cellY, width: cellWidth, height: cellHeight },
      draw: {
        x: cellX + (cellWidth - drawWidth) / 2,
        y: cellY + (cellHeight - drawHeight) / 2,
        width: drawWidth,
        height: drawHeight,
      },
      needsClip: options.gridFit === 'cover',
    })
  })
  return { width, height, items }
}

export function parseHexColor(value: string): [number, number, number] {
  const match = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(value.trim())
  if (!match) return [244, 247, 245]
  const hex = match[1]
  if (hex.length === 3) {
    return [parseInt(hex[0] + hex[0], 16), parseInt(hex[1] + hex[1], 16), parseInt(hex[2] + hex[2], 16)]
  }
  return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)]
}

function blendPixel(dst: Uint8Array, index: number, r: number, g: number, b: number, alpha: number) {
  if (alpha <= 0) return
  if (alpha >= 255) {
    dst[index] = r
    dst[index + 1] = g
    dst[index + 2] = b
    dst[index + 3] = 255
    return
  }
  const sa = alpha / 255
  const da = dst[index + 3] / 255
  const outA = sa + da * (1 - sa)
  if (outA <= 0) return
  dst[index] = Math.round((r * sa + dst[index] * da * (1 - sa)) / outA)
  dst[index + 1] = Math.round((g * sa + dst[index + 1] * da * (1 - sa)) / outA)
  dst[index + 2] = Math.round((b * sa + dst[index + 2] * da * (1 - sa)) / outA)
  dst[index + 3] = Math.round(outA * 255)
}

function sampleBilinear(image: ImageCanvas, x: number, y: number): [number, number, number, number] {
  const cx = clamp(x, 0, image.width - 1)
  const cy = clamp(y, 0, image.height - 1)
  const x0 = Math.floor(cx)
  const y0 = Math.floor(cy)
  const x1 = Math.min(image.width - 1, x0 + 1)
  const y1 = Math.min(image.height - 1, y0 + 1)
  const wx = cx - x0
  const wy = cy - y0
  const data = image.data
  const a = (y0 * image.width + x0) * 4
  const b = (y0 * image.width + x1) * 4
  const c = (y1 * image.width + x0) * 4
  const d = (y1 * image.width + x1) * 4
  const result: [number, number, number, number] = [0, 0, 0, 0]
  for (let k = 0; k < 4; k++) {
    const top = data[a + k] + (data[b + k] - data[a + k]) * wx
    const bottom = data[c + k] + (data[d + k] - data[c + k]) * wx
    result[k] = top + (bottom - top) * wy
  }
  return result
}

/** 把拼接布局真正画到 RGBA 画布上，返回可直接编码的像素。 */
export function renderStitch(images: ImageCanvas[], options: StitchOptions): ImageCanvas | null {
  const layout = buildStitchLayout(images, options)
  if (!layout) return null
  const width = Math.max(1, Math.round(layout.width))
  const height = Math.max(1, Math.round(layout.height))
  if (width * height > 64_000_000) throw Error('拼接结果像素过大，请调小目标尺寸、间距或列数')
  const out = new Uint8Array(width * height * 4)
  if (!options.transparentBackground) {
    const [r, g, b] = parseHexColor(options.backgroundColor)
    for (let i = 0; i < out.length; i += 4) {
      out[i] = r
      out[i + 1] = g
      out[i + 2] = b
      out[i + 3] = 255
    }
  }
  for (const item of layout.items) {
    const image = images[item.index]
    if (!image) continue
    const clip = item.needsClip ? item.cell : item.draw
    const x0 = Math.max(0, Math.floor(clip.x))
    const y0 = Math.max(0, Math.floor(clip.y))
    const x1 = Math.min(width, Math.ceil(clip.x + clip.width))
    const y1 = Math.min(height, Math.ceil(clip.y + clip.height))
    for (let y = y0; y < y1; y++) {
      const v = item.source.y + ((y + 0.5 - item.draw.y) / item.draw.height) * item.source.height - 0.5
      for (let x = x0; x < x1; x++) {
        const u = item.source.x + ((x + 0.5 - item.draw.x) / item.draw.width) * item.source.width - 0.5
        const [r, g, b, a] = sampleBilinear(image, u, v)
        blendPixel(out, (y * width + x) * 4, Math.round(r), Math.round(g), Math.round(b), Math.round(a))
      }
    }
  }
  return { width, height, data: out }
}
