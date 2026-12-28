import React, { useEffect, useRef, useState } from 'react'
import { Alert, Text, View } from 'react-native'
import { useTheme } from '@react-navigation/native'
import { confirm, Label, Page, Sheet } from '../parts'
import { Button, Field, styles as s } from '../ui'
import {
  checkApiEnvironment,
  getActiveBaseUrl,
  isBuiltinApiEnvironment,
  normalizeApiBaseUrl,
  useApiEnvironments,
  validateApiEnvironmentInput,
  type ApiEnvironmentItem,
} from './apiEnvironments'
import { SettingsAction, SettingsHeader } from './SettingsHeader'

type CheckState = { status: 'checking' | 'reachable' | 'unreachable'; message: string }

export function ApiEnvironmentSettings({
  onBack,
  onEnvironmentChange,
}: {
  onBack: () => void
  /** 当前环境或其地址变化时通知主程序，用于退出登录。 */
  onEnvironmentChange?: () => void
}) {
  const { colors: c } = useTheme()
  const {
    environments,
    activeId,
    activeEnvironment,
    ready,
    selectEnvironment,
    addEnvironment,
    updateEnvironment,
    removeEnvironment,
    resetEnvironments,
  } = useApiEnvironments()
  const [checks, setChecks] = useState<Record<string, CheckState>>({})
  const [sheetOpen, setSheetOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [baseUrl, setBaseUrl] = useState('')
  const [formError, setFormError] = useState('')
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  function setCheck(id: string, value?: CheckState) {
    setChecks((old) => {
      const next = { ...old }
      if (value) next[id] = value
      else delete next[id]
      return next
    })
  }

  async function detect(env: ApiEnvironmentItem, notify: boolean) {
    setCheck(env.id, { status: 'checking', message: '正在检测连通性…' })
    const result = await checkApiEnvironment(env.baseUrl)
    if (!alive.current) return result
    setCheck(env.id, {
      status: result.reachable ? 'reachable' : 'unreachable',
      message: result.message,
    })
    if (!result.reachable && notify)
      Alert.alert('连通性检测失败', env.name + '：' + result.message)
    return result
  }

  function openCreate() {
    setEditingId(null)
    setName('')
    setBaseUrl('')
    setFormError('')
    setSheetOpen(true)
  }

  function openEdit(env: ApiEnvironmentItem) {
    setEditingId(env.id)
    setName(env.name)
    setBaseUrl(env.baseUrl)
    setFormError('')
    setSheetOpen(true)
  }

  function closeSheet() {
    setSheetOpen(false)
    setFormError('')
  }

  function submit() {
    const error = validateApiEnvironmentInput(name, baseUrl)
    if (error) {
      setFormError(error)
      return
    }
    const nextBase = normalizeApiBaseUrl(baseUrl)
    if (editingId) {
      const previous = environments.find((item) => item.id === editingId)
      if (!updateEnvironment(editingId, name, nextBase)) {
        setFormError('保存失败，请检查环境名称和接口基址')
        return
      }
      setCheck(editingId, undefined)
      setSheetOpen(false)
      setFormError('')
      if (editingId === activeId && previous?.baseUrl !== nextBase) onEnvironmentChange?.()
      return
    }
    const item = addEnvironment(name, nextBase)
    if (!item) {
      setFormError('保存失败，请检查环境名称和接口基址')
      return
    }
    setSheetOpen(false)
    setFormError('')
    onEnvironmentChange?.()
  }

  function choose(env: ApiEnvironmentItem) {
    if (env.id === activeId) return
    confirm(
      '切换接口环境？',
      '将切换到「' + env.name + '」并退出当前登录，需要用新环境重新登录。',
      () => {
        if (!selectEnvironment(env.id)) {
          Alert.alert('切换失败', '没有找到这个接口环境')
          return
        }
        onEnvironmentChange?.()
      },
    )
  }

  function remove(env: ApiEnvironmentItem) {
    confirm(
      '删除接口环境？',
      env.id === activeId
        ? '「' + env.name + '」正在使用，删除后将切换到其他环境并需要重新登录。'
        : '将删除自定义环境「' + env.name + '」，此操作无法撤销。',
      () => {
        const wasActive = env.id === activeId
        if (!removeEnvironment(env.id)) {
          Alert.alert('删除失败', '内置环境不能删除')
          return
        }
        setCheck(env.id, undefined)
        if (editingId === env.id) setSheetOpen(false)
        if (wasActive) onEnvironmentChange?.()
      },
    )
  }

  function resetAll() {
    confirm(
      '恢复内置环境？',
      '将恢复内置环境的默认地址并移除所有自定义环境，当前环境会切回默认环境。',
      () => {
        const before = getActiveBaseUrl()
        resetEnvironments()
        setChecks({})
        if (getActiveBaseUrl() !== before) onEnvironmentChange?.()
      },
    )
  }

  return (
    <Page>
      <SettingsHeader title="接口环境" onBack={onBack} />
      <Label>
        接口环境保存在本机。切换或修改当前环境后需要重新登录；登录页使用的服务器地址也会同步为当前环境。
      </Label>
      {!ready && <Label>正在读取接口环境…</Label>}
      {ready &&
        environments.map((env) => {
          const active = env.id === activeId
          const check = checks[env.id]
          return (
            <View key={env.id} style={[s.card, { backgroundColor: c.card }]}>
              <View style={[s.row, { justifyContent: 'space-between', alignItems: 'flex-start' }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.text, fontSize: 17, fontWeight: '600' }}>{env.name}</Text>
                  <Label>{env.baseUrl}</Label>
                </View>
                {active && (
                  <Text style={{ color: c.primary, fontSize: 14, fontWeight: '600' }}>当前环境</Text>
                )}
              </View>
              <View style={[s.row, { flexWrap: 'wrap' }]}>
                <SettingsAction label="设为当前" disabled={active} onPress={() => choose(env)} />
                <SettingsAction label="测连通性" onPress={() => void detect(env, true)} />
                <SettingsAction label="编辑" onPress={() => openEdit(env)} />
                {!isBuiltinApiEnvironment(env.id) && (
                  <SettingsAction label="删除" danger onPress={() => remove(env)} />
                )}
              </View>
              {!!check && (
                <Text
                  accessibilityRole="alert"
                  style={{
                    color:
                      check.status === 'unreachable'
                        ? c.notification
                        : check.status === 'reachable'
                          ? c.primary
                          : c.text,
                  }}
                >
                  {check.message}
                </Text>
              )}
            </View>
          )
        })}
      {ready && (
        <>
          <Button label="新增接口环境" onPress={openCreate} />
          <Button plain label="恢复内置环境" onPress={resetAll} />
        </>
      )}
      {sheetOpen && (
        <Sheet
          title={editingId ? '编辑接口环境' : '新增接口环境'}
          close={closeSheet}
          busy={false}
        >
          <Label bold>环境名称</Label>
          <Field
            value={name}
            onChangeText={(value) => {
              setName(value)
              setFormError('')
            }}
            placeholder="例如：办公室服务端"
          />
          <Label bold>接口基址</Label>
          <Field
            value={baseUrl}
            onChangeText={(value) => {
              setBaseUrl(value)
              setFormError('')
            }}
            placeholder="http://192.168.1.23:8000/api/v1"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />
          <Label>接口基址需要以 http:// 或 https:// 开头，末尾的斜杠会自动去掉。</Label>
          {!editingId && <Label>新增后会立即切换为当前环境，并需要重新登录。</Label>}
          {editingId === activeId && (
            <Label>这是当前环境，修改接口基址并保存后需要重新登录。</Label>
          )}
          {!!formError && (
            <Text accessibilityRole="alert" style={{ color: c.notification }}>
              {formError}
            </Text>
          )}
          <Button
            label={editingId ? '保存修改' : '新增并切换'}
            onPress={submit}
            disabled={!name.trim() || !baseUrl.trim()}
          />
          <Button plain label="取消" onPress={closeSheet} />
        </Sheet>
      )}
    </Page>
  )
}
