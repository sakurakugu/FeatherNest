import { useTheme } from '@react-navigation/native'
import { useEffect, useState } from 'react'
import { Alert, Text, View } from 'react-native'
import type {
  音乐歌单预览响应,
  音乐设置信息,
} from '../../../packages/modules/音乐/src/types'
import {
  buildOnlineParams,
  buildSettingsPayload,
  formFromSettings,
  METING_TYPE_OPTIONS,
  PLATFORM_OPTIONS,
  PLAY_MODE_OPTIONS,
  snapshotOf,
  validateSettingsForm,
  type LocalSongDraft,
  type MusicSettingsForm,
} from './music/settingsModel'
import { useData } from './parts'
import {
  SettingsFieldRow,
  SettingsHint,
  SettingsPage,
  SettingsRow,
  SettingsSection,
  SettingsSegmented,
  SettingsSelect,
  SettingsSlider,
  SettingsSwitchRow,
} from './settings/ui'
import { Button, Field } from './ui'

const EMPTY_SONG: LocalSongDraft = { name: '', artist: '', url: '', cover: '', lrc: '' }

/** 音乐播放器设置：在线歌单 / 本地歌单、播放默认值、认证令牌与歌单预览。 */
export function MusicSettings() {
  const { colors: c } = useTheme()
  const source = useData(
    (api) => api<音乐设置信息>('/music/settings'),
    'music:settings',
  )
  const { data, loading, api, act, busy } = source
  const [form, setForm] = useState<MusicSettingsForm | null>(null)
  const [snapshot, setSnapshot] = useState('')
  const [authConfigured, setAuthConfigured] = useState(false)
  const [preview, setPreview] = useState<音乐歌单预览响应 | null>(null)
  const [previewing, setPreviewing] = useState(false)

  function applySettings(next: 音乐设置信息) {
    const nextForm = formFromSettings(next)
    setForm(nextForm)
    setSnapshot(snapshotOf(nextForm))
    setAuthConfigured(next.meting.auth_configured)
    setPreview(null)
  }

  useEffect(() => {
    if (data) applySettings(data)
    // 只在云端返回新的设置对象时应用，避免覆盖尚未保存的编辑
  }, [data])

  const dirty = !!form && snapshot !== '' && snapshotOf(form) !== snapshot

  function patch(change: Partial<MusicSettingsForm>) {
    setForm((prev) => (prev ? { ...prev, ...change } : prev))
  }

  function patchSong(index: number, change: Partial<LocalSongDraft>) {
    setForm((prev) =>
      prev
        ? {
            ...prev,
            localPlaylist: prev.localPlaylist.map((song, at) =>
              at === index ? { ...song, ...change } : song,
            ),
          }
        : prev,
    )
  }

  function addSong() {
    setForm((prev) =>
      prev ? { ...prev, localPlaylist: [...prev.localPlaylist, { ...EMPTY_SONG }] } : prev,
    )
  }

  function removeSong(index: number) {
    setForm((prev) =>
      prev
        ? { ...prev, localPlaylist: prev.localPlaylist.filter((_, at) => at !== index) }
        : prev,
    )
  }

  function moveSong(index: number, direction: -1 | 1) {
    setForm((prev) => {
      if (!prev) return prev
      const target = index + direction
      if (target < 0 || target >= prev.localPlaylist.length) return prev
      const list = [...prev.localPlaylist]
      const [moving] = list.splice(index, 1)
      list.splice(target, 0, moving)
      return { ...prev, localPlaylist: list }
    })
  }

  function changeAuth(value: string) {
    setForm((prev) => (prev ? { ...prev, auth: value, clearAuth: false } : prev))
  }

  function clearAuth() {
    setForm((prev) => (prev ? { ...prev, auth: '', clearAuth: true } : prev))
    setAuthConfigured(false)
  }

  function testPlaylist() {
    if (!form || previewing) return
    const current = form
    void act(async () => {
      setPreviewing(true)
      try {
        const result = await api<音乐歌单预览响应>(
          '/music/preview',
          'POST',
          buildOnlineParams(current),
        )
        setPreview(result)
      } finally {
        setPreviewing(false)
      }
    })
  }

  function save() {
    if (!form) return
    const invalid = validateSettingsForm(form)
    if (invalid) {
      Alert.alert('无法保存', invalid)
      return
    }
    const payload = buildSettingsPayload(form)
    void act(async () => {
      const updated = await api<音乐设置信息>('/music/settings', 'PATCH', payload)
      applySettings(updated)
      Alert.alert('已保存', '音乐播放器配置已保存')
    })
  }

  const authPlaceholder = form?.clearAuth
    ? '保存后清除已配置令牌'
    : authConfigured
      ? '已配置，留空保持不变'
      : '未配置'

  const rowDivider = { borderBottomWidth: 1, borderBottomColor: c.border }

  return (
    <SettingsPage source={source}>
      {!form && (
        <SettingsHint>
          {loading ? '正在读取音乐播放器配置…' : '暂时没有读取到音乐播放器配置，请下拉重试。'}
        </SettingsHint>
      )}
      {form && (
        <>
          <SettingsSection title="播放来源" padded={false}>
            <SettingsRow
              title="播放来源"
              rightOnTitle
              right={
                <SettingsSegmented
                  accessibilityLabel="播放来源"
                  items={[
                    ['meting', '在线歌单'],
                    ['local', '本地歌单'],
                  ]}
                  value={form.mode}
                  disabled={busy}
                  onChange={(value) => patch({ mode: value as MusicSettingsForm['mode'] })}
                />
              }
            />

            {form.mode === 'meting' && (
              <>
                <SettingsRow
                  title="音乐平台"
                  right={
                    <View style={{ minWidth: 150 }}>
                      <SettingsSelect
                        accessibilityLabel="音乐平台"
                        items={PLATFORM_OPTIONS.map((item) => [item.value, item.label])}
                        value={form.server}
                        disabled={busy}
                        onChange={(value) =>
                          patch({ server: value as MusicSettingsForm['server'] })
                        }
                      />
                    </View>
                  }
                />
                <SettingsRow
                  title="内容类型"
                  right={
                    <View style={{ minWidth: 150 }}>
                      <SettingsSelect
                        accessibilityLabel="内容类型"
                        items={METING_TYPE_OPTIONS.map((item) => [item.value, item.label])}
                        value={form.type}
                        disabled={busy}
                        onChange={(value) =>
                          patch({ type: value as MusicSettingsForm['type'] })
                        }
                      />
                    </View>
                  }
                />
                <SettingsFieldRow title={form.type === 'search' ? '搜索关键词' : '歌单 / 内容 ID'}>
                  <Field
                    value={form.id}
                    placeholder="例如 10046455237"
                    autoCapitalize="none"
                    autoCorrect={false}
                    onChangeText={(value) => patch({ id: value })}
                  />
                </SettingsFieldRow>
                <SettingsFieldRow
                  title="Meting 接口地址"
                  description="接口模板需包含 :server、:type、:id 占位符；:r 会替换为随机数避免缓存。"
                >
                  <Field
                    value={form.api}
                    placeholder="https://api.example.com/meting/api?server=:server&type=:type&id=:id&r=:r"
                    autoCapitalize="none"
                    autoCorrect={false}
                    onChangeText={(value) => patch({ api: value })}
                  />
                </SettingsFieldRow>
                <SettingsFieldRow title="备用接口地址">
                  <Field
                    multiline
                    value={form.fallbackApisText}
                    placeholder="每行一个备用接口地址，主接口失败时按顺序尝试"
                    autoCapitalize="none"
                    autoCorrect={false}
                    onChangeText={(value) => patch({ fallbackApisText: value })}
                    style={{ minHeight: 90, textAlignVertical: 'top' }}
                  />
                </SettingsFieldRow>
                <SettingsFieldRow title="认证令牌（可选）">
                  <Field
                    value={form.auth}
                    secureTextEntry
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholder={authPlaceholder}
                    onChangeText={changeAuth}
                  />
                  {(authConfigured || form.clearAuth) && (
                    <Button plain label="清除令牌" onPress={clearAuth} />
                  )}
                </SettingsFieldRow>
                <SettingsFieldRow
                  title="歌单缓存（秒）"
                  description="范围 0~86400 秒；0 表示不缓存。"
                >
                  <Field
                    value={form.cacheTtlSeconds}
                    keyboardType="numeric"
                    onChangeText={(value) => patch({ cacheTtlSeconds: value })}
                  />
                </SettingsFieldRow>
                <SettingsRow
                  title={previewing ? '正在测试歌单…' : '测试歌单'}
                  description="测试使用当前表单参数，不会保存配置。"
                  onPress={testPlaylist}
                  disabled={busy || previewing}
                  last={!preview}
                />

                {preview && (
                  <View style={{ padding: 16, gap: 6 }}>
                    <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>
                      {preview.ok
                        ? '歌单预览（共 ' + preview.count + ' 首）'
                        : '歌单测试失败'}
                    </Text>
                    <SettingsHint>{preview.message}</SettingsHint>
                    {preview.tracks.map((track, index) => (
                      <Text
                        key={track.id + '-' + index}
                        style={{ color: c.text, fontSize: 14 }}
                        numberOfLines={1}
                      >
                        {index + 1 + '. ' + track.name + (track.artist ? ' · ' + track.artist : '')}
                      </Text>
                    ))}
                  </View>
                )}
              </>
            )}

            {form.mode === 'local' && (
              <>
                <SettingsRow
                  title="添加歌曲"
                  description="按顺序播放；名称和播放地址必填，歌词支持 LRC 文本或相对/绝对链接。"
                  onPress={addSong}
                  disabled={busy}
                  last={form.localPlaylist.length === 0}
                />
                {form.localPlaylist.length === 0 && (
                  <View style={{ padding: 16 }}>
                    <SettingsHint>还没有本地歌曲，点击「添加歌曲」开始配置。</SettingsHint>
                  </View>
                )}
                {form.localPlaylist.map((song, index) => (
                  <View
                    key={index}
                    style={{
                      borderTopWidth: index === 0 ? 0 : 1,
                      borderTopColor: c.border,
                    }}
                  >
                    <SettingsRow
                      title={'第 ' + (index + 1) + ' 首'}
                      description={song.name || '未命名歌曲'}
                    />
                    <View
                      style={{
                        flexDirection: 'row',
                        gap: 8,
                        paddingHorizontal: 16,
                        paddingBottom: 10,
                        ...rowDivider,
                        paddingTop: 4,
                      }}
                    >
                      <View style={{ flex: 1 }}>
                        <Button
                          plain
                          label="上移"
                          disabled={busy || index === 0}
                          onPress={() => moveSong(index, -1)}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Button
                          plain
                          label="下移"
                          disabled={busy || index === form.localPlaylist.length - 1}
                          onPress={() => moveSong(index, 1)}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Button
                          plain
                          label="删除"
                          disabled={busy}
                          onPress={() => removeSong(index)}
                        />
                      </View>
                    </View>
                    <SettingsFieldRow title="歌曲名称 *">
                      <Field
                        value={song.name}
                        placeholder="歌曲名称"
                        maxLength={200}
                        onChangeText={(value) => patchSong(index, { name: value })}
                      />
                    </SettingsFieldRow>
                    <SettingsFieldRow title="歌手">
                      <Field
                        value={song.artist}
                        placeholder="歌手"
                        maxLength={200}
                        onChangeText={(value) => patchSong(index, { artist: value })}
                      />
                    </SettingsFieldRow>
                    <SettingsFieldRow title="播放地址 *">
                      <Field
                        value={song.url}
                        placeholder="相对路径或 MP3 链接"
                        maxLength={2000}
                        autoCapitalize="none"
                        autoCorrect={false}
                        onChangeText={(value) => patchSong(index, { url: value })}
                      />
                    </SettingsFieldRow>
                    <SettingsFieldRow title="封面地址（可选）">
                      <Field
                        value={song.cover}
                        placeholder="封面图片地址"
                        maxLength={2000}
                        autoCapitalize="none"
                        autoCorrect={false}
                        onChangeText={(value) => patchSong(index, { cover: value })}
                      />
                    </SettingsFieldRow>
                    <SettingsFieldRow title="歌词（可选）" last>
                      <Field
                        multiline
                        value={song.lrc}
                        placeholder="LRC 文本或歌词链接"
                        maxLength={20000}
                        autoCapitalize="none"
                        autoCorrect={false}
                        onChangeText={(value) => patchSong(index, { lrc: value })}
                        style={{ minHeight: 80, textAlignVertical: 'top' }}
                      />
                    </SettingsFieldRow>
                  </View>
                ))}
              </>
            )}
          </SettingsSection>

          <SettingsSection title="默认播放设置" padded={false}>
            <SettingsFieldRow
              title="默认音量"
              description="仅对首次访问、尚未手动调过音量的访客生效。"
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <SettingsSlider
                    accessibilityLabel="默认音量"
                    value={form.volume}
                    min={0}
                    max={1}
                    step={0.05}
                    disabled={busy}
                    onChange={(value) => patch({ volume: value })}
                  />
                </View>
                <Text
                  style={{
                    color: c.text,
                    fontSize: 16,
                    fontWeight: '600',
                    width: 46,
                    textAlign: 'right',
                  }}
                >
                  {Math.round(form.volume * 100)}%
                </Text>
              </View>
            </SettingsFieldRow>
            <SettingsRow
              title="默认播放模式"
              right={
                <View style={{ minWidth: 150 }}>
                  <SettingsSelect
                    accessibilityLabel="默认播放模式"
                    items={PLAY_MODE_OPTIONS.map((item) => [item.value, item.label])}
                    value={form.play_mode}
                    disabled={busy}
                    onChange={(value) =>
                      patch({ play_mode: value as MusicSettingsForm['play_mode'] })
                    }
                  />
                </View>
              }
            />
            <SettingsSwitchRow
              title="显示歌词"
              description="关闭后博客将隐藏歌词入口。"
              value={form.show_lyrics}
              onValueChange={(value) => patch({ show_lyrics: value })}
              last
            />
          </SettingsSection>

          {dirty ? <SettingsHint>有未保存修改</SettingsHint> : null}
          <Button label="保存" disabled={busy} onPress={save} />
        </>
      )}
    </SettingsPage>
  )
}
