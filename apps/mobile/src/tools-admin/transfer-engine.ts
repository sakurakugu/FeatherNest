import {
  MAX_TRANSFER_BUFFER_BYTES,
  TRANSFER_CHUNK_SIZE,
  buildWebSocketUrl,
  concatChunks,
  createTransferId,
  normalizeBinaryChunk,
  parseTransferText,
  progressPercent,
  type EngineConnectionState,
  type PeerConnectionState,
  type RoomPeer,
  type TransferRecord,
  type TransferSnapshot,
} from './transfer-core'

export type PendingTransferFile = {
  id: string
  name: string
  mimeType: string
  bytes: Uint8Array
}

type PeerSignal =
  | { type: 'offer'; description: RTCSessionDescriptionInit }
  | { type: 'answer'; description: RTCSessionDescriptionInit }
  | { type: 'ice-candidate'; candidate: RTCIceCandidateInit }

type Listener = (snapshot: TransferSnapshot) => void
type WebSocketCtor = new (
  url: string,
  protocols?: string | string[],
  options?: { headers?: Record<string, string> },
) => WebSocket
type RtcCtor = new (configuration: RTCConfiguration) => RTCPeerConnection

function rtcConstructor(): RtcCtor | null {
  const scope = globalThis as unknown as { RTCPeerConnection?: RtcCtor }
  return typeof scope.RTCPeerConnection === 'function' ? scope.RTCPeerConnection : null
}

function delay(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : '未知错误'
}

function copyRecord(record: TransferRecord, hasBytes: boolean): TransferRecord {
  return { ...record, hasBytes }
}

/**
 * 文件中转站信令与 WebRTC DataChannel 协议层，行为对齐云端文件中转站页面。
 * - 使用 RN 内置 WebSocket；带 Authorization: Bearer <设备令牌> 请求头尝试鉴权（当前云端只认 Cookie）。
 * - 使用全局 RTCPeerConnection（需要 react-native-webrtc 并 registerGlobals）。
 * 缺少 RTCPeerConnection 时 connect 会抛出明确的中文错误，UI 层也会提前禁用。
 */
export class TransferEngine {
  private apiBase: string
  private token: string
  private listener: Listener
  private ws: WebSocket | null = null
  private heartbeat: ReturnType<typeof setInterval> | null = null
  private connections = new Map<string, RTCPeerConnection>()
  private channels = new Map<string, RTCDataChannel>()
  private pendingCandidates = new Map<string, RTCIceCandidateInit[]>()
  private incoming = new Map<string, { recordId: string; chunks: Uint8Array[]; received: number }>()
  private receivedFiles = new Map<string, Uint8Array>()
  private peers: RoomPeer[] = []
  private records: TransferRecord[] = []
  private selfId = ''
  private connectionState: EngineConnectionState = 'idle'
  private selectedPeerId = ''
  private error = ''

  constructor(apiBase: string, token: string, listener: Listener) {
    this.apiBase = apiBase
    this.token = token
    this.listener = listener
  }

  snapshot(): TransferSnapshot {
    return {
      connection: this.connectionState,
      selfId: this.selfId,
      peers: this.peers.map((peer) => ({ ...peer })),
      records: this.records.map((record) => copyRecord(record, this.receivedFiles.has(record.id))),
      selectedPeerId: this.selectedPeerId,
      error: this.error,
    }
  }

  private emit() {
    this.listener(this.snapshot())
  }

  private setError(message: string) {
    this.error = message
    this.emit()
  }

  private updatePeerState(peerId: string, state: PeerConnectionState) {
    const peer = this.peers.find((item) => item.id === peerId)
    if (!peer) return
    peer.connectionState = state
    this.emit()
  }

  selectPeer(peerId: string) {
    this.selectedPeerId = peerId
    this.emit()
  }

  connect(roomId: string, deviceName: string) {
    if (!rtcConstructor()) {
      throw Error('当前 Android 环境缺少 RTCPeerConnection（需要安装 react-native-webrtc 并重新构建）')
    }
    this.disconnect()
    this.error = ''
    this.connectionState = 'connecting'
    this.emit()
    const WebSocketImpl = (globalThis as unknown as { WebSocket?: WebSocketCtor }).WebSocket
    if (!WebSocketImpl) {
      this.connectionState = 'idle'
      this.setError('当前环境缺少 WebSocket 能力')
      return
    }
    let socket: WebSocket
    try {
      socket = new WebSocketImpl(buildWebSocketUrl(this.apiBase), undefined, {
        headers: { Authorization: 'Bearer ' + this.token },
      })
    } catch (error) {
      this.connectionState = 'idle'
      this.setError('无法连接文件中转信令：' + errorText(error))
      return
    }
    this.ws = socket
    socket.addEventListener('open', () => {
      if (this.ws !== socket) return
      this.sendWs({ type: 'join', roomId, deviceName })
      if (this.heartbeat) clearInterval(this.heartbeat)
      this.heartbeat = setInterval(() => this.sendWs({ type: 'ping' }), 25_000)
    })
    socket.addEventListener('message', (event: MessageEvent) => {
      void this.handleServerMessage(event.data).catch((error) => {
        this.setError('处理信令失败：' + errorText(error))
      })
    })
    socket.addEventListener('close', (event: CloseEvent) => {
      if (this.ws !== socket) return
      this.ws = null
      this.clearHeartbeat()
      this.connectionState = 'idle'
      this.cleanupConnections(true)
      if (!this.error && event?.code === 1008) {
        this.error = '云端信令拒绝了当前设备会话，请重新登录后重试'
      }
      this.emit()
    })
    socket.addEventListener('error', () => {
      if (this.ws !== socket) return
      this.error = '文件中转信令连接失败，请检查网络或登录状态'
      this.emit()
    })
  }

  disconnect() {
    this.clearHeartbeat()
    const socket = this.ws
    this.ws = null
    if (socket) {
      try {
        socket.close()
      } catch {
        // 关闭失败不影响状态复位
      }
    }
    this.connectionState = 'idle'
    this.selfId = ''
    this.cleanupConnections(true)
    this.peers = []
    this.selectedPeerId = ''
    this.emit()
  }

  private clearHeartbeat() {
    if (this.heartbeat) {
      clearInterval(this.heartbeat)
      this.heartbeat = null
    }
  }

  private cleanupConnections(clearPeers: boolean) {
    for (const connection of this.connections.values()) {
      try {
        connection.close()
      } catch {}
    }
    for (const channel of this.channels.values()) {
      try {
        channel.close()
      } catch {}
    }
    this.connections.clear()
    this.channels.clear()
    this.pendingCandidates.clear()
    this.incoming.clear()
    if (clearPeers) this.peers = []
  }

  private sendWs(payload: Record<string, unknown>) {
    if (this.ws && this.ws.readyState === 1) {
      this.ws.send(JSON.stringify(payload))
    }
  }

  private sendSignal(peerId: string, signal: PeerSignal) {
    this.sendWs({ type: 'signal', to: peerId, signal })
  }

  private async handleServerMessage(raw: unknown) {
    if (typeof raw !== 'string') return
    let message: Record<string, any>
    try {
      message = JSON.parse(raw) as Record<string, any>
    } catch {
      return
    }
    if (message.type === 'joined') {
      this.selfId = String(message.peerId ?? '')
      this.peers = (Array.isArray(message.peers) ? message.peers : []).map(
        (peer: { id: string; deviceName: string }) => ({
          id: String(peer.id),
          deviceName: String(peer.deviceName ?? '未知设备'),
          connectionState: 'connecting' as PeerConnectionState,
        }),
      )
      this.selectedPeerId = this.peers[0]?.id ?? ''
      this.connectionState = 'connected'
      this.error = ''
      this.emit()
      return
    }
    if (message.type === 'peer-joined') {
      const peer = message.peer as { id: string; deviceName?: string } | undefined
      if (!peer?.id) return
      if (!this.peers.some((item) => item.id === peer.id)) {
        this.peers = [
          ...this.peers,
          {
            id: String(peer.id),
            deviceName: String(peer.deviceName ?? '未知设备'),
            connectionState: 'connecting',
          },
        ]
      }
      if (!this.selectedPeerId) this.selectedPeerId = String(peer.id)
      this.emit()
      try {
        await this.ensurePeer(String(peer.id), true)
      } catch (error) {
        this.setError('无法建立直连：' + errorText(error))
      }
      return
    }
    if (message.type === 'peer-left') {
      this.removePeer(String(message.peerId ?? ''))
      return
    }
    if (message.type === 'signal') {
      try {
        await this.handleSignal(String(message.from ?? ''), message.signal as PeerSignal)
      } catch (error) {
        this.setError('处理直连信令失败：' + errorText(error))
      }
      return
    }
    if (message.type === 'signal-error' || message.type === 'error') {
      this.error = String(message.message ?? '信令服务返回错误')
      this.emit()
    }
  }

  private removePeer(peerId: string) {
    if (!peerId) return
    this.closePeer(peerId)
    this.peers = this.peers.filter((peer) => peer.id !== peerId)
    if (this.selectedPeerId === peerId) this.selectedPeerId = this.peers[0]?.id ?? ''
    this.emit()
  }

  private closePeer(peerId: string) {
    try {
      this.connections.get(peerId)?.close()
    } catch {}
    try {
      this.channels.get(peerId)?.close()
    } catch {}
    this.connections.delete(peerId)
    this.channels.delete(peerId)
    this.pendingCandidates.delete(peerId)
    this.incoming.delete(peerId)
  }

  private async ensurePeer(peerId: string, createOffer: boolean): Promise<RTCPeerConnection> {
    const existing = this.connections.get(peerId)
    if (existing) return existing
    const Ctor = rtcConstructor()
    if (!Ctor) throw Error('当前 Android 环境缺少 RTCPeerConnection')
    const connection = new Ctor({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] })
    this.connections.set(peerId, connection)
    connection.addEventListener('icecandidate', (event) => {
      if (!event.candidate) return
      const candidate =
        typeof (event.candidate as unknown as { toJSON?: () => RTCIceCandidateInit }).toJSON === 'function'
          ? (event.candidate as unknown as { toJSON: () => RTCIceCandidateInit }).toJSON()
          : (event.candidate as unknown as RTCIceCandidateInit)
      this.sendSignal(peerId, { type: 'ice-candidate', candidate })
    })
    connection.addEventListener('connectionstatechange', () => {
      const state = connection.connectionState
      if (state === 'connected') this.updatePeerState(peerId, 'connected')
      else if (state === 'failed') this.updatePeerState(peerId, 'failed')
      else if (state === 'disconnected' || state === 'closed') this.updatePeerState(peerId, 'disconnected')
      else this.updatePeerState(peerId, 'connecting')
    })
    connection.addEventListener('datachannel', (event) => {
      this.bindChannel(peerId, event.channel)
    })
    if (createOffer) {
      const channel = connection.createDataChannel('file-transfer', { ordered: true })
      this.bindChannel(peerId, channel)
      const offer = await connection.createOffer()
      await connection.setLocalDescription(offer)
      this.sendSignal(peerId, { type: 'offer', description: offer })
    }
    return connection
  }

  private bindChannel(peerId: string, channel: RTCDataChannel) {
    this.channels.set(peerId, channel)
    try {
      channel.binaryType = 'arraybuffer'
    } catch {}
    channel.addEventListener('open', () => {
      this.updatePeerState(peerId, 'connected')
    })
    channel.addEventListener('close', () => {
      this.updatePeerState(peerId, 'disconnected')
    })
    channel.addEventListener('error', () => {
      this.updatePeerState(peerId, 'failed')
    })
    channel.addEventListener('message', (event: MessageEvent) => {
      void this.handleChannelMessage(peerId, event.data).catch((error) => {
        this.setError('接收文件失败：' + errorText(error))
      })
    })
  }

  private async handleSignal(peerId: string, signal: PeerSignal) {
    if (!peerId || !signal) return
    const connection = await this.ensurePeer(peerId, false)
    if (signal.type === 'offer') {
      await connection.setRemoteDescription(signal.description)
      await this.flushPendingCandidates(peerId, connection)
      const answer = await connection.createAnswer()
      await connection.setLocalDescription(answer)
      this.sendSignal(peerId, { type: 'answer', description: answer })
      return
    }
    if (signal.type === 'answer') {
      await connection.setRemoteDescription(signal.description)
      await this.flushPendingCandidates(peerId, connection)
      return
    }
    if (signal.type === 'ice-candidate') {
      if (!connection.remoteDescription) {
        const queue = this.pendingCandidates.get(peerId) ?? []
        queue.push(signal.candidate)
        this.pendingCandidates.set(peerId, queue)
        return
      }
      await connection.addIceCandidate(signal.candidate)
    }
  }

  private async flushPendingCandidates(peerId: string, connection: RTCPeerConnection) {
    const queue = this.pendingCandidates.get(peerId)
    if (!queue?.length) return
    this.pendingCandidates.delete(peerId)
    for (const candidate of queue) {
      try {
        await connection.addIceCandidate(candidate)
      } catch {}
    }
  }

  private async handleChannelMessage(peerId: string, raw: unknown) {
    if (typeof raw === 'string') {
      this.handleTextMessage(peerId, raw)
      return
    }
    const incoming = this.incoming.get(peerId)
    if (!incoming) return
    const chunk = await normalizeBinaryChunk(raw)
    if (!chunk) return
    incoming.chunks.push(chunk.slice())
    incoming.received += chunk.byteLength
    const record = this.records.find((item) => item.id === incoming.recordId)
    if (!record) return
    record.transferredSize = Math.min(record.fileSize, incoming.received)
    record.progress = progressPercent(incoming.received, record.fileSize)
    this.emit()
  }

  private handleTextMessage(peerId: string, raw: string) {
    const message = parseTransferText(raw)
    if (message.type === 'file-meta') {
      const peer = this.peers.find((item) => item.id === peerId)
      const previous = this.incoming.get(peerId)
      if (previous) {
        const previousRecord = this.records.find((item) => item.id === previous.recordId)
        if (previousRecord && previousRecord.status === 'receiving') {
          previousRecord.status = 'error'
          previousRecord.errorMessage = '被同一设备的新传输覆盖'
        }
      }
      const record: TransferRecord = {
        id: message.transferId || createTransferId(),
        direction: 'incoming',
        peerId,
        peerName: peer?.deviceName ?? '未知设备',
        fileName: message.fileName,
        fileSize: message.fileSize,
        mimeType: message.mimeType,
        transferredSize: 0,
        progress: 0,
        status: 'receiving',
      }
      this.records.unshift(record)
      this.incoming.set(peerId, { recordId: record.id, chunks: [], received: 0 })
      this.emit()
      return
    }
    if (message.type === 'file-complete') {
      const incoming = this.incoming.get(peerId)
      if (!incoming || incoming.recordId !== message.transferId) return
      const record = this.records.find((item) => item.id === message.transferId)
      if (!record) return
      const bytes = concatChunks(incoming.chunks, incoming.received)
      this.receivedFiles.set(record.id, bytes)
      record.transferredSize = record.fileSize
      record.progress = 100
      record.status = 'done'
      this.incoming.delete(peerId)
      this.emit()
    }
  }

  getReceivedBytes(recordId: string): Uint8Array | undefined {
    return this.receivedFiles.get(recordId)
  }

  /** 目标设备的数据通道是否已经打开，可用于发送。 */
  canSend(peerId: string): boolean {
    const channel = this.channels.get(peerId)
    return !!channel && channel.readyState === 'open'
  }

  clearRecords() {
    this.records = []
    this.receivedFiles.clear()
    this.incoming.clear()
    this.emit()
  }

  private async waitForBuffer(channel: RTCDataChannel) {
    let waitCount = 0
    while (channel.bufferedAmount > MAX_TRANSFER_BUFFER_BYTES) {
      if (channel.readyState !== 'open') throw Error('直传通道已断开')
      await delay(40)
      waitCount += 1
      if (waitCount > 4500) throw Error('发送缓冲区长时间未释放（约 3 分钟），已中止')
    }
    if (channel.readyState !== 'open') throw Error('直传通道已断开')
  }

  private async sendSingleFile(channel: RTCDataChannel, peer: RoomPeer, file: PendingTransferFile) {
    const transferId = createTransferId()
    const record: TransferRecord = {
      id: transferId,
      direction: 'outgoing',
      peerId: peer.id,
      peerName: peer.deviceName,
      fileName: file.name,
      fileSize: file.bytes.length,
      mimeType: file.mimeType,
      transferredSize: 0,
      progress: 0,
      status: 'sending',
    }
    this.records.unshift(record)
    this.emit()
    try {
      channel.send(
        JSON.stringify({
          type: 'file-meta',
          transferId,
          fileName: file.name,
          fileSize: file.bytes.length,
          mimeType: file.mimeType,
        }),
      )
      let offset = 0
      while (offset < file.bytes.length) {
        await this.waitForBuffer(channel)
        const chunk = file.bytes.slice(offset, offset + TRANSFER_CHUNK_SIZE)
        channel.send(chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength))
        offset += chunk.byteLength
        record.transferredSize = offset
        record.progress = progressPercent(offset, file.bytes.length)
        this.emit()
      }
      channel.send(JSON.stringify({ type: 'file-complete', transferId }))
      record.status = 'done'
      record.progress = 100
      record.transferredSize = file.bytes.length
      this.emit()
    } catch (error) {
      record.status = 'error'
      record.errorMessage = errorText(error) || '发送失败'
      this.emit()
    }
  }

  async sendFiles(files: PendingTransferFile[], peerId: string) {
    const peer = this.peers.find((item) => item.id === peerId)
    const channel = this.channels.get(peerId)
    if (!peer) {
      this.setError('请先选择目标设备')
      return
    }
    if (!channel || channel.readyState !== 'open') {
      this.setError('目标设备尚未建立直传通道')
      return
    }
    for (const file of files) {
      await this.sendSingleFile(channel, peer, file)
    }
  }

  destroy() {
    // 组件卸载清理时不再触发 setState。
    this.listener = () => {}
    this.disconnect()
    this.records = []
    this.receivedFiles.clear()
  }
}
