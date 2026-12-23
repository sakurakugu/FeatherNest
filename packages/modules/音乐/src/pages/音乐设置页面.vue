<script setup lang="ts">
import { Check, Connection, Plus, Refresh, Top, Bottom, Delete } from '@element-plus/icons-vue'
import { 获取API错误消息 } from '@feathernest/api'
import { 格式化完整时间 } from '@feathernest/ui'
import '@feathernest/ui/styles/manager.css'
import {
  ElAlert,
  ElButton,
  ElIcon,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElRadioButton,
  ElRadioGroup,
  ElSelect,
  ElSlider,
  ElSwitch,
  ElTag,
} from 'element-plus'
import { computed, onMounted, reactive, ref } from 'vue'
import { 获取音乐设置, 更新音乐设置, 预览音乐歌单 } from '../adminApi'
import type {
  MusicMode,
  MusicMetingType,
  MusicPlatform,
  MusicPlayMode,
  音乐歌单预览响应,
  音乐设置更新,
} from '../types'

type 本地歌曲表单 = {
  name: string
  artist: string
  url: string
  cover: string
  lrc: string
}

const 平台选项: Array<{ value: MusicPlatform; label: string }> = [
  { value: 'netease', label: '网易云音乐' },
  { value: 'tencent', label: 'QQ 音乐' },
  { value: 'kugou', label: '酷狗音乐' },
  { value: 'xiami', label: '虾米音乐' },
  { value: 'baidu', label: '百度音乐' },
]

const 类型选项: Array<{ value: MusicMetingType; label: string }> = [
  { value: 'playlist', label: '歌单' },
  { value: 'song', label: '单曲' },
  { value: 'album', label: '专辑' },
  { value: 'search', label: '搜索关键词' },
  { value: 'artist', label: '艺术家' },
]

const 播放模式选项: Array<{ value: MusicPlayMode; label: string }> = [
  { value: 'list', label: '列表循环' },
  { value: 'one', label: '单曲循环' },
  { value: 'random', label: '随机播放' },
]

const 默认接口模板 = 'https://api.i-meto.com/meting/api?server=:server&type=:type&id=:id&r=:r'

const loading = ref(true)
const loadError = ref(false)
const saving = ref(false)
const 预览中 = ref(false)
const 最近保存 = ref<string | null>(null)
const 已保存快照 = ref('')
const 已配置令牌 = ref(false)
const 预览结果 = ref<音乐歌单预览响应 | null>(null)

const form = reactive({
  mode: 'meting' as MusicMode,
  volume: 0.7,
  play_mode: 'list' as MusicPlayMode,
  show_lyrics: true,
  api: 默认接口模板,
  server: 'netease' as MusicPlatform,
  type: 'playlist' as MusicMetingType,
  id: '',
  auth: '',
  clearAuth: false,
  fallbackApisText: '',
  cacheTtlSeconds: 600,
})

const localPlaylist = ref<本地歌曲表单[]>([])

const 有未保存修改 = computed(() => (
  已保存快照.value !== '' && 当前快照() !== 已保存快照.value
))

function 当前快照(): string {
  return JSON.stringify({
    ...form,
    localPlaylist: localPlaylist.value,
  })
}

function 解析备用接口(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
}

function 整理本地歌单(): 本地歌曲表单[] {
  return localPlaylist.value.map((song) => ({
    name: song.name.trim(),
    artist: song.artist.trim(),
    url: song.url.trim(),
    cover: song.cover.trim(),
    lrc: song.lrc.trim(),
  }))
}

function 应用设置(data: Awaited<ReturnType<typeof 获取音乐设置>>): void {
  form.mode = data.mode
  form.volume = data.volume
  form.play_mode = data.play_mode
  form.show_lyrics = data.show_lyrics
  form.api = data.meting.api
  form.server = data.meting.server
  form.type = data.meting.type
  form.id = data.meting.id
  form.auth = ''
  form.clearAuth = false
  form.fallbackApisText = data.meting.fallback_apis.join('\n')
  form.cacheTtlSeconds = data.meting.cache_ttl_seconds
  已配置令牌.value = data.meting.auth_configured
  localPlaylist.value = data.local_playlist.map((song) => ({ ...song }))
  最近保存.value = data.updated_at
  已保存快照.value = 当前快照()
  预览结果.value = null
}

async function 加载设置(): Promise<void> {
  loading.value = true
  try {
    const data = await 获取音乐设置()
    应用设置(data)
    loadError.value = false
    console.info('[音乐播放器] 配置加载完成', { updated_at: data.updated_at })
  } catch (error) {
    loadError.value = true
    console.error('[音乐播放器] 配置加载失败', error)
    ElMessage.error(获取API错误消息(error, '音乐播放器配置加载失败'))
  } finally {
    loading.value = false
  }
}

function 构造在线参数() {
  const 参数: {
    api: string
    server: MusicPlatform
    type: MusicMetingType
    id: string
    fallback_apis: string[]
    auth?: string
  } = {
    api: form.api.trim(),
    server: form.server,
    type: form.type,
    id: form.id.trim(),
    fallback_apis: 解析备用接口(form.fallbackApisText),
  }
  if (form.clearAuth) {
    参数.auth = ''
  } else if (form.auth.trim()) {
    参数.auth = form.auth.trim()
  }
  return 参数
}

async function 保存设置(): Promise<void> {
  saving.value = true
  try {
    const payload: 音乐设置更新 = {
      mode: form.mode,
      volume: Math.min(1, Math.max(0, Number(form.volume) || 0)),
      play_mode: form.play_mode,
      show_lyrics: form.show_lyrics,
      meting: {
        ...构造在线参数(),
        cache_ttl_seconds: Math.max(0, Math.round(Number(form.cacheTtlSeconds) || 0)),
      },
      local_playlist: 整理本地歌单(),
    }
    const data = await 更新音乐设置(payload)
    应用设置(data)
    ElMessage.success('音乐播放器配置已保存')
    console.info('[音乐播放器] 配置保存成功', { updated_at: data.updated_at })
  } catch (error) {
    console.error('[音乐播放器] 配置保存失败', error)
    ElMessage.error(获取API错误消息(error, '音乐播放器配置保存失败'))
  } finally {
    saving.value = false
  }
}

async function 测试在线歌单(): Promise<void> {
  预览中.value = true
  try {
    const 结果 = await 预览音乐歌单(构造在线参数())
    预览结果.value = 结果
    if (结果.ok) {
      ElMessage.success(结果.message)
    } else {
      ElMessage.warning(结果.message)
    }
    console.info('[音乐播放器] 在线歌单测试完成', {
      ok: 结果.ok,
      count: 结果.count,
      message: 结果.message,
    })
  } catch (error) {
    console.error('[音乐播放器] 在线歌单测试失败', error)
    ElMessage.error(获取API错误消息(error, '在线歌单测试失败'))
  } finally {
    预览中.value = false
  }
}

function 输入令牌(): void {
  form.clearAuth = false
}

function 清除令牌(): void {
  form.auth = ''
  form.clearAuth = true
  已配置令牌.value = false
}

function 添加歌曲(): void {
  localPlaylist.value.push({
    name: '',
    artist: '',
    url: '',
    cover: '',
    lrc: '',
  })
}

function 删除歌曲(index: number): void {
  localPlaylist.value.splice(index, 1)
}

function 上移歌曲(index: number): void {
  if (index <= 0) return
  const list = localPlaylist.value
  const current = list[index]
  const previous = list[index - 1]
  if (!current || !previous) return
  list.splice(index - 1, 2, current, previous)
}

function 下移歌曲(index: number): void {
  const list = localPlaylist.value
  if (index < 0 || index >= list.length - 1) return
  const current = list[index]
  const next = list[index + 1]
  if (!current || !next) return
  list.splice(index, 2, next, current)
}

function 切换模式(mode: MusicMode): void {
  form.mode = mode
}

onMounted(加载设置)
</script>

<template>
  <div class="manager-page music-page">
    <header class="manager-head">
      <div>
        <h1>
          音乐播放器
          <ElTag v-if="有未保存修改" type="warning" size="small">未保存</ElTag>
        </h1>
        <p>配置前台音乐播放器使用的在线歌单或本地歌曲；保存后前台刷新即生效。</p>
      </div>
      <div class="manager-head-actions">
        <ElButton class="manager-create" :loading="loading" @click="加载设置">
          <ElIcon><Refresh /></ElIcon>
          <span>刷新</span>
        </ElButton>
        <ElButton type="primary" class="manager-create" :loading="saving" @click="保存设置">
          <ElIcon><Check /></ElIcon>
          <span>保存配置</span>
        </ElButton>
      </div>
    </header>

    <ElAlert
      v-if="loadError"
      class="music-alert"
      title="音乐播放器配置加载失败，请点右上角「刷新」重试"
      type="error"
      :closable="false"
      show-icon
    />

    <div v-else v-loading="loading" class="music-grid">
      <div class="music-main">
        <section class="music-panel">
          <header>
            <strong>播放来源</strong>
            <span class="music-panel-meta">前台播放器与侧边栏音乐卡片共用这份歌单</span>
          </header>

          <ElRadioGroup
            :model-value="form.mode"
            @update:model-value="(value) => 切换模式(value as MusicMode)"
          >
            <ElRadioButton value="meting">在线歌单</ElRadioButton>
            <ElRadioButton value="local">本地歌单</ElRadioButton>
          </ElRadioGroup>

          <template v-if="form.mode === 'meting'">
            <div class="music-field-row">
              <div class="music-field">
                <label for="music-platform">音乐平台</label>
                <ElSelect id="music-platform" v-model="form.server">
                  <ElOption
                    v-for="option in 平台选项"
                    :key="option.value"
                    :label="option.label"
                    :value="option.value"
                  />
                </ElSelect>
              </div>
              <div class="music-field">
                <label for="music-type">内容类型</label>
                <ElSelect id="music-type" v-model="form.type">
                  <ElOption
                    v-for="option in 类型选项"
                    :key="option.value"
                    :label="option.label"
                    :value="option.value"
                  />
                </ElSelect>
              </div>
              <div class="music-field">
                <label for="music-id">{{ form.type === 'search' ? '搜索关键词' : '歌单 / 内容 ID' }}</label>
                <ElInput
                  id="music-id"
                  v-model="form.id"
                  placeholder="例如 10046455237"
                  autocomplete="off"
                />
              </div>
            </div>

            <div class="music-field">
              <label for="music-api">Meting 接口地址</label>
              <ElInput
                id="music-api"
                v-model="form.api"
                placeholder="https://api.example.com/meting/api?server=:server&type=:type&id=:id&r=:r"
                autocomplete="off"
              />
              <small class="music-hint">
                接口模板需包含 :server、:type、:id 占位符；:r 会替换为随机数避免缓存。
              </small>
            </div>

            <div class="music-field">
              <label for="music-fallback">备用接口地址</label>
              <ElInput
                id="music-fallback"
                v-model="form.fallbackApisText"
                type="textarea"
                :rows="3"
                placeholder="每行一个备用接口地址，主接口失败时按顺序尝试"
                autocomplete="off"
              />
            </div>

            <div class="music-field-row">
              <div class="music-field">
                <label for="music-auth">认证令牌（可选）</label>
                <div class="music-input-row">
                  <ElInput
                    id="music-auth"
                    v-model="form.auth"
                    type="password"
                    show-password
                    :placeholder="form.clearAuth ? '保存后清除已配置令牌' : (已配置令牌 ? '留空保持不变' : '未配置')"
                    autocomplete="off"
                    @input="输入令牌"
                  />
                  <ElButton v-if="已配置令牌 || form.clearAuth" @click="清除令牌">
                    清除令牌
                  </ElButton>
                </div>
              </div>
              <div class="music-field music-field--narrow">
                <label for="music-cache">歌单缓存</label>
                <div class="music-number">
                  <ElInputNumber
                    id="music-cache"
                    v-model="form.cacheTtlSeconds"
                    :min="0"
                    :max="86400"
                    controls-position="right"
                  />
                  <span>秒</span>
                </div>
              </div>
            </div>

            <div class="music-actions">
              <ElButton :loading="预览中" @click="测试在线歌单">
                <ElIcon><Connection /></ElIcon>
                <span>测试歌单</span>
              </ElButton>
              <span class="music-hint">测试使用当前表单参数，不会保存配置。</span>
            </div>

            <div v-if="预览结果" class="music-preview">
              <div class="music-preview-head">
                <strong>
                  {{ 预览结果.ok ? `歌单预览（共 ${预览结果.count} 首）` : '歌单测试失败' }}
                </strong>
                <span v-if="!预览结果.ok" class="music-preview-error">{{ 预览结果.message }}</span>
              </div>
              <ol v-if="预览结果.tracks.length > 0" class="music-preview-list">
                <li v-for="(track, index) in 预览结果.tracks" :key="track.id" :title="track.url">
                  <span class="music-preview-index">{{ index + 1 }}</span>
                  <span class="music-preview-name">{{ track.name }}</span>
                  <span class="music-preview-artist">{{ track.artist }}</span>
                </li>
              </ol>
            </div>
          </template>

          <template v-else>
            <div class="music-local-head">
              <span class="music-hint">按顺序播放；名称和播放地址必填，歌词支持 LRC 文本或相对/绝对链接。</span>
              <ElButton type="primary" plain @click="添加歌曲">
                <ElIcon><Plus /></ElIcon>
                <span>添加歌曲</span>
              </ElButton>
            </div>

            <div v-if="localPlaylist.length === 0" class="music-empty">
              还没有本地歌曲，点击「添加歌曲」开始配置。
            </div>

            <div v-for="(歌曲项, 序号) in localPlaylist" :key="序号" class="music-song">
              <div class="music-song-head">
                <strong>第 {{ 序号 + 1 }} 首</strong>
                <div class="music-song-actions">
                  <ElButton size="small" :disabled="序号 === 0" @click="上移歌曲(序号)">
                    <ElIcon><Top /></ElIcon>
                  </ElButton>
                  <ElButton size="small" :disabled="序号 === localPlaylist.length - 1" @click="下移歌曲(序号)">
                    <ElIcon><Bottom /></ElIcon>
                  </ElButton>
                  <ElButton size="small" type="danger" plain @click="删除歌曲(序号)">
                    <ElIcon><Delete /></ElIcon>
                  </ElButton>
                </div>
              </div>
              <div class="music-field-row">
                <div class="music-field">
                  <label :for="`music-name-${序号}`">歌曲名称</label>
                  <ElInput
                    :id="`music-name-${序号}`"
                    v-model="歌曲项.name"
                    placeholder="歌曲名称"
                    autocomplete="off"
                  />
                </div>
                <div class="music-field">
                  <label :for="`music-artist-${序号}`">歌手</label>
                  <ElInput
                    :id="`music-artist-${序号}`"
                    v-model="歌曲项.artist"
                    placeholder="歌手"
                    autocomplete="off"
                  />
                </div>
              </div>
              <div class="music-field">
                <label :for="`music-url-${序号}`">播放地址</label>
                <ElInput
                  :id="`music-url-${序号}`"
                  v-model="歌曲项.url"
                  placeholder="相对路径或 MP3 链接"
                  autocomplete="off"
                />
              </div>
              <div class="music-field-row">
                <div class="music-field">
                  <label :for="`music-cover-${序号}`">封面地址（可选）</label>
                  <ElInput
                    :id="`music-cover-${序号}`"
                    v-model="歌曲项.cover"
                    placeholder="封面图片地址"
                    autocomplete="off"
                  />
                </div>
                <div class="music-field">
                  <label :for="`music-lrc-${序号}`">歌词（可选）</label>
                  <ElInput
                    :id="`music-lrc-${序号}`"
                    v-model="歌曲项.lrc"
                    placeholder="LRC 文本或歌词链接"
                    autocomplete="off"
                  />
                </div>
              </div>
            </div>
          </template>
        </section>
      </div>

      <aside class="music-side">
        <section class="music-panel">
          <header>
            <strong>默认播放设置</strong>
          </header>

          <div class="music-field">
            <label for="music-volume">默认音量</label>
            <div class="music-volume-row">
              <ElSlider
                id="music-volume"
                v-model="form.volume"
                :min="0"
                :max="1"
                :step="0.05"
              />
              <span>{{ Math.round(form.volume * 100) }}%</span>
            </div>
            <small class="music-hint">仅对首次访问、尚未手动调过音量的访客生效。</small>
          </div>

          <div class="music-field">
            <label for="music-play-mode">默认播放模式</label>
            <ElSelect id="music-play-mode" v-model="form.play_mode">
              <ElOption
                v-for="option in 播放模式选项"
                :key="option.value"
                :label="option.label"
                :value="option.value"
              />
            </ElSelect>
          </div>

          <div class="music-switch-row">
            <div>
              <strong>显示歌词</strong>
              <small class="music-hint">关闭后前台播放器隐藏歌词入口。</small>
            </div>
            <ElSwitch v-model="form.show_lyrics" />
          </div>
        </section>

        <section class="music-panel">
          <header>
            <strong>生效情况</strong>
            <ElTag :type="form.mode === 'meting' ? 'success' : 'info'" size="small">
              {{ form.mode === 'meting' ? '在线歌单' : '本地歌单' }}
            </ElTag>
          </header>
          <dl class="music-kv">
            <div>
              <dt>配置来源</dt>
              <dd>数据库</dd>
            </div>
            <div>
              <dt>生效方式</dt>
              <dd>保存后前台刷新</dd>
            </div>
            <div>
              <dt>最近保存</dt>
              <dd>{{ 最近保存 ? 格式化完整时间(最近保存) : '尚未保存' }}</dd>
            </div>
          </dl>
        </section>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.music-page {
  overflow-y: auto;
}

.music-page h1 {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.music-alert {
  margin-bottom: 16px;
}

.music-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.65fr) minmax(280px, 1fr);
  gap: 16px;
  margin-top: 18px;
  padding-bottom: 20px;
}

.music-main,
.music-side {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

.music-panel {
  min-width: 0;
  padding: 15px 17px 16px;
  border: 1px solid var(--manager-line);
  border-radius: 7px;
}

.music-panel > header {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
  padding-bottom: 11px;
  border-bottom: 1px solid var(--manager-line);
}

.music-panel > header > strong {
  color: var(--manager-ink);
  font-size: 12.5px;
  font-weight: 500;
}

.music-panel-meta {
  color: var(--manager-muted);
  font-size: 11.5px;
}

.music-field-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin-top: 14px;
}

.music-field-row:has(.music-field--narrow) {
  grid-template-columns: minmax(0, 2fr) minmax(160px, 1fr);
}

.music-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  margin-top: 14px;
}

.music-field-row .music-field {
  margin-top: 0;
}

.music-field > label {
  color: var(--manager-ink-2);
  font-size: 11.5px;
}

.music-field :deep(.el-select) {
  width: 100%;
}

.music-hint {
  color: var(--manager-muted);
  font-size: 11.5px;
  line-height: 1.5;
}

.music-input-row,
.music-number,
.music-volume-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.music-input-row :deep(.el-input) {
  flex: 1 1 auto;
  min-width: 0;
}

.music-number span,
.music-volume-row span {
  flex: none;
  color: var(--manager-muted);
  font-size: 12px;
}

.music-volume-row :deep(.el-slider) {
  flex: 1 1 auto;
  min-width: 0;
}

.music-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 14px;
}

.music-preview {
  margin-top: 14px;
  padding: 12px;
  border: 1px solid var(--manager-line-soft);
  border-radius: 7px;
  background: var(--manager-hover);
}

.music-preview-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 8px;
  font-size: 12px;
  color: var(--manager-ink);
}

.music-preview-error {
  color: var(--el-color-danger);
  font-size: 11.5px;
}

.music-preview-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 300px;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
}

.music-preview-list li {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font-size: 12px;
  color: var(--manager-ink-2);
}

.music-preview-index {
  flex: none;
  width: 24px;
  color: var(--manager-muted);
  font-size: 11px;
  text-align: right;
}

.music-preview-name {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  color: var(--manager-ink);
}

.music-preview-artist {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  color: var(--manager-muted);
}

.music-local-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 14px;
}

.music-empty {
  margin-top: 14px;
  padding: 24px 12px;
  border: 1px dashed var(--manager-line);
  border-radius: 7px;
  color: var(--manager-muted);
  font-size: 12px;
  text-align: center;
}

.music-song {
  margin-top: 14px;
  padding: 12px 14px 14px;
  border: 1px solid var(--manager-line-soft);
  border-radius: 7px;
}

.music-song-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.music-song-head strong {
  color: var(--manager-ink);
  font-size: 12.5px;
  font-weight: 500;
}

.music-song-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.music-song .music-field-row {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.music-switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 14px;
}

.music-switch-row > div {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.music-switch-row strong {
  color: var(--manager-ink-2);
  font-size: 11.5px;
  font-weight: 500;
}

.music-kv {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
}

.music-kv > div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 12px;
}

.music-kv dt {
  color: var(--manager-muted);
}

.music-kv dd {
  margin: 0;
  color: var(--manager-ink);
  text-align: right;
}

@media (max-width: 900px) {
  .music-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .music-field-row,
  .music-field-row:has(.music-field--narrow),
  .music-song .music-field-row {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
