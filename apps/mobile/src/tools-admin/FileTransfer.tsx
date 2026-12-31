import { useContext, useEffect, useRef, useState } from 'react'
import { Alert, Clipboard, ScrollView, Text, View } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useTheme } from '@react-navigation/native'
import { themeTint, useAppearance } from '../appearance'
import { Access } from '../parts'
import { Field } from '../ui'
import { ActionButton, EmptyHint, Notice, ProgressBar, ToolCard } from './controls'
import {
  TransferEngine,
  type PendingTransferFile,
} from './transfer-engine'
import {
  createTransferId,
  detectDirectTransferCapabilities,
  formatTransferSize,
  generateRoomId,
  isValidRoomId,
  normalizeDeviceName,
  normalizeRoomId,
  peerStateLabel,
  transferStatusLabel,
  type RoomPeer,
  type TransferRecord,
  type TransferSnapshot,
} from './transfer-core'
import {
  chooseSaveDirectory,
  hasNativePicker,
  pickNativeFile,
  readUriBytes,
  writeBytesToSaveDirectory,
} from './imageIO'

const DEVICE_NAME_KEY = 'file_transfer_device_name'

export type FileTransferProps = {
  /** 默认使用设备令牌连接已支持 Bearer 鉴权的云端文件直传 WebSocket。 */
  signalAuth?: 'cookie-only' | 'bearer'
  /** 不传时使用当前登录会话的 API 基地址。 */
  apiBase?: string
  /** 不传时使用当前登录会话的设备令牌。 */
  token?: string
  initialRoom?: string
}

type PendingFile = PendingTransferFile
type UserNotice = { tone: 'info' | 'warning' | 'error' | 'success'; text: string }

function emptySnapshot(): TransferSnapshot {
  return {
    connection: 'idle',
    selfId: '',
    peers: [],
    records: [],
    selectedPeerId: '',
    error: '',
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : '操作失败，请稍后重试'
}

function CapabilityRow({ ok, label, detail }: { ok: boolean; label: string; detail: string }) {
  const { colors: c } = useTheme()
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <Text style={{ color: ok ? '#2e9e6b' : '#c54343', fontWeight: '700', width: 18 }}>{ok ? '✓' : '×'}</Text>
      <View style={{ flex: 1 }}>
        <Text style={{ color: c.text, fontSize: 13, fontWeight: '600' }}>{label}</Text>
        <Text style={{ color: c.text, opacity: 0.62, fontSize: 12, lineHeight: 18 }}>{detail}</Text>
      </View>
    </View>
  )
}

export function FileTransfer(props: FileTransferProps = {}) {
  const { colors: c } = useTheme()
  const { hue } = useAppearance()
  const access = useContext(Access)
  const apiBase = props.apiBase ?? access?.session.base ?? ''
  const token = props.token ?? access?.session.token ?? ''
  const signalAuth = props.signalAuth ?? 'bearer'
  const [roomId, setRoomId] = useState(() =>
    props.initialRoom && isValidRoomId(normalizeRoomId(props.initialRoom))
      ? normalizeRoomId(props.initialRoom)
      : generateRoomId(),
  )
  const [deviceName, setDeviceName] = useState('Android 设备')
  const [snapshot, setSnapshot] = useState<TransferSnapshot>(emptySnapshot)
  const [pending, setPending] = useState<PendingFile[]>([])
  const [picking, setPicking] = useState(false)
  const [sending, setSending] = useState(false)
  const [savingId, setSavingId] = useState('')
  const [userNotice, setUserNotice] = useState<UserNotice | null>(null)
  const engineRef = useRef<TransferEngine | null>(null)

  useEffect(() => {
    let alive = true
    AsyncStorage.getItem(DEVICE_NAME_KEY)
      .then((value) => {
        if (alive && value) setDeviceName(normalizeDeviceName(value))
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    if (!apiBase || !token) return
    const engine = new TransferEngine(apiBase, token, setSnapshot)
    engineRef.current = engine
    setSnapshot(engine.snapshot())
    return () => {
      engine.destroy()
      if (engineRef.current === engine) engineRef.current = null
    }
  }, [apiBase, token])

  const capabilities = detectDirectTransferCapabilities()
  const webrtcOk = capabilities.webrtc
  const bearerSignalOk = signalAuth === 'bearer'
  const pickerOk = hasNativePicker()
  const canConnect = Boolean(apiBase && token && webrtcOk && bearerSignalOk)
  const selectedPeer = snapshot.peers.find((peer) => peer.id === snapshot.selectedPeerId) ?? null
  const canSendNow = Boolean(
    canConnect &&
      snapshot.connection === 'connected' &&
      selectedPeer &&
      engineRef.current?.canSend(selectedPeer.id) &&
      pending.length,
  )

  function refreshRoomId() {
    if (snapshot.connection !== 'idle') return
    setRoomId(generateRoomId())
  }

  function updateRoomId(value: string) {
    setRoomId(normalizeRoomId(value))
  }

  function copyRoomCode() {
    if (!roomId) return
    Clipboard.setString(roomId)
    setUserNotice({ tone: 'success', text: '房间码已复制：' + roomId })
  }

  function connectRoom() {
    const room = normalizeRoomId(roomId)
    if (!isValidRoomId(room)) {
      Alert.alert('房间码无效', '房间码需要 4 到 32 位字母、数字、下划线或短横线')
      return
    }
    const name = normalizeDeviceName(deviceName)
    if (!name) {
      Alert.alert('请填写设备名称')
      return
    }
    setRoomId(room)
    setDeviceName(name)
    void AsyncStorage.setItem(DEVICE_NAME_KEY, name).catch(() => {})
    setUserNotice(null)
    try {
      engineRef.current?.connect(room, name)
    } catch (error) {
      Alert.alert('无法连接房间', errorText(error))
    }
  }

  function disconnectRoom() {
    engineRef.current?.disconnect()
    setUserNotice({ tone: 'info', text: '已断开房间连接' })
  }

  async function addPendingFile() {
    if (picking) return
    setPicking(true)
    setUserNotice(null)
    try {
      const picked = await pickNativeFile('file')
      if (!picked) return
      const bytes = await readUriBytes(picked.uri)
      if (!bytes.length) throw Error('文件内容为空')
      const entry: PendingFile = {
        id: createTransferId(),
        name: picked.name,
        mimeType: picked.type || 'application/octet-stream',
        bytes,
      }
      setPending((prev) => [...prev, entry])
    } catch (error) {
      Alert.alert('无法选择文件', errorText(error))
    } finally {
      setPicking(false)
    }
  }

  function removePending(id: string) {
    setPending((prev) => prev.filter((item) => item.id !== id))
  }

  function clearPending() {
    if (sending) return
    setPending([])
  }

  async function sendPending() {
    if (sending || !engineRef.current) return
    const peerId = snapshot.selectedPeerId
    if (!peerId) {
      Alert.alert('请先选择目标设备')
      return
    }
    if (!engineRef.current.canSend(peerId)) {
      Alert.alert('无法发送', '目标设备尚未建立直传通道')
      return
    }
    setSending(true)
    setUserNotice(null)
    try {
      const files = pending.map((item) => ({
        id: item.id,
        name: item.name,
        mimeType: item.mimeType,
        bytes: item.bytes,
      }))
      await engineRef.current.sendFiles(files, peerId)
      setPending([])
    } catch (error) {
      Alert.alert('发送中断', errorText(error))
    } finally {
      setSending(false)
    }
  }

  async function saveRecord(record: TransferRecord) {
    if (savingId) return
    const bytes = engineRef.current?.getReceivedBytes(record.id)
    if (!bytes) {
      Alert.alert('无法保存', '没有找到已接收的文件内容，可能已被清空')
      return
    }
    setSavingId(record.id)
    setUserNotice({ tone: 'info', text: '请选择保存目录…' })
    try {
      const directory = await chooseSaveDirectory()
      if (!directory) {
        setUserNotice({ tone: 'info', text: '没有选择保存目录，本次未保存文件。' })
        return
      }
      const uri = await writeBytesToSaveDirectory(
        directory,
        record.fileName,
        record.mimeType || 'application/octet-stream',
        bytes,
      )
      setUserNotice({
        tone: 'success',
        text: directory.isCache
          ? '已写入应用缓存：' + uri
          : '已保存到所选目录：' + record.fileName + '（' + formatTransferSize(bytes.length) + '）',
      })
    } catch (error) {
      setUserNotice({ tone: 'error', text: '保存失败：' + errorText(error) })
    } finally {
      setSavingId('')
    }
  }

  function clearRecords() {
    engineRef.current?.clearRecords()
    setUserNotice({ tone: 'info', text: '已清空传输记录' })
  }

  function renderPeer(peer: RoomPeer) {
    const active = peer.id === snapshot.selectedPeerId
    return (
      <View
        key={peer.id}
        style={{
          borderWidth: 1,
          borderColor: active ? c.primary : c.border,
          backgroundColor: active ? themeTint(hue, 0.14) : 'transparent',
          borderRadius: 14,
          padding: 12,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.text, fontSize: 14, fontWeight: '600' }}>{peer.deviceName}</Text>
          <Text style={{ color: c.text, opacity: 0.6, fontSize: 12 }}>
            {peerStateLabel(peer.connectionState)} · {peer.id.slice(0, 8)}
          </Text>
        </View>
        <ActionButton
          label={active ? '已选择' : '选择'}
          compact
          tone={active ? 'primary' : 'soft'}
          disabled={active}
          onPress={() => engineRef.current?.selectPeer(peer.id)}
        />
      </View>
    )
  }

  function renderRecord(record: TransferRecord) {
    const incomingDone = record.direction === 'incoming' && record.status === 'done' && record.hasBytes
    return (
      <View
        key={record.id}
        style={{ borderWidth: 1, borderColor: c.border, borderRadius: 14, padding: 12, gap: 8 }}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
          <Text style={{ color: c.text, fontSize: 14, fontWeight: '600', flex: 1 }} numberOfLines={2}>
            {record.fileName}
          </Text>
          <Text style={{ color: c.text, fontSize: 12, fontWeight: '700' }}>
            {transferStatusLabel(record.status)}
          </Text>
        </View>
        <Text style={{ color: c.text, opacity: 0.65, fontSize: 12 }}>
          {record.direction === 'incoming' ? '来自 ' : '发往 '}
          {record.peerName} · {formatTransferSize(record.fileSize)}
        </Text>
        <ProgressBar progress={record.progress} tone={record.status === 'error' ? 'danger' : 'primary'} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <Text style={{ color: c.text, opacity: 0.65, fontSize: 12 }}>
            {formatTransferSize(record.transferredSize)} / {formatTransferSize(record.fileSize)} · {record.progress}%
          </Text>
          {incomingDone && (
            <ActionButton
              label={savingId === record.id ? '保存中…' : '保存文件'}
              compact
              disabled={!!savingId}
              onPress={() => void saveRecord(record)}
            />
          )}
        </View>
        {!!record.errorMessage && <Notice tone="error" text={record.errorMessage} />}
      </View>
    )
  }

  const connectionLabel =
    snapshot.connection === 'connected'
      ? '已连接'
      : snapshot.connection === 'connecting'
        ? '连接中…'
        : '未连接'

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 60 }}
    >
      <Notice
        tone="warning"
        text={
          canConnect
            ? '房间直传：同一个后台房间内通过云端 WebSocket 交换 WebRTC 信令，再用 DataChannel 直接发文件；不经过云端存储。'
            : '房间直传当前已禁用。原因与所需条件见下方“能力诊断”。在具备条件前只能编辑房间信息和选择待发送文件，不能连接或发送。'
        }
      />
      <ToolCard title="房间" subtitle="与后台文件中转站使用同一套房间码（4~32 位字母、数字、下划线、短横线）">
        <Text style={{ color: c.text, opacity: 0.75, fontSize: 13 }}>房间码</Text>
        <Field
          value={roomId}
          onChangeText={updateRoomId}
          maxLength={32}
          autoCapitalize="characters"
          autoCorrect={false}
          placeholder="房间码"
          editable={snapshot.connection === 'idle'}
        />
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <ActionButton label="刷新房间码" compact tone="soft" disabled={snapshot.connection !== 'idle'} onPress={refreshRoomId} />
          <ActionButton label="复制房间码" compact tone="soft" disabled={!roomId} onPress={copyRoomCode} />
        </View>
        <Text style={{ color: c.text, opacity: 0.75, fontSize: 13 }}>设备名称</Text>
        <Field
          value={deviceName}
          onChangeText={(value) => setDeviceName(value.slice(0, 48))}
          maxLength={48}
          placeholder="我的设备"
          editable={snapshot.connection !== 'connected'}
        />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <ActionButton
              label={
                snapshot.connection === 'connecting'
                  ? '连接中…'
                  : snapshot.connection === 'connected'
                    ? '重新连接'
                    : '连接房间'
              }
              disabled={!canConnect || snapshot.connection === 'connecting'}
              onPress={connectRoom}
            />
          </View>
          <View style={{ flex: 1 }}>
            <ActionButton
              label="断开"
              tone="soft"
              disabled={snapshot.connection === 'idle'}
              onPress={disconnectRoom}
            />
          </View>
        </View>
        <Text style={{ color: c.text, fontSize: 13 }}>连接状态：{connectionLabel}</Text>
        {!!snapshot.error && <Notice tone="error" text={snapshot.error} />}
      </ToolCard>

      <ToolCard title="能力诊断" subtitle="缺少任一项时连接按钮会保持禁用并说明原因">
        <CapabilityRow
          ok={webrtcOk}
          label="WebRTC DataChannel"
          detail={
            webrtcOk
              ? '已检测到 RTCPeerConnection'
              : '未检测到 RTCPeerConnection。需要安装 react-native-webrtc 并在应用启动时 registerGlobals()，再重新构建 Android 开发包。'
          }
        />
        <CapabilityRow
          ok={bearerSignalOk}
          label="WebSocket 设备令牌鉴权"
          detail={
            bearerSignalOk
              ? '已启用设备令牌鉴权：/file-transfer/ws 接受 Authorization: Bearer 设备令牌'
              : '当前连接仅启用浏览器 Cookie 鉴权；手机端需要令牌鉴权，请传 signalAuth="bearer"。'
          }
        />
        <CapabilityRow
          ok={!!apiBase && !!token}
          label="登录会话"
          detail={apiBase ? '已读取当前移动端会话' : '没有可用的移动端登录会话'}
        />
        <CapabilityRow
          ok={pickerOk}
          label="文件选择器"
          detail={
            pickerOk
              ? "Android 原生 NestPhone.pick('file') 可选任意文件；系统选择器每次返回一个文件。"
              : '当前环境没有 NestPhone 文件选择器，无法添加或选择文件。'
          }
        />
      </ToolCard>

      <ToolCard title={'在线设备 ' + snapshot.peers.length + ' 台'}>
        {snapshot.peers.length ? (
          <View style={{ gap: 8 }}>{snapshot.peers.map(renderPeer)}</View>
        ) : (
          <EmptyHint text="当前房间没有其他设备（或尚未连接）" />
        )}
        {snapshot.selfId ? (
          <Text style={{ color: c.text, opacity: 0.55, fontSize: 12 }}>本机 ID：{snapshot.selfId}</Text>
        ) : null}
      </ToolCard>

      <ToolCard
        title="待发送文件"
        subtitle={
          selectedPeer
            ? '当前目标：' + selectedPeer.deviceName + '（' + peerStateLabel(selectedPeer.connectionState) + '）'
            : '未选择设备'
        }
      >
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <ActionButton
              label={picking ? '正在读取文件…' : '添加文件'}
              busy={picking}
              disabled={picking || sending}
              onPress={() => void addPendingFile()}
            />
          </View>
          <View style={{ flex: 1 }}>
            <ActionButton
              label="清空待发送"
              tone="soft"
              disabled={!pending.length || sending}
              onPress={clearPending}
            />
          </View>
        </View>
        <Text style={{ color: c.text, opacity: 0.6, fontSize: 12, lineHeight: 18 }}>
          系统文件选择器每次选择 1 个文件，可重复点击添加；待发送列表保存在内存中，离开页面后清空。
        </Text>
        {pending.length ? (
          <View style={{ gap: 8 }}>
            {pending.map((file) => (
              <View
                key={file.id}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 10 }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.text, fontSize: 13, fontWeight: '600' }} numberOfLines={1}>
                    {file.name}
                  </Text>
                  <Text style={{ color: c.text, opacity: 0.6, fontSize: 12 }}>
                    {formatTransferSize(file.bytes.length)} · {file.mimeType}
                  </Text>
                </View>
                <ActionButton
                  label="移除"
                  compact
                  tone="soft"
                  disabled={sending}
                  onPress={() => removePending(file.id)}
                />
              </View>
            ))}
          </View>
        ) : (
          <EmptyHint text="还没有待发送文件" />
        )}
        <ActionButton
          label={sending ? '正在发送…' : '发送文件'}
          busy={sending}
          disabled={!canSendNow || sending}
          onPress={() => void sendPending()}
        />
        {canConnect && snapshot.connection === 'connected' && !!selectedPeer && !canSendNow && (
          <Notice
            tone="info"
            text={pending.length ? '等待设备建立 DataChannel，或先选择已连接的设备。' : '先添加待发送文件。'}
          />
        )}
      </ToolCard>

      <ToolCard title={'传输记录 ' + snapshot.records.length + ' 条'}>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
          <ActionButton
            label="清空记录"
            compact
            tone="soft"
            disabled={!snapshot.records.length}
            onPress={clearRecords}
          />
        </View>
        {snapshot.records.length ? (
          <View style={{ gap: 10 }}>{snapshot.records.map(renderRecord)}</View>
        ) : (
          <EmptyHint text="暂无传输记录" />
        )}
      </ToolCard>

      {userNotice && <Notice tone={userNotice.tone} text={userNotice.text} />}
    </ScrollView>
  )
}
