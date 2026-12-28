import { Buffer } from 'buffer'
import { decode as jpegDecode, encode as jpegEncode } from 'jpeg-js'
import pako from 'pako'

// Hermes 没有 Node 的全局 Buffer，而上游 jpeg-js 的编码器会用 Buffer.from 返回字节。
const globalScope = globalThis as typeof globalThis & { Buffer?: typeof Buffer }
if (globalScope.Buffer === undefined) globalScope.Buffer = Buffer

/** 纯 JS 解码后的 RGBA 像素画布，每像素 4 字节（R、G、B、A）。 */
export type ImageCanvas = { width: number; height: number; data: Uint8Array }
export type ExportMime = 'image/png' | 'image/jpeg'
export type SourceImageFormat = 'png' | 'jpeg'
type DecodedJpeg = ImageCanvas & { exifBuffer?: Uint8Array; comments?: string[] }

/** 移动端 JS 解码的内存上限：约 2400 万像素（RGBA 约 96MB）。 */
export const MAX_IMAGE_PIXELS = 24_000_000

export function formatBytes(size: number): string {
  if (!Number.isFinite(size) || size <= 0) return '0 B'
  if (size < 1024) return Math.round(size) + ' B'
  if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB'
  if (size < 1024 * 1024 * 1024) return (size / 1024 / 1024).toFixed(1) + ' MB'
  return (size / 1024 / 1024 / 1024).toFixed(2) + ' GB'
}

export function mimeExtension(mime: string): string {
  if (mime === 'image/jpeg') return 'jpg'
  if (mime === 'image/png') return 'png'
  if (mime === 'image/webp') return 'webp'
  if (mime === 'image/avif') return 'avif'
  if (mime === 'image/gif') return 'gif'
  return 'bin'
}

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  let text = ''
  for (let i = 0; i < length; i++) text += String.fromCharCode(bytes[offset + i] || 0)
  return text
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  let total = 0
  for (const part of parts) total += part.length
  const out = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

function readU32(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0
  )
}

function writeU32(bytes: Uint8Array, offset: number, value: number) {
  bytes[offset] = (value >>> 24) & 255
  bytes[offset + 1] = (value >>> 16) & 255
  bytes[offset + 2] = (value >>> 8) & 255
  bytes[offset + 3] = value & 255
}

export function sniffSourceFormat(bytes: Uint8Array): SourceImageFormat | 'webp' | 'gif' | 'bmp' | 'other' {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) return 'png'
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg'
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') return 'webp'
  if (bytes.length >= 6 && (ascii(bytes, 0, 6) === 'GIF87a' || ascii(bytes, 0, 6) === 'GIF89a')) return 'gif'
  if (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d) return 'bmp'
  return 'other'
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 255] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length)
  writeU32(chunk, 0, data.length)
  for (let i = 0; i < 4; i++) chunk[4 + i] = type.charCodeAt(i)
  chunk.set(data, 8)
  writeU32(chunk, 8 + data.length, crc32(chunk.subarray(4, 8 + data.length)))
  return chunk
}

function decodePng(bytes: Uint8Array): ImageCanvas {
  let offset = 8
  let width = 0
  let height = 0
  let bitDepth = 0
  let colorType = 0
  let interlace = 0
  let palette: Uint8Array | null = null
  let transparency: Uint8Array | null = null
  const parts: Uint8Array[] = []
  while (offset + 12 <= bytes.length) {
    const length = readU32(bytes, offset)
    const type = ascii(bytes, offset + 4, 4)
    const start = offset + 8
    const end = start + length
    if (end + 4 > bytes.length) throw Error('PNG 数据块不完整')
    if (type === 'IHDR') {
      if (length < 13) throw Error('PNG 头信息无效')
      width = readU32(bytes, start)
      height = readU32(bytes, start + 4)
      bitDepth = bytes[start + 8]
      colorType = bytes[start + 9]
      interlace = bytes[start + 12]
    } else if (type === 'PLTE') palette = bytes.slice(start, end)
    else if (type === 'tRNS') transparency = bytes.slice(start, end)
    else if (type === 'IDAT') parts.push(bytes.subarray(start, end))
    else if (type === 'IEND') break
    offset = end + 4
  }
  if (!width || !height) throw Error('PNG 缺少尺寸信息')
  if (width * height > MAX_IMAGE_PIXELS) throw Error('图片超过 ' + Math.round(MAX_IMAGE_PIXELS / 1_000_000) + ' 百万像素，请先缩小后再导入')
  if (interlace !== 0) throw Error('暂不支持隔行扫描 PNG，请另存为普通 PNG 或 JPG 后再试')
  const channels = colorType === 0 ? 1 : colorType === 2 ? 3 : colorType === 3 ? 1 : colorType === 4 ? 2 : colorType === 6 ? 4 : 0
  if (!channels) throw Error('不支持的 PNG 色彩类型：' + colorType)
  if (![1, 2, 4, 8, 16].includes(bitDepth)) throw Error('不支持的 PNG 位深：' + bitDepth)
  if ((colorType === 2 || colorType === 4 || colorType === 6) && bitDepth < 8) throw Error('PNG 样本位深无效')
  if (colorType === 3 && !palette) throw Error('PNG 缺少调色板')
  const rowBytes = Math.ceil((width * channels * bitDepth) / 8)
  const bpp = Math.max(1, Math.ceil((channels * bitDepth) / 8))
  const expected = (rowBytes + 1) * height
  let inflated: Uint8Array
  try {
    inflated = pako.inflate(concatBytes(parts))
  } catch {
    throw Error('PNG 压缩数据无法解压，文件可能已损坏')
  }
  if (inflated.length < expected) throw Error('PNG 像素数据不完整')
  const out = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    const rowStart = y * (rowBytes + 1)
    const filter = inflated[rowStart]
    const current = inflated.subarray(rowStart + 1, rowStart + 1 + rowBytes)
    const previous = y > 0 ? inflated.subarray((y - 1) * (rowBytes + 1) + 1, (y - 1) * (rowBytes + 1) + 1 + rowBytes) : null
    for (let i = 0; i < rowBytes; i++) {
      const left = i >= bpp ? current[i - bpp] : 0
      const up = previous ? previous[i] : 0
      const upLeft = previous && i >= bpp ? previous[i - bpp] : 0
      let value = current[i]
      if (filter === 1) value = (value + left) & 255
      else if (filter === 2) value = (value + up) & 255
      else if (filter === 3) value = (value + ((left + up) >> 1)) & 255
      else if (filter === 4) {
        const p = left + up - upLeft
        const pa = Math.abs(p - left)
        const pb = Math.abs(p - up)
        const pc = Math.abs(p - upLeft)
        value = (value + (pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft)) & 255
      } else if (filter !== 0) throw Error('PNG 滤镜类型无效')
      current[i] = value
    }
    const rowOut = y * width * 4
    const sampleStep = bitDepth === 16 ? 2 : 1
    for (let x = 0; x < width; x++) {
      const o = rowOut + x * 4
      if (colorType === 6) {
        const s = x * 4 * sampleStep
        out[o] = current[s]
        out[o + 1] = current[s + sampleStep]
        out[o + 2] = current[s + 2 * sampleStep]
        out[o + 3] = current[s + 3 * sampleStep]
      } else if (colorType === 2) {
        const s = x * 3 * sampleStep
        out[o] = current[s]
        out[o + 1] = current[s + sampleStep]
        out[o + 2] = current[s + 2 * sampleStep]
        out[o + 3] = 255
      } else if (colorType === 4) {
        const s = x * 2 * sampleStep
        out[o] = out[o + 1] = out[o + 2] = current[s]
        out[o + 3] = current[s + sampleStep]
      } else if (colorType === 0) {
        let gray = 0
        if (bitDepth < 8) {
          const bit = x * bitDepth
          const shift = 8 - bitDepth - (bit % 8)
          gray = (current[bit >> 3] >> shift) & ((1 << bitDepth) - 1)
          gray = Math.round((gray * 255) / ((1 << bitDepth) - 1))
        } else if (bitDepth === 16) gray = current[x * 2]
        else gray = current[x]
        out[o] = out[o + 1] = out[o + 2] = gray
        out[o + 3] = 255
      } else {
        let index = 0
        if (bitDepth < 8) {
          const bit = x * bitDepth
          const shift = 8 - bitDepth - (bit % 8)
          index = (current[bit >> 3] >> shift) & ((1 << bitDepth) - 1)
        } else if (bitDepth === 16) index = current[x * 2]
        else index = current[x]
        out[o] = palette![index * 3] ?? 0
        out[o + 1] = palette![index * 3 + 1] ?? 0
        out[o + 2] = palette![index * 3 + 2] ?? 0
        out[o + 3] = transparency && index < transparency.length ? transparency[index] : 255
      }
    }
  }
  return { width, height, data: out }
}

export function encodePng(image: ImageCanvas): Uint8Array {
  const { width, height, data } = image
  const raw = new Uint8Array((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0
    raw.set(data.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1)
  }
  let compressed: Uint8Array
  try {
    compressed = pako.deflate(raw, { level: 6 })
  } catch {
    throw Error('PNG 压缩失败')
  }
  const ihdr = new Uint8Array(13)
  writeU32(ihdr, 0, width)
  writeU32(ihdr, 4, height)
  ihdr[8] = 8
  ihdr[9] = 6
  const signature = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  return concatBytes([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', new Uint8Array(0)),
  ])
}

function readExifOrientation(exif: Uint8Array | undefined): number {
  if (!exif || exif.length < 12) return 1
  let tiff = -1
  for (let i = 0; i + 8 <= Math.min(exif.length, 64); i++) {
    const little = exif[i] === 0x49 && exif[i + 1] === 0x49 && exif[i + 2] === 0x2a && exif[i + 3] === 0x00
    const big = exif[i] === 0x4d && exif[i + 1] === 0x4d && exif[i + 2] === 0x00 && exif[i + 3] === 0x2a
    if (little || big) {
      tiff = i
      break
    }
  }
  if (tiff < 0) return 1
  const little = exif[tiff] === 0x49
  const u16 = (offset: number) =>
    little ? exif[offset] | (exif[offset + 1] << 8) : (exif[offset] << 8) | exif[offset + 1]
  const u32 = (offset: number) =>
    little
      ? ((exif[offset] | (exif[offset + 1] << 8) | (exif[offset + 2] << 16) | (exif[offset + 3] << 24)) >>> 0)
      : ((exif[offset] << 24) | (exif[offset + 1] << 16) | (exif[offset + 2] << 8) | exif[offset + 3]) >>> 0
  const ifd = tiff + u32(tiff + 4)
  if (ifd + 2 > exif.length) return 1
  const count = u16(ifd)
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12
    if (entry + 12 > exif.length) break
    if (u16(entry) === 0x0112) {
      const value = u16(entry + 8)
      return value >= 1 && value <= 8 ? value : 1
    }
  }
  return 1
}

function flipHorizontal(image: ImageCanvas): ImageCanvas {
  const { width, height, data } = image
  const out = new Uint8Array(data.length)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const src = (y * width + x) * 4
      const dst = (y * width + (width - 1 - x)) * 4
      out.set(data.subarray(src, src + 4), dst)
    }
  }
  return { width, height, data: out }
}

function rotateQuarter(image: ImageCanvas, clockwise: boolean): ImageCanvas {
  const { width, height, data } = image
  const out = new Uint8Array(data.length)
  const nextWidth = height
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const nx = clockwise ? height - 1 - y : y
      const ny = clockwise ? x : width - 1 - x
      out.set(data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4), (ny * nextWidth + nx) * 4)
    }
  }
  return { width: height, height: width, data: out }
}

/** 按 EXIF Orientation（1~8）把像素摆正。 */
function applyOrientation(image: ImageCanvas, orientation: number): ImageCanvas {
  let result = image
  if (orientation === 2) result = flipHorizontal(result)
  else if (orientation === 3) result = rotateQuarter(rotateQuarter(result, true), true)
  else if (orientation === 4) {
    result = rotateQuarter(rotateQuarter(flipHorizontal(result), true), true)
  } else if (orientation === 5) {
    result = rotateQuarter(flipHorizontal(result), true)
  } else if (orientation === 6) result = rotateQuarter(result, true)
  else if (orientation === 7) result = rotateQuarter(flipHorizontal(rotateQuarter(result, true)), true)
  else if (orientation === 8) result = rotateQuarter(result, false)
  return result
}

export function decodeImage(bytes: Uint8Array): ImageCanvas {
  const format = sniffSourceFormat(bytes)
  if (format === 'webp' || format === 'gif' || format === 'bmp') {
    const label = format === 'webp' ? 'WebP' : format === 'gif' ? 'GIF' : 'BMP'
    throw Error('暂不支持 ' + label + ' 解码，请先用系统相册另存为 JPG 或 PNG 再试')
  }
  if (format !== 'png' && format !== 'jpeg') {
    throw Error('无法识别的图片格式（当前只支持 JPG、PNG）')
  }
  try {
    if (format === 'png') return decodePng(bytes)
    const decoded = jpegDecode(bytes, {
      useTArray: true,
      formatAsRGBA: true,
      tolerantDecoding: true,
      maxResolutionInMP: 64,
      maxMemoryUsageInMB: 384,
    }) as DecodedJpeg
    if (decoded.width * decoded.height > MAX_IMAGE_PIXELS) throw Error('图片过大，请先缩小后再导入')
    const image: ImageCanvas = { width: decoded.width, height: decoded.height, data: decoded.data }
    return applyOrientation(image, readExifOrientation(decoded.exifBuffer))
  } catch (error) {
    if (error instanceof Error && (error.message.includes('不支持') || error.message.includes('过大') || error.message.includes('像素') || error.message.includes('损坏'))) throw error
    throw Error('图片解码失败，请换一张 JPG 或 PNG')
  }
}

function flattenForJpeg(image: ImageCanvas): ImageCanvas {
  const { width, height, data } = image
  const out = new Uint8Array(data.length)
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3]
    if (alpha === 255) {
      out[i] = data[i]
      out[i + 1] = data[i + 1]
      out[i + 2] = data[i + 2]
    } else {
      out[i] = Math.round((data[i] * alpha + 255 * (255 - alpha)) / 255)
      out[i + 1] = Math.round((data[i + 1] * alpha + 255 * (255 - alpha)) / 255)
      out[i + 2] = Math.round((data[i + 2] * alpha + 255 * (255 - alpha)) / 255)
    }
    out[i + 3] = 255
  }
  return { width, height, data: out }
}

export function encodeImage(image: ImageCanvas, mime: ExportMime, quality = 92): Uint8Array {
  if (mime === 'image/png') return encodePng(image)
  if (mime === 'image/jpeg') {
    const encoded = jpegEncode(flattenForJpeg(image), Math.max(1, Math.min(100, Math.round(quality))))
    return encoded.data
  }
  throw Error('当前只支持导出 PNG、JPG')
}

export function hasTransparency(image: ImageCanvas): boolean {
  const { data } = image
  for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) return true
  return false
}

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

/** 纯 JS base64 编码，供 data URI 预览与文件系统写入使用。 */
export function bytesToBase64(bytes: Uint8Array): string {
  let out = ''
  let i = 0
  for (; i + 2 < bytes.length; i += 3) {
    const value = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2]
    out += BASE64_ALPHABET[(value >>> 18) & 63] + BASE64_ALPHABET[(value >>> 12) & 63] + BASE64_ALPHABET[(value >>> 6) & 63] + BASE64_ALPHABET[value & 63]
  }
  const remain = bytes.length - i
  if (remain === 1) {
    const value = bytes[i] << 16
    out += BASE64_ALPHABET[(value >>> 18) & 63] + BASE64_ALPHABET[(value >>> 12) & 63] + '=='
  } else if (remain === 2) {
    const value = (bytes[i] << 16) | (bytes[i + 1] << 8)
    out += BASE64_ALPHABET[(value >>> 18) & 63] + BASE64_ALPHABET[(value >>> 12) & 63] + BASE64_ALPHABET[(value >>> 6) & 63] + '='
  }
  return out
}
