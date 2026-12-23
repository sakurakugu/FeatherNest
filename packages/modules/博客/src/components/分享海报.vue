<script setup lang="ts">
/* global getComputedStyle, HTMLImageElement, HTMLCanvasElement, Image, CanvasRenderingContext2D, KeyboardEvent */
import { Icon } from '@iconify/vue'
import { ElButton, ElMessage } from 'element-plus'
import QRCode from 'qrcode'
import { nextTick, ref, watch } from 'vue'
import { 站点作者名 } from '../constants/siteProfile'
import { 构建樱花图标数据URL } from '../cherry-blossom'

const props = defineProps<{
  title: string
  author: string
  description?: string
  pubDate: string
  coverImage?: string | null
  url: string
  siteTitle: string
  avatar?: string | null
}>()

const showDialog = ref(false)
const posterImage = ref<string | null>(null)
const generating = ref(false)
const copied = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | null = null
const themeColor = ref('#e3769b')
const 文字深色 = '#1f2937'
const 通用头像字体 = `'Noto Sans SC', 'Microsoft YaHei', 'PingFang SC', 'Avenir Next', 'Hiragino Sans GB', sans-serif`

interface 海报资源 {
  qrImg: HTMLImageElement | null
  coverImg: HTMLImageElement | null
  avatarImg: HTMLImageElement | null
  logoImg: HTMLImageElement | null
}

interface 日期信息 {
  day: string
  month: string
  year: string
}

interface 海报布局 {
  scale: number
  width: number
  padding: number
  contentWidth: number
  coverHeight: number
  titleLines: string[]
  titleLineHeight: number
  descLines: string[]
  descLineHeight: number
  descHeight: number
  canvasHeight: number
}

function getThemeColor(): string {
  const el = document.createElement('div')
  el.style.color = 'var(--el-color-primary)'
  el.style.display = 'none'
  document.body.appendChild(el)
  const computed = getComputedStyle(el).color
  document.body.removeChild(el)
  return computed || themeColor.value
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => {
      if (!src.includes('images.weserv.nl')) {
        const proxyUrl = `https://images.weserv.nl/?url=${encodeURIComponent(src)}&output=png`
        const proxyImg = new Image()
        proxyImg.crossOrigin = 'anonymous'
        proxyImg.onload = () => resolve(proxyImg)
        proxyImg.onerror = () => resolve(null)
        proxyImg.src = proxyUrl
      } else {
        resolve(null)
      }
    }
    img.src = src
  })
}

function getLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const chars = text.split('')
  const lines: string[] = []
  let currentLine = ''
  for (const char of chars) {
    const width = ctx.measureText(currentLine + char).width
    if (width < maxWidth) {
      currentLine += char
    } else {
      lines.push(currentLine)
      currentLine = char
    }
  }
  if (currentLine) {
    lines.push(currentLine)
  }
  return lines
}

/** 文本过长时裁切并补省略号，对齐 Firefly 原版海报。 */
function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text

  const ellipsis = '...'
  const fittedChars = Array.from(text)
  while (fittedChars.length > 0 && ctx.measureText(`${fittedChars.join('')}${ellipsis}`).width > maxWidth) {
    fittedChars.pop()
  }

  return fittedChars.length > 0 ? `${fittedChars.join('')}${ellipsis}` : ellipsis
}

function 获取头像回退文字(text: string) {
  return text.trim().slice(0, 1).toUpperCase() || 'U'
}

function hexToRgb(color: string) {
  const value = color.trim()
  const match = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (!match) return null
  const hex = match[1].length === 3
    ? match[1].split('').map((char) => char + char).join('')
    : match[1]

  return {
    r: Number.parseInt(hex.slice(0, 2), 16),
    g: Number.parseInt(hex.slice(2, 4), 16),
    b: Number.parseInt(hex.slice(4, 6), 16),
  }
}

function 生成头像渐变色(primaryColor: string) {
  const rgb = hexToRgb(primaryColor)
  if (!rgb) {
    return {
      start: '#ec4899',
      end: '#f472b6',
    }
  }

  const 提亮 = (value: number, amount: number) => Math.min(255, Math.round(value + (255 - value) * amount))

  return {
    start: `rgb(${rgb.r} ${rgb.g} ${rgb.b})`,
    end: `rgb(${提亮(rgb.r, 0.24)} ${提亮(rgb.g, 0.24)} ${提亮(rgb.b, 0.24)})`,
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + width - radius, y)
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius)
  ctx.lineTo(x + width, y + height - radius)
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height)
  ctx.lineTo(x + radius, y + height)
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius)
  ctx.lineTo(x, y + radius)
  ctx.quadraticCurveTo(x, y, x + radius, y)
  ctx.closePath()
}

function 创建画布(width: number, height: number) {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('Canvas context not available')
  }

  canvas.width = width
  canvas.height = height
  return { canvas, ctx }
}

async function 加载海报资源(scale: number): Promise<海报资源> {
  const qrCodeUrl = await QRCode.toDataURL(props.url, {
    margin: 1,
    width: 100 * scale,
    color: { dark: '#000000', light: '#ffffff' },
  })

  const [qrImg, coverImg, avatarImg, logoImg] = await Promise.all([
    loadImage(qrCodeUrl),
    props.coverImage ? loadImage(props.coverImage) : Promise.resolve(null),
    props.avatar ? loadImage(props.avatar) : Promise.resolve(null),
    loadImage(构建樱花图标数据URL(文字深色)),
  ])

  return { qrImg, coverImg, avatarImg, logoImg }
}

function 解析发布日期(pubDate: string): 日期信息 | null {
  try {
    const d = new Date(pubDate)
    if (Number.isNaN(d.getTime())) {
      return null
    }

    return {
      day: d.getDate().toString().padStart(2, '0'),
      month: (d.getMonth() + 1).toString().padStart(2, '0'),
      year: d.getFullYear().toString(),
    }
  } catch {
    return null
  }
}

function 创建海报布局(
  ctx: CanvasRenderingContext2D,
  options: { scale: number; width: number; padding: number; hasCover: boolean },
): 海报布局 {
  const { scale, width, padding, hasCover } = options
  const contentWidth = width - padding * 2
  const coverHeight = (hasCover ? 200 : 64) * scale

  ctx.font = `700 ${24 * scale}px 'Roboto', sans-serif`
  const titleLines = getLines(ctx, props.title, contentWidth)
  const titleLineHeight = 30 * scale

  let descLines: string[] = []
  const descLineHeight = 25 * scale
  if (props.description) {
    ctx.font = `${14 * scale}px 'Roboto', sans-serif`
    descLines = getLines(ctx, props.description, contentWidth - 16 * scale).slice(0, 6)
  }

  const titleHeight = titleLines.length * titleLineHeight
  const descHeight = descLines.length > 0 ? descLines.length * descLineHeight : 0
  // 页脚高度 = 二维码 + 间距 + 说明文字
  const footerHeight = 112 * scale
  const canvasHeight = (
    coverHeight
    + padding
    + titleHeight
    + 16 * scale
    + (descHeight || 8 * scale)
    + 8 * scale
    + 8 * scale
    + footerHeight
    + 12 * scale
  )

  return {
    scale,
    width,
    padding,
    contentWidth,
    coverHeight,
    titleLines,
    titleLineHeight,
    descLines,
    descLineHeight,
    descHeight,
    canvasHeight,
  }
}

function 绘制海报背景(ctx: CanvasRenderingContext2D, layout: 海报布局) {
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, layout.width, layout.canvasHeight)

  ctx.save()
  ctx.globalAlpha = 0.1
  ctx.fillStyle = themeColor.value
  ctx.beginPath()
  ctx.arc(layout.width - 25 * layout.scale, 25 * layout.scale, 75 * layout.scale, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(10 * layout.scale, layout.canvasHeight - 10 * layout.scale, 50 * layout.scale, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function 绘制封面与日期(
  ctx: CanvasRenderingContext2D,
  layout: 海报布局,
  coverImg: HTMLImageElement | null,
  logoImg: HTMLImageElement | null,
  dateInfo: 日期信息 | null,
) {
  if (coverImg) {
    const imgRatio = coverImg.width / coverImg.height
    const targetRatio = layout.width / layout.coverHeight
    let sx: number
    let sy: number
    let sWidth: number
    let sHeight: number

    if (imgRatio > targetRatio) {
      sHeight = coverImg.height
      sWidth = sHeight * targetRatio
      sx = (coverImg.width - sWidth) / 2
      sy = 0
    } else {
      sWidth = coverImg.width
      sHeight = sWidth / targetRatio
      sx = 0
      sy = (coverImg.height - sHeight) / 2
    }
    ctx.drawImage(coverImg, sx, sy, sWidth, sHeight, 0, 0, layout.width, layout.coverHeight)
  } else {
    ctx.save()
    ctx.fillStyle = themeColor.value
    ctx.globalAlpha = 0.2
    ctx.fillRect(0, 0, layout.width, layout.coverHeight)
    ctx.restore()
  }

  // 顶部半透明信息栏：左侧 Logo + 站点名，右侧日期（对齐 Firefly 原版海报）
  const headerHeight = (coverImg ? 44 : 64) * layout.scale
  const headerCenterY = headerHeight / 2
  const dateText = dateInfo ? `${dateInfo.year}.${dateInfo.month}.${dateInfo.day}` : ''

  ctx.fillStyle = 'rgba(255, 255, 255, 0.76)'
  ctx.fillRect(0, 0, layout.width, headerHeight)

  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = 'rgba(31, 41, 55, 0.68)'
  ctx.font = `${11 * layout.scale}px 'Roboto', sans-serif`
  const dateWidth = dateText ? ctx.measureText(dateText).width : 0
  if (dateText) {
    ctx.fillText(dateText, layout.width - layout.padding, headerCenterY)
  }

  ctx.textAlign = 'left'
  ctx.fillStyle = 文字深色
  ctx.font = `700 ${16 * layout.scale}px 'Roboto', sans-serif`

  const logoBox = 22 * layout.scale
  const logoGap = 8 * layout.scale
  let logoW = 0
  let logoH = 0
  if (logoImg) {
    const ratio = logoImg.width && logoImg.height ? logoImg.width / logoImg.height : 1
    logoW = ratio >= 1 ? logoBox : logoBox * ratio
    logoH = ratio >= 1 ? logoBox / ratio : logoBox
  }
  const siteTitleX = logoImg ? layout.padding + logoW + logoGap : layout.padding
  const siteTitleText = fitText(
    ctx,
    props.siteTitle,
    layout.contentWidth - (siteTitleX - layout.padding) - (dateWidth > 0 ? dateWidth + 16 * layout.scale : 0),
  )
  if (logoImg) {
    // 以标题文字的实际字形高度作为居中基准，避免字体行高导致的视觉错位
    const metrics = ctx.measureText(siteTitleText)
    const ascent = metrics.actualBoundingBoxAscent
    const descent = metrics.actualBoundingBoxDescent
    const titleCenterY = Number.isFinite(ascent) && Number.isFinite(descent)
      ? headerCenterY + (descent - ascent) / 2
      : headerCenterY
    ctx.drawImage(logoImg, layout.padding, titleCenterY - logoH / 2, logoW, logoH)
  }
  ctx.fillText(siteTitleText, siteTitleX, headerCenterY)
}

function 绘制正文(ctx: CanvasRenderingContext2D, layout: 海报布局) {
  let drawY = layout.coverHeight + layout.padding

  ctx.textBaseline = 'top'
  ctx.textAlign = 'left'
  ctx.font = `700 ${24 * layout.scale}px 'Roboto', sans-serif`
  ctx.fillStyle = '#111827'
  layout.titleLines.forEach((line) => {
    ctx.fillText(line, layout.padding, drawY)
    drawY += layout.titleLineHeight
  })
  drawY += 16 * layout.scale - (layout.titleLineHeight - 24 * layout.scale)

  if (layout.descLines.length > 0) {
    ctx.fillStyle = '#e5e7eb'
    drawRoundedRect(ctx, layout.padding, drawY - 8 * layout.scale, 4 * layout.scale, layout.descHeight + 8 * layout.scale, 2 * layout.scale)
    ctx.fill()

    ctx.font = `${14 * layout.scale}px 'Roboto', sans-serif`
    ctx.fillStyle = '#4b5563'
    layout.descLines.forEach((line) => {
      ctx.fillText(line, layout.padding + 16 * layout.scale, drawY)
      drawY += layout.descLineHeight
    })
  } else {
    drawY += 8 * layout.scale
  }

  drawY += 8 * layout.scale
  ctx.beginPath()
  ctx.strokeStyle = '#f3f4f6'
  ctx.lineWidth = 1 * layout.scale
  ctx.moveTo(layout.padding, drawY)
  ctx.lineTo(layout.width - layout.padding, drawY)
  ctx.stroke()

  return drawY + 8 * layout.scale
}

function 生成头像画布(options: {
  size: number
  image: HTMLImageElement | null
  text: string
  primaryColor: string
  scale: number
}) {
  const { size, image, text, primaryColor, scale } = options
  const { canvas, ctx } = 创建画布(size, size)
  const center = size / 2

  if (image) {
    ctx.save()
    ctx.beginPath()
    ctx.arc(center, center, size / 2, 0, Math.PI * 2)
    ctx.closePath()
    ctx.clip()
    ctx.drawImage(image, 0, 0, size, size)
    ctx.restore()
  } else {
    const 渐变色 = 生成头像渐变色(primaryColor)
    const 渐变 = ctx.createLinearGradient(0, 0, size, size)
    渐变.addColorStop(0, 渐变色.start)
    渐变.addColorStop(1, 渐变色.end)
    ctx.fillStyle = 渐变
    ctx.beginPath()
    ctx.arc(center, center, size / 2, 0, Math.PI * 2)
    ctx.fill()

    ctx.fillStyle = '#ffffff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `700 ${26 * scale}px ${通用头像字体}`
    ctx.fillText(获取头像回退文字(text), center, center + 1 * scale)
  }

  ctx.beginPath()
  ctx.arc(center, center, size / 2, 0, Math.PI * 2)
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 2 * scale
  ctx.stroke()

  return canvas
}

function 绘制页脚(
  ctx: CanvasRenderingContext2D,
  layout: 海报布局,
  footerY: number,
  avatarCanvas: HTMLCanvasElement | null,
  qrImg: HTMLImageElement | null,
) {
  const textCenterY = footerY + 48 * layout.scale
  let authorTextX = layout.padding
  ctx.textBaseline = 'middle'

  // 只有本人作者才显示头像
  if (avatarCanvas) {
    const avatarSize = avatarCanvas.width
    ctx.drawImage(avatarCanvas, layout.padding, textCenterY - avatarSize / 2, avatarSize, avatarSize)
    authorTextX = layout.padding + avatarSize + 16 * layout.scale
  }

  ctx.fillStyle = '#9ca3af'
  ctx.font = `${12 * layout.scale}px 'Roboto', sans-serif`
  ctx.textAlign = 'left'
  ctx.fillText(avatarCanvas ? '作者' : '转载于作者', authorTextX, textCenterY - 13 * layout.scale)

  const qrSize = 96 * layout.scale
  const qrX = layout.width - layout.padding - qrSize

  ctx.fillStyle = '#1f2937'
  ctx.font = `700 ${20 * layout.scale}px 'Roboto', sans-serif`
  const authorMaxWidth = qrX - 24 * layout.scale - authorTextX
  ctx.fillText(fitText(ctx, props.author, authorMaxWidth), authorTextX, textCenterY + 9 * layout.scale)

  // 二维码放大，说明文字放在二维码下方
  ctx.fillStyle = '#ffffff'
  ctx.shadowColor = 'rgba(0, 0, 0, 0.05)'
  ctx.shadowBlur = 4 * layout.scale
  ctx.shadowOffsetY = 2 * layout.scale
  drawRoundedRect(ctx, qrX, footerY, qrSize, qrSize, 4 * layout.scale)
  ctx.fill()
  ctx.shadowColor = 'transparent'
  ctx.shadowBlur = 0
  ctx.shadowOffsetY = 0

  const qrInnerSize = 88 * layout.scale
  const qrPadding = (qrSize - qrInnerSize) / 2
  if (qrImg) {
    ctx.drawImage(qrImg, qrX + qrPadding, footerY + qrPadding, qrInnerSize, qrInnerSize)
  }

  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  ctx.fillStyle = '#9ca3af'
  ctx.font = `${10 * layout.scale}px 'Roboto', sans-serif`
  ctx.fillText(fitText(ctx, '扫码阅读文章', qrSize), qrX + qrSize / 2, footerY + qrSize + 6 * layout.scale)
}

async function generatePoster() {
  showDialog.value = true
  generating.value = true
  posterImage.value = null
  await nextTick()

  themeColor.value = getThemeColor()

  try {
    const scale = 2
    const width = 425 * scale
    const padding = 24 * scale

    const 资源 = await 加载海报资源(scale)
    const { canvas, ctx } = 创建画布(width, 1000 * scale)
    const 布局 = 创建海报布局(ctx, {
      scale,
      width,
      padding,
      hasCover: Boolean(资源.coverImg),
    })
    canvas.height = 布局.canvasHeight

    绘制海报背景(ctx, 布局)
    绘制封面与日期(ctx, 布局, 资源.coverImg, 资源.logoImg, 解析发布日期(props.pubDate))
    const footerY = 绘制正文(ctx, 布局)
    const 是否本人作者 = props.author.trim() === 站点作者名
    const 头像画布 = 是否本人作者
      ? 生成头像画布({
          size: 64 * scale,
          image: 资源.avatarImg,
          text: props.author,
          primaryColor: themeColor.value,
          scale,
        })
      : null
    绘制页脚(ctx, 布局, footerY, 头像画布, 资源.qrImg)

    posterImage.value = canvas.toDataURL('image/png')
  } catch (error) {
    console.error('生成文章海报失败', error)
  } finally {
    generating.value = false
  }
}

function downloadPoster() {
  if (!posterImage.value) return
  const a = document.createElement('a')
  a.href = posterImage.value
  a.download = `poster-${props.title.replace(/\s+/g, '-')}.png`
  a.click()
}

async function copyLink() {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(props.url)
    } else {
      const textarea = document.createElement('textarea')
      textarea.value = props.url
      textarea.style.position = 'fixed'
      textarea.style.left = '-9999px'
      document.body.appendChild(textarea)
      textarea.focus()
      textarea.select()
      const successful = document.execCommand('copy')
      document.body.removeChild(textarea)
      if (!successful) throw new Error('execCommand copy failed')
    }
    copied.value = true
    if (copiedTimer) clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => {
      copied.value = false
      copiedTimer = null
    }, 2000)
  } catch {
    ElMessage.error('复制失败，请手动复制链接')
  }
}

function closePosterPreview() {
  showDialog.value = false
}

function handleOverlayKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    closePosterPreview()
  }
}

watch(showDialog, (val) => {
  if (!val) {
    posterImage.value = null
  }
})
</script>

<template>
  <ElButton
    class="share-poster-btn"
    size="small"
    aria-label="分享文章"
    title="分享文章"
    @click="generatePoster"
  >
    <Icon icon="material-symbols:share" class="share-poster-btn-icon" />
  </ElButton>

  <Teleport to="body">
    <div
      v-if="showDialog"
      class="poster-overlay"
      tabindex="0"
      @click="closePosterPreview"
      @keydown="handleOverlayKeydown"
    >
      <div class="poster-modal" @click.stop>
        <div class="poster-dialog-body">
          <div class="poster-preview">
            <img v-if="posterImage" :src="posterImage" alt="分享海报" class="poster-img">
            <div v-else class="poster-loading">
              <div class="poster-spinner" :style="{ borderTopColor: themeColor }" />
              <span class="poster-loading-text">正在生成海报...</span>
            </div>
          </div>
        </div>

        <div class="poster-dialog-footer">
          <button
            type="button"
            class="poster-action-btn"
            @click="copyLink"
          >
            <Icon
              :icon="copied ? 'material-symbols:check' : 'material-symbols:link'"
              class="poster-action-icon"
            />
            <span>{{ copied ? '已复制' : '复制链接' }}</span>
          </button>
          <button
            type="button"
            class="poster-action-btn primary"
            :style="{ backgroundColor: themeColor }"
            :disabled="!posterImage"
            @click="downloadPoster"
          >
            <Icon icon="material-symbols:download" class="poster-action-icon" />
            <span>保存海报</span>
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.share-poster-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  padding: 0;
  color: var(--el-color-primary);
  border: none;
  border-radius: 0.375rem;
  background: rgba(var(--el-color-primary-rgb), 0.1);
  transition: color 0.15s ease, background-color 0.15s ease, transform 0.15s ease;
}

.share-poster-btn:hover {
  color: var(--el-color-primary);
  background: rgba(var(--el-color-primary-rgb), 0.16);
}

.dark .share-poster-btn {
  color: rgba(255, 255, 255, 0.92);
  background: rgba(var(--el-color-primary-rgb), 0.16);
}

.dark .share-poster-btn:hover {
  color: #fff;
  background: rgba(var(--el-color-primary-rgb), 0.22);
}

.share-poster-btn-icon {
  font-size: 1.25rem;
  line-height: 1;
}

.poster-overlay {
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(4px);
}

.poster-modal {
  display: flex;
  flex-direction: column;
  width: min(100%, 440px);
  max-height: 90vh;
  overflow-y: auto;
  background: #ffffff;
  border-radius: 1rem;
  box-shadow: 0 24px 48px rgba(0, 0, 0, 0.3);
}

.dark .poster-modal {
  background: #1f2937;
}

.poster-dialog-body {
  padding: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 200px;
  background: #f9fafb;
}

.dark .poster-dialog-body {
  background: #111827;
}

.poster-preview {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 200px;
}

.poster-img {
  display: block;
  max-width: 100%;
  height: auto;
  border-radius: 8px;
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.18);
}

.poster-loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 40px;
  color: #e5e7eb;
}

.poster-spinner {
  width: 32px;
  height: 32px;
  border: 3px solid #e5e7eb;
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

.dark .poster-spinner {
  border-color: #334155;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.poster-loading-text {
  font-size: 0.875rem;
  color: currentColor;
}

.poster-dialog-footer {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  padding: 16px;
  border-top: 1px solid #f3f4f6;
}

.dark .poster-dialog-footer {
  border-top-color: #374151;
}

.poster-action-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  width: 100%;
  min-height: 48px;
  margin: 0;
  padding: 0.75rem 1rem;
  border: none;
  border-radius: 0.75rem;
  font-size: 0.95rem;
  font-weight: 500;
  color: #374151;
  background: #f3f4f6;
  cursor: pointer;
  transition: background-color 0.15s ease, transform 0.15s ease, filter 0.15s ease;
}

.poster-action-btn:hover {
  background: #e5e7eb;
}

.poster-action-btn:active:not(:disabled) {
  transform: scale(0.98);
}

.poster-action-btn.primary {
  color: #ffffff;
  box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -4px rgba(0, 0, 0, 0.1);
}

.poster-action-btn.primary:hover {
  background: transparent;
  filter: brightness(0.9);
}

.poster-action-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.dark .poster-action-btn {
  color: #e5e7eb;
  background: #374151;
}

.dark .poster-action-btn:hover {
  background: #4b5563;
}

.dark .poster-action-btn.primary:hover {
  background: transparent;
}

.poster-action-icon {
  font-size: 1.25rem;
}
</style>
