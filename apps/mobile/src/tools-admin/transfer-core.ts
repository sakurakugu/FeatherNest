export type PeerConnectionState = 'connecting' | 'connected' | 'disconnected' | 'failed'
export type TransferStatus = 'waiting' | 'sending' | 'receiving' | 'done' | 'error'
export type TransferDirection = 'incoming' | 'outgoing'

export type RoomPeer = {
  id: string
  deviceName: string
  connectionState: PeerConnectionState
}

export type TransferRecord = {
  id: string
  direction: TransferDirection
  peerId: string
  peerName: string
  fileName: string
  fileSize: number
  mimeType: string
  transferredSize: number
  progress: number
  status: TransferStatus
  errorMessage?: string
  hasBytes?: boolean
}

export type EngineConnectionState = 'idle' | 'connecting' | 'connected'

export type TransferSnapshot = {
  connection: EngineConnectionState
  selfId: string
  peers: RoomPeer[]
  records: TransferRecord[]
  selectedPeerId: string
  error: string
}

export const TRANSFER_CHUNK_SIZE = 16 * 1024
export const MAX_TRANSFER_BUFFER_BYTES = 2 * 1024 * 1024
export const ROOM_ID_RANGE = { min: 4, max: 32 }
export const DEVICE_NAME_MAX_LENGTH = 48

/** 与云端 file_transfer.api.加入房间消息 的校验一致。 */
export function normalizeRoomId(value: string): string {
  return value.trim().replace(/\s+/g, '').slice(0, ROOM_ID_RANGE.max)
}

export function isValidRoomId(value: string): boolean {
  return /^[a-zA-Z0-9_-]{4,32}$/.test(value)
}

export function normalizeDeviceName(value: string): string {
  return value.trim().slice(0, DEVICE_NAME_MAX_LENGTH)
}

export function generateRoomId(random: () => number = Math.random): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  let id = ''
  for (let i = 0; i < 6; i++) id += alphabet[Math.floor(random() * alphabet.length) % alphabet.length]
  return id
}

export function createTransferId(random: () => number = Math.random): string {
  return (
    Date.now().toString(36) +
    '-' +
    Math.floor(random() * 0xffffffff).toString(16) +
    Math.floor(random() * 0xffffffff).toString(16)
  )
}

/** http(s) API 基地址转换为 ws(s) /file-transfer/ws；去掉查询参数与末尾斜杠。 */
export function buildWebSocketUrl(apiBase: string): string {
  // 不用 URL 的 setter：React Native 内置 URL 实现不保证支持修改 protocol/pathname。
  const match = /^(https?):\/\/([^/?#\s]+)([^?#\s]*)/i.exec(apiBase.trim())
  if (!match) throw Error('API 地址无效，无法生成 WebSocket 地址')
  const protocol = match[1].toLowerCase() === 'https' ? 'wss' : 'ws'
  const path = match[3].replace(/\/+$/, '')
  return protocol + '://' + match[2] + path + '/file-transfer/ws'
}

export function formatTransferSize(size: number): string {
  if (!Number.isFinite(size) || size < 0) return '0 B'
  if (size < 1024) return Math.round(size) + ' B'
  if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB'
  if (size < 1024 * 1024 * 1024) return (size / 1024 / 1024).toFixed(1) + ' MB'
  return (size / 1024 / 1024 / 1024).toFixed(2) + ' GB'
}

export function progressPercent(transferred: number, total: number): number {
  if (!Number.isFinite(total) || total <= 0) return transferred > 0 ? 100 : 0
  return Math.max(0, Math.min(100, Math.round((transferred / total) * 100)))
}

export function transferStatusLabel(status: TransferStatus): string {
  const labels: Record<TransferStatus, string> = {
    waiting: '等待',
    sending: '发送中',
    receiving: '接收中',
    done: '完成',
    error: '失败',
  }
  return labels[status]
}

export function peerStateLabel(state: PeerConnectionState): string {
  const labels: Record<PeerConnectionState, string> = {
    connecting: '连接中',
    connected: '已连接',
    disconnected: '已断开',
    failed: '连接失败',
  }
  return labels[state]
}

export function concatChunks(chunks: Uint8Array[], totalBytes?: number): Uint8Array {
  const total = totalBytes ?? chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    const remaining = total - offset
    if (remaining <= 0) break
    const part = chunk.byteLength > remaining ? chunk.subarray(0, remaining) : chunk
    out.set(part, offset)
    offset += part.byteLength
  }
  return out
}

export type ParsedTransferText =
  | { type: 'file-meta'; transferId: string; fileName: string; fileSize: number; mimeType: string }
  | { type: 'file-complete'; transferId: string }
  | { type: 'unknown' }

export function parseTransferText(raw: string): ParsedTransferText {
  try {
    const value = JSON.parse(raw) as Record<string, unknown>
    if (value.type === 'file-meta') {
      return {
        type: 'file-meta',
        transferId: String(value.transferId ?? ''),
        fileName: String(value.fileName ?? '未命名文件'),
        fileSize: Math.max(0, Number(value.fileSize) || 0),
        mimeType: String(value.mimeType ?? 'application/octet-stream'),
      }
    }
    if (value.type === 'file-complete') {
      return { type: 'file-complete', transferId: String(value.transferId ?? '') }
    }
  } catch {
    // 不是 JSON 的文本消息直接忽略
  }
  return { type: 'unknown' }
}

/** 把二进制消息统一成 Uint8Array，兼容 ArrayBuffer、TypedArray 与 Blob。 */
export async function normalizeBinaryChunk(data: unknown): Promise<Uint8Array | null> {
  if (data instanceof ArrayBuffer) return new Uint8Array(data)
  if (ArrayBuffer.isView(data)) {
    const view = data as ArrayBufferView
    return new Uint8Array(view.buffer, view.byteOffset, view.byteLength)
  }
  const maybeBlob = data as { arrayBuffer?: () => Promise<ArrayBuffer> } | null
  if (maybeBlob && typeof maybeBlob.arrayBuffer === 'function') {
    try {
      return new Uint8Array(await maybeBlob.arrayBuffer())
    } catch {
      return null
    }
  }
  return null
}

export function detectWebRtcSupport(): boolean {
  const scope = globalThis as unknown as { RTCPeerConnection?: unknown }
  return typeof scope.RTCPeerConnection === 'function'
}

/** 移动端当前直传能力说明；后续装上依赖/补后端鉴权后按真实检测结果启用。 */
export type DirectTransferCapabilities = {
  webrtc: boolean
  /** 云端 WS 目前仅校验浏览器 Cookie session_id，移动端即使能带 Authorization 也会被拒绝。 */
  bearerSignaling: boolean
}

export function detectDirectTransferCapabilities(): DirectTransferCapabilities {
  return { webrtc: detectWebRtcSupport(), bearerSignaling: false }
}
