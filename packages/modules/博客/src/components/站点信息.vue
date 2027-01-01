<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { 格式化站点日期时间 } from '@feathernest/domain/site-config'
import { computed, onMounted, ref } from 'vue'
import { 使用站点内容存储 } from '../site-content'

/** 当前环境为生产或开发构建。 */
const 构建平台 = import.meta.env.DEV ? '开发环境' : '生产环境'

interface 浏览器识别结果 {
  name: string
  version: string
}

interface 浏览器匹配规则项 {
  pattern: RegExp
  name: string
  /** User-Agent Client Hints 的品牌关键词；不支持 UA-CH 的浏览器不填。 */
  高熵品牌?: string
}

interface 浏览器高熵数据 {
  getHighEntropyValues?: (hints: string[]) => Promise<{
    fullVersionList?: { brand: string; version: string }[]
    platformVersion?: string
  }>
}

type 设备类型 = '手机' | '平板' | '电脑'

interface 系统识别结果 {
  设备: 设备类型
  名称: string
  版本: string
}

const 设备图标: Record<设备类型, string> = {
  手机: 'material-symbols:smartphone-outline',
  平板: 'material-symbols:tablet-outline',
  电脑: 'material-symbols:computer-outline',
}

function 取客户端数据() {
  if (typeof navigator === 'undefined') return undefined
  return (navigator as Navigator & { userAgentData?: 浏览器高熵数据 }).userAgentData
}

/** 从 User-Agent 中粗略识别浏览器与系统，用于站点信息展示。 */
const 浏览器匹配规则: 浏览器匹配规则项[] = [
  { pattern: /Edg\/([\d.]+)/, name: 'Edge', 高熵品牌: 'Edge' },
  { pattern: /OPR\/([\d.]+)/, name: 'Opera', 高熵品牌: 'Opera' },
  { pattern: /Firefox\/([\d.]+)/, name: 'Firefox' },
  { pattern: /Chrome\/([\d.]+)/, name: 'Chrome', 高熵品牌: 'Chrome' },
  { pattern: /Version\/([\d.]+).*Safari/, name: 'Safari' },
]

function 识别浏览器(userAgent: string): 浏览器识别结果 {
  const 规则 = 浏览器匹配规则.find((item) => item.pattern.test(userAgent))
  if (!规则) return { name: '未知浏览器', version: '' }
  const version = userAgent.match(规则.pattern)?.[1] ?? ''
  return { name: 规则.name, version }
}

/** 去掉版本号末尾多余的 .0，如 15.0.0 → 15。 */
function 规范版本号(value: string) {
  const parts = value.trim().split('.')
  while (parts.length > 1 && parts[parts.length - 1] === '0') parts.pop()
  return parts.join('.')
}

/** 根据 User-Agent 判断设备类型；iPadOS 的 Safari 使用 Mac 风格 UA，需要结合触控点数识别。 */
function 识别设备类型(userAgent: string): 设备类型 {
  if (/iPhone|iPod/i.test(userAgent)) return '手机'
  if (/iPad/i.test(userAgent)) return '平板'
  if (/Android/i.test(userAgent)) return /Mobile/i.test(userAgent) ? '手机' : '平板'
  if (/Macintosh/i.test(userAgent) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1) {
    return '平板'
  }
  return '电脑'
}

function 识别系统(userAgent: string): 系统识别结果 {
  const 设备 = 识别设备类型(userAgent)
  if (/Android/i.test(userAgent)) {
    const 匹配 = userAgent.match(/Android\s+([\d.]+)/i)
    // Chromium 的 UA 已将 Android 版本统一缩减为 10，存在 UA-CH 时等 platformVersion 补全。
    const 版本 = 取客户端数据() ? '' : 匹配?.[1] ?? ''
    return { 设备, 名称: 'Android', 版本 }
  }
  if (/iPhone|iPad|iPod/i.test(userAgent)) {
    const 匹配 = userAgent.match(/OS\s+(\d+(?:[._]\d+)*)\s+like\s+Mac\s+OS\s+X/i)
    return {
      设备,
      名称: 设备 === '平板' ? 'iPadOS' : 'iOS',
      版本: 匹配?.[1]?.replace(/_/g, '.') ?? '',
    }
  }
  if (/Windows NT/i.test(userAgent)) return { 设备: '电脑', 名称: 'Windows', 版本: '' }
  if (/Mac OS X/i.test(userAgent)) {
    return { 设备, 名称: 设备 === '平板' ? 'iPadOS' : 'macOS', 版本: '' }
  }
  if (/CrOS/i.test(userAgent)) return { 设备: '电脑', 名称: 'ChromeOS', 版本: '' }
  if (/Linux/i.test(userAgent)) return { 设备: '电脑', 名称: 'Linux', 版本: '' }
  return { 设备, 名称: '未知系统', 版本: '' }
}

function 格式化构建时间(value: string) {
  return 格式化站点日期时间(value) || value
}

const 展开详情 = ref(false)
const siteContent = 使用站点内容存储()

const 浏览器 = ref<浏览器识别结果>(
  typeof navigator === 'undefined' ? { name: '未知浏览器', version: '' } : 识别浏览器(navigator.userAgent),
)
const 浏览器展示 = computed(() =>
  [浏览器.value.name, 浏览器.value.version].filter(Boolean).join(' '),
)
const 系统 = ref<系统识别结果>(
  typeof navigator === 'undefined'
    ? { 设备: '电脑', 名称: '未知系统', 版本: '' }
    : 识别系统(navigator.userAgent),
)
const 系统展示 = computed(() =>
  [系统.value.设备, 系统.value.名称, 系统.value.版本].filter(Boolean).join(' '),
)
const 系统图标 = computed(() => 设备图标[系统.value.设备])

/** 补全浏览器和系统版本号：Chromium 内核通过 UA-CH 获取，Firefox/Safari 的 UA 本身带完整版本。 */
async function 补全客户端信息() {
  const 数据 = 取客户端数据()
  const 获取 = 数据?.getHighEntropyValues
  if (!数据 || !获取) return
  try {
    const { fullVersionList, platformVersion } = await 获取.call(数据, [
      'fullVersionList',
      'platformVersion',
    ])
    const 规则 = 浏览器匹配规则.find((item) => item.name === 浏览器.value.name)
    const 品牌关键词 = 规则?.高熵品牌
    if (品牌关键词 && fullVersionList) {
      const 匹配 = fullVersionList.find((item) => item.brand.includes(品牌关键词))
      if (匹配?.version) 浏览器.value = { name: 浏览器.value.name, version: 匹配.version }
    }
    if (platformVersion) 补全系统版本(platformVersion)
  } catch (error) {
    console.warn('[站点信息] 获取完整版本号失败，继续使用 User-Agent 中的版本号', error)
  }
}

function 补全系统版本(platformVersion: string) {
  const 当前 = 系统.value
  if (当前.名称 === 'Windows') {
    const 主版本 = Number.parseInt(platformVersion, 10)
    if (!Number.isFinite(主版本) || 主版本 < 1) return
    // Chromium 约定 Windows 11 起始 platformVersion 为 13。
    系统.value = { ...当前, 版本: 主版本 >= 13 ? '11' : '10' }
    return
  }
  if (['Android', 'macOS', 'Linux'].includes(当前.名称)) {
    const 版本 = 规范版本号(platformVersion)
    if (版本) 系统.value = { ...当前, 版本 }
  }
}

/** 站点配置的备案域名，按当前访问域名定位初始项，之后可点击循环切换。 */
const 已配置域名 = computed(() =>
  siteContent.content.footer.beian_list
    .map((item) => item.domain.trim().toLowerCase())
    .filter(Boolean),
)
const 访问域名 = typeof window === 'undefined' ? '' : window.location.hostname.toLowerCase()
const 初始域名索引 = computed(() => 已配置域名.value.findIndex((domain) => 访问域名.endsWith(domain)))
/** 匹配不到配置域名时先显示真实访问域名，并把它也放进切换列表，方便切回。 */
const 可展示域名 = computed(() =>
  初始域名索引.value >= 0
    ? 已配置域名.value
    : [访问域名, ...已配置域名.value].filter(Boolean),
)
const 当前域名索引 = ref(Math.max(0, 初始域名索引.value))
const 可切换域名 = computed(() => 可展示域名.value.length > 1)
const 当前域名 = computed(() => 可展示域名.value[当前域名索引.value] ?? 'unknown')

function 切换域名() {
  if (!可切换域名.value) return
  当前域名索引.value = (当前域名索引.value + 1) % 可展示域名.value.length
}

onMounted(() => {
  void 补全客户端信息()
})

const 构建时间 = computed(() => {
  const value = import.meta.env.VITE_BUILD_TIME
  return typeof value === 'string' ? 格式化构建时间(value) : ''
})

const 主要信息 = computed(() => {
  const items: { icon: string; label: string; value: string; href?: string }[] = [
    { icon: 'material-symbols:cloud-outline', label: '构建平台', value: 构建平台 },
    { icon: 'mdi:feather', label: '博客系统', value: 'FeatherNest', href: 'https://github.com/sakurakugu/FeatherNest' },
  ]
  const license = siteContent.content.license
  if (license.name.trim()) {
    items.push({
      icon: 'material-symbols:copyright-outline',
      label: '文章许可',
      value: license.name,
      href: license.url.trim() || undefined,
    })
  }
  return items
})

interface 站点详情项 {
  icon: string
  label: string
  value: string
  fullWidth?: boolean
  /** 是否可点击切换站点域名。 */
  switchable?: boolean
}

const 详情信息 = computed<站点详情项[]>(() => [
  { icon: 'material-symbols:language', label: '当前域名', value: 当前域名.value, fullWidth: true, switchable: true },
  { icon: 'material-symbols:view-in-ar-rounded', label: '前端框架', value: 'Vue 3' },
  { icon: 'material-symbols:link-rounded', label: '路由', value: 'Vue Router' },
  { icon: 'material-symbols:widgets-outline', label: 'UI 组件', value: 'Element Plus' },
  { icon: 'material-symbols:bolt-rounded', label: '构建工具', value: 'Vite' },
  { icon: 'material-symbols:computer-outline', label: '浏览器', value: 浏览器展示.value, fullWidth: true },
  { icon: 系统图标.value, label: '系统', value: 系统展示.value, fullWidth: true },
  { icon: 'material-symbols:build-outline', label: '构建时间', value: 构建时间.value || '未知', fullWidth: true },
])

</script>

<template>
  <div class="widget-card">
    <div class="widget-header">
      <span>站点信息</span>
    </div>
    <div class="site-info-body">
      <div class="site-info-main">
        <div v-for="item in 主要信息" :key="item.label" class="site-info-row">
          <div class="site-info-left">
            <span class="site-info-icon"><Icon :icon="item.icon" /></span>
            <span class="site-info-label">{{ item.label }}</span>
          </div>
          <a
            v-if="item.href"
            class="site-info-value site-info-link"
            :href="item.href"
            target="_blank"
            rel="noopener noreferrer"
            :title="item.value"
          >{{ item.value }}</a>
          <span v-else class="site-info-value" :title="item.value">{{ item.value }}</span>
        </div>
      </div>

      <div class="site-info-detail" :class="{ 'is-expanded': 展开详情 }">
        <div class="site-info-grid">
          <template v-for="item in 详情信息" :key="item.label">
            <button
              v-if="item.switchable"
              type="button"
              class="site-info-cell site-info-cell-switchable is-full"
              :disabled="!可切换域名"
              :title="可切换域名 ? `当前显示 ${item.value}，点击切换域名` : item.value"
              :aria-label="可切换域名 ? `切换站点域名，当前为 ${item.value}` : item.value"
              @click="切换域名"
            >
              <span class="site-info-cell-icon"><Icon :icon="item.icon" /></span>
              <span class="site-info-cell-label">{{ item.label }}</span>
              <span class="site-info-cell-value site-info-cell-value-switchable">
                <span class="site-info-domain-text">{{ item.value }}</span>
                <Icon
                  v-if="可切换域名"
                  icon="material-symbols:swap-horiz-rounded"
                  class="site-info-domain-switch-icon"
                />
              </span>
            </button>
            <div
              v-else
              class="site-info-cell"
              :class="{ 'is-full': item.fullWidth }"
            >
              <span class="site-info-cell-icon"><Icon :icon="item.icon" /></span>
              <span class="site-info-cell-label">{{ item.label }}</span>
              <span class="site-info-cell-value" :title="item.value">{{ item.value }}</span>
            </div>
          </template>
        </div>
      </div>

      <button
        type="button"
        class="site-info-toggle"
        :aria-expanded="展开详情"
        @click="展开详情 = !展开详情"
      >
        <Icon
          :icon="展开详情 ? 'material-symbols:keyboard-arrow-up-rounded' : 'material-symbols:keyboard-arrow-down-rounded'"
          class="site-info-toggle-icon"
        />
        <span>{{ 展开详情 ? '收起构建信息' : '展开构建信息' }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.widget-card {
  background: var(--card-bg-transparent);
  border-radius: var(--radius-large);
  overflow: hidden;
  transition: transform 0.2s, box-shadow 0.2s, background-color 0.2s, border-color 0.2s;
  border: 1px solid rgba(255, 255, 255, 0.45);
  backdrop-filter: blur(18px);
  box-shadow: 0 12px 28px rgba(148, 163, 184, 0.14);
}

.dark .widget-card {
  border-color: rgba(148, 163, 184, 0.16);
  box-shadow: 0 12px 28px rgba(2, 6, 23, 0.28);
}

.widget-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 18px 36px rgba(148, 163, 184, 0.18);
}

.dark .widget-card:hover {
  box-shadow: 0 18px 36px rgba(2, 6, 23, 0.35);
}

.widget-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0;
  font-weight: 700;
  font-size: 1.125rem;
  color: var(--text-primary);
  position: relative;
  margin-left: 32px;
  margin-top: 16px;
  margin-bottom: 8px;
  border-bottom: none;
}

.widget-header::before {
  content: '';
  position: absolute;
  left: -16px;
  top: 5.5px;
  width: 4px;
  height: 16px;
  border-radius: 2px;
  background: var(--primary);
}

.site-info-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 4px 12px 12px;
}

.site-info-main {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.site-info-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 8px 8px 12px;
  border-radius: 8px;
  transition: background-color 0.2s;
}

.site-info-row:hover {
  background: rgba(0, 0, 0, 0.03);
}

.dark .site-info-row:hover {
  background: rgba(255, 255, 255, 0.04);
}

.site-info-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.site-info-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 1.2rem;
  color: var(--primary);
  flex-shrink: 0;
}

.site-info-label {
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--text-secondary);
  white-space: nowrap;
}

.site-info-value {
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--text-primary);
  text-align: right;
  max-width: 55%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-decoration: none;
}

.site-info-link:hover {
  color: var(--primary);
}

.site-info-detail {
  display: grid;
  grid-template-rows: 0fr;
  overflow: hidden;
  transition: grid-template-rows 0.25s ease;
}

.site-info-detail.is-expanded {
  grid-template-rows: 1fr;
}

.site-info-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  min-height: 0;
  overflow: hidden;
  padding: 2px;
}

.site-info-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 8px 4px;
  border-radius: 8px;
  background: rgba(127, 127, 127, 0.07);
  min-width: 0;
}

.site-info-cell.is-full {
  grid-column: span 2;
}

.site-info-cell-switchable {
  width: 100%;
  border: 0;
  font: inherit;
  color: inherit;
  cursor: pointer;
  transition: background-color 0.2s;
}

.site-info-cell-switchable:not(:disabled):hover {
  background: color-mix(in srgb, var(--primary) 12%, transparent);
}

.site-info-cell-switchable:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 2px;
}

.site-info-cell-switchable:disabled {
  cursor: default;
}

.site-info-cell-icon {
  display: inline-flex;
  font-size: 1.05rem;
  color: var(--primary);
}

.site-info-cell-label {
  font-size: 0.7rem;
  color: var(--text-tertiary);
}

.site-info-cell-value {
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--text-primary);
  text-align: center;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.site-info-cell-value-switchable {
  position: relative;
  display: inline-block;
  max-width: calc(100% - 20px);
  overflow: visible;
  text-overflow: clip;
}

.site-info-domain-text {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.site-info-domain-switch-icon {
  position: absolute;
  top: 50%;
  left: calc(100% + 4px);
  font-size: 0.9rem;
  color: var(--text-tertiary);
  transform: translateY(-50%);
  transition: color 0.2s, transform 0.2s;
  pointer-events: none;
}

.site-info-cell-switchable:not(:disabled):hover .site-info-domain-switch-icon {
  color: var(--primary);
  transform: translateY(-50%) rotate(180deg);
}

.site-info-toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  width: 100%;
  padding: 6px 8px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--primary);
  font-size: 0.8125rem;
  cursor: pointer;
  transition: background-color 0.2s;
}

.site-info-toggle:hover {
  background: var(--btn-plain-bg-hover);
}

.site-info-toggle-icon {
  font-size: 1.25rem;
}
</style>
