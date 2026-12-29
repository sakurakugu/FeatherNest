import React, { useEffect, useState } from 'react'
import { Alert, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { Button, Field, styles as s } from './ui'
import { Choices, Label, useData } from './parts'
import { SettingsCard, SettingsPage, SettingsSection } from './settings/ui'
import { ToggleSwitch } from './ToggleSwitch'
import {
  buildOnlineParams,
  buildSettingsPayload,
  formatFullTime,
  formFromSettings,
  METING_TYPE_OPTIONS,
  PLATFORM_OPTIONS,
  PLAY_MODE_OPTIONS,
  snapshotOf,
  stepVolume,
  validateSettingsForm,
  type LocalSongDraft,
  type MusicSettingsForm,
} from './music/settingsModel'
import type {
  音乐歌单预览响应,
  音乐设置信息,
} from '../../../packages/modules/音乐/src/types'

const EMPTY_SONG: LocalSongDraft = { name: '', artist: '', url: '', cover: '', lrc: '' }

/** 音乐播放器设置：在线歌单 / 本地歌单、播放默认值、认证令牌与歌单预览。 */
export function MusicSettings() {
  const { colors: c } = useTheme()
  const source = useData(
    (api) => api<音乐设置信息>('/music/settings'),
    'music:settings',
  )
  const { data, loading, error, api, act, busy, reload } = source
  const [form, setForm] = useState<MusicSettingsForm | null>(null)
  const [snapshot, setSnapshot] = useState('')
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)
  const [authConfigured, setAuthConfigured] = useState(false)
  const [preview, setPreview] = useState<音乐歌单预览响应 | null>(null)
  const [previewing, setPreviewing] = useState(false)

  function applySettings(next: 音乐设置信息) {
    const nextForm = formFromSettings(next)
    setForm(nextForm)
    setSnapshot(snapshotOf(nextForm))
    setUpdatedAt(next.updated_at)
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

  return (
    <SettingsPage source={source}>
      <Text style={[s.heading, { color: c.text }]}>音乐播放器</Text>
      <Label>配置前台音乐播放器使用的在线歌单或本地歌曲；保存后前台刷新即生效。</Label>
      {!!error && <Button plain label="重新读取" onPress={reload} />}
      {!form && (
        <Label>
          {loading ? '正在读取音乐播放器配置…' : '暂时没有读取到音乐播放器配置，请下拉重试。'}
        </Label>
      )}
      {form && (
        <>
          {dirty && <Label>有未保存修改</Label>}
          <Button
            label={busy ? '正在保存…' : '保存配置'}
            disabled={busy}
            onPress={save}
          />
          <Button plain label="刷新配置" disabled={busy} onPress={reload} />

          <SettingsSection title="播放来源">
            <Label>前台播放器与侧边栏音乐卡片共用这份歌单</Label>
            <Choices
              items={[
                ['meting', '在线歌单'],
                ['local', '本地歌单'],
              ]}
              value={form.mode}
              onChange={(value) => patch({ mode: value as MusicSettingsForm['mode'] })}
            />

            {form.mode === 'meting' && (
              <>
                <Label>音乐平台</Label>
                <Choices
                  items={PLATFORM_OPTIONS.map((item) => [item.value, item.label])}
                  value={form.server}
                  onChange={(value) =>
                    patch({ server: value as MusicSettingsForm['server'] })
                  }
                />
                <Label>内容类型</Label>
                <Choices
                  items={METING_TYPE_OPTIONS.map((item) => [item.value, item.label])}
                  value={form.type}
                  onChange={(value) => patch({ type: value as MusicSettingsForm['type'] })}
                />
                <Label>{form.type === 'search' ? '搜索关键词' : '歌单 / 内容 ID'}</Label>
                <Field
                  value={form.id}
                  placeholder="例如 10046455237"
                  autoCapitalize="none"
                  autoCorrect={false}
                  onChangeText={(value) => patch({ id: value })}
                />
                <Label>Meting 接口地址</Label>
                <Field
                  value={form.api}
                  placeholder="https://api.example.com/meting/api?server=:server&type=:type&id=:id&r=:r"
                  autoCapitalize="none"
                  autoCorrect={false}
                  onChangeText={(value) => patch({ api: value })}
                />
                <Label>
                  接口模板需包含 :server、:type、:id 占位符；:r 会替换为随机数避免缓存。
                </Label>
                <Label>备用接口地址</Label>
                <Field
                  multiline
                  value={form.fallbackApisText}
                  placeholder="每行一个备用接口地址，主接口失败时按顺序尝试"
                  autoCapitalize="none"
                  autoCorrect={false}
                  onChangeText={(value) => patch({ fallbackApisText: value })}
                  style={{ minHeight: 90, textAlignVertical: 'top' }}
                />
                <Label>认证令牌（可选）</Label>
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
                <Label>歌单缓存（秒）</Label>
                <Field
                  value={form.cacheTtlSeconds}
                  keyboardType="numeric"
                  onChangeText={(value) => patch({ cacheTtlSeconds: value })}
                />
                <Label>范围 0~86400 秒；0 表示不缓存。</Label>
                <Button
                  plain
                  label={previewing ? '正在测试歌单…' : '测试歌单'}
                  disabled={busy || previewing}
                  onPress={testPlaylist}
                />
                <Label>测试使用当前表单参数，不会保存配置。</Label>

                {preview && (
                  <View
                    style={[
                      s.card,
                      { backgroundColor: c.background, padding: 14, gap: 6 },
                    ]}
                  >
                    <Label bold>
                      {preview.ok
                        ? '歌单预览（共 ' + preview.count + ' 首）'
                        : '歌单测试失败'}
                    </Label>
                    <Label>{preview.message}</Label>
                    {preview.tracks.map((track, index) => (
                      <Text
                        key={track.id + '-' + index}
                        style={{ color: c.text }}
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
                <Label>
                  按顺序播放；名称和播放地址必填，歌词支持 LRC 文本或相对/绝对链接。
                </Label>
                <Button label="添加歌曲" disabled={busy} onPress={addSong} />
                {form.localPlaylist.length === 0 && (
                  <Label>还没有本地歌曲，点击「添加歌曲」开始配置。</Label>
                )}
                {form.localPlaylist.map((song, index) => (
                  <View
                    key={index}
                    style={[s.card, { backgroundColor: c.background, padding: 14 }]}
                  >
                    <Label bold>第 {index + 1} 首</Label>
                    <View style={[s.row, { flexWrap: 'wrap' }]}>
                      <View style={{ flexGrow: 1, flexBasis: 70 }}>
                        <Button
                          plain
                          label="上移"
                          disabled={busy || index === 0}
                          onPress={() => moveSong(index, -1)}
                        />
                      </View>
                      <View style={{ flexGrow: 1, flexBasis: 70 }}>
                        <Button
                          plain
                          label="下移"
                          disabled={busy || index === form.localPlaylist.length - 1}
                          onPress={() => moveSong(index, 1)}
                        />
                      </View>
                      <View style={{ flexGrow: 1, flexBasis: 70 }}>
                        <Button
                          plain
                          label="删除"
                          disabled={busy}
                          onPress={() => removeSong(index)}
                        />
                      </View>
                    </View>
                    <Label>歌曲名称 *</Label>
                    <Field
                      value={song.name}
                      placeholder="歌曲名称"
                      maxLength={200}
                      onChangeText={(value) => patchSong(index, { name: value })}
                    />
                    <Label>歌手</Label>
                    <Field
                      value={song.artist}
                      placeholder="歌手"
                      maxLength={200}
                      onChangeText={(value) => patchSong(index, { artist: value })}
                    />
                    <Label>播放地址 *</Label>
                    <Field
                      value={song.url}
                      placeholder="相对路径或 MP3 链接"
                      maxLength={2000}
                      autoCapitalize="none"
                      autoCorrect={false}
                      onChangeText={(value) => patchSong(index, { url: value })}
                    />
                    <Label>封面地址（可选）</Label>
                    <Field
                      value={song.cover}
                      placeholder="封面图片地址"
                      maxLength={2000}
                      autoCapitalize="none"
                      autoCorrect={false}
                      onChangeText={(value) => patchSong(index, { cover: value })}
                    />
                    <Label>歌词（可选）</Label>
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
                  </View>
                ))}
              </>
            )}
          </SettingsSection>

          <SettingsSection title="默认播放设置">
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <Label bold>默认音量</Label>
              <Text style={{ color: c.text, fontWeight: '600' }}>
                {Math.round(form.volume * 100)}%
              </Text>
            </View>
            <View style={s.row}>
              <View style={{ flex: 1 }}>
                <Button
                  plain
                  label="－5%"
                  disabled={busy || form.volume <= 0}
                  onPress={() => patch({ volume: stepVolume(form.volume, -0.05) })}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  plain
                  label="＋5%"
                  disabled={busy || form.volume >= 1}
                  onPress={() => patch({ volume: stepVolume(form.volume, 0.05) })}
                />
              </View>
            </View>
            <Label>仅对首次访问、尚未手动调过音量的访客生效。</Label>

            <Label>默认播放模式</Label>
            <Choices
              items={PLAY_MODE_OPTIONS.map((item) => [item.value, item.label])}
              value={form.play_mode}
              onChange={(value) =>
                patch({ play_mode: value as MusicSettingsForm['play_mode'] })
              }
            />

            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <View style={{ flex: 1 }}>
                <Label bold>显示歌词</Label>
                <Label>关闭后前台播放器隐藏歌词入口。</Label>
              </View>
              <ToggleSwitch
                label="显示歌词"
                value={form.show_lyrics}
                onValueChange={(value) => patch({ show_lyrics: value })}
              />
            </View>
          </SettingsSection>

          <SettingsSection title="生效情况">
            <Label>
              {form.mode === 'meting' ? '当前来源：在线歌单' : '当前来源：本地歌单'}
            </Label>
            <Label>配置来源：数据库</Label>
            <Label>生效方式：保存后前台刷新</Label>
            <Label>最近保存：{formatFullTime(updatedAt)}</Label>
          </SettingsSection>

          <Label>下拉页面可重新读取云端配置。</Label>
        </>
      )}
    </SettingsPage>
  )
}
