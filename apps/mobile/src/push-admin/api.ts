/** 推送管理云端接口封装；写操作等待云端返回后才继续。 */
import type { Session } from '../cloud'
import type { client } from '../features'
import { requestRaw } from '../files-protocols/net.ts'
import { buildHistoryPath } from './helpers.ts'
import type {
  ChannelTestResult,
  FriendLinkChannelsConfig,
  PhonePushConfig,
  PhonePushUpdate,
  PushChannel,
  PushChannelCreatePayload,
  PushChannelUpdatePayload,
  PushRecordDetail,
  PushRecordList,
  PushResult,
  PushToken,
  PushTokenCreated,
  PushTokenPayload,
  PushTokenUpdatePayload,
} from './types'

export type PushApi = ReturnType<typeof client>

const ROOT = '/notifications'
const enc = encodeURIComponent

function channelPath(id: string) {
  return ROOT + '/channels/' + enc(id)
}

export function getChannels(api: PushApi) {
  return api<PushChannel[]>(ROOT + '/channels')
}

export function createChannel(api: PushApi, payload: PushChannelCreatePayload) {
  return api<PushChannel>(ROOT + '/channels', 'POST', payload)
}

export function updateChannel(api: PushApi, id: string, payload: PushChannelUpdatePayload) {
  return api<PushChannel>(channelPath(id), 'PATCH', payload)
}

export function deleteChannel(api: PushApi, id: string) {
  return api<void>(channelPath(id), 'DELETE')
}

/**
 * 测试推送与重新推送可能超过通用请求的 15 秒时限，沿用 files-protocols/net 的
 * 长超时请求（保留设备会话与 Unauthorized 处理）。
 */
export function testChannel(session: Pick<Session, 'base' | 'token'>, id: string) {
  return requestRaw<ChannelTestResult>(
    session,
    channelPath(id) + '/test',
    'json',
    { method: 'POST', timeoutMs: 60000 },
  )
}

export function getTokens(api: PushApi) {
  return api<PushToken[]>(ROOT + '/tokens')
}

export function createToken(api: PushApi, payload: PushTokenPayload) {
  return api<PushTokenCreated>(ROOT + '/tokens', 'POST', payload)
}

export function updateToken(api: PushApi, id: string, payload: PushTokenUpdatePayload) {
  return api<void>(ROOT + '/tokens/' + enc(id), 'PATCH', payload)
}

export function resetToken(api: PushApi, id: string) {
  return api<PushTokenCreated>(ROOT + '/tokens/' + enc(id) + '/reset', 'POST')
}

export function deleteToken(api: PushApi, id: string) {
  return api<void>(ROOT + '/tokens/' + enc(id), 'DELETE')
}

export function getFriendLinkChannels(api: PushApi) {
  return api<FriendLinkChannelsConfig>(ROOT + '/friend-link-channels')
}

export function saveFriendLinkChannels(api: PushApi, payload: FriendLinkChannelsConfig) {
  return api<FriendLinkChannelsConfig>(ROOT + '/friend-link-channels', 'PUT', payload)
}

export function getPhoneSettings(api: PushApi) {
  return api<PhonePushConfig>(ROOT + '/phone/devices')
}

export function savePhoneSettings(api: PushApi, payload: PhonePushUpdate) {
  return api<void>(ROOT + '/phone/devices', 'PUT', payload)
}

export function getHistory(api: PushApi, page: number, size: number, keyword: string) {
  return api<PushRecordList>(buildHistoryPath(page, size, keyword))
}

export function getHistoryDetail(api: PushApi, id: string) {
  return api<PushRecordDetail>(ROOT + '/history/' + enc(id))
}

/** 重发可能需要等待顺序渠道逐一确认，使用更长超时并在超时后提示刷新核对。 */
export function resendHistory(session: Pick<Session, 'base' | 'token'>, id: string) {
  return requestRaw<{ results: PushResult[] }>(
    session,
    ROOT + '/history/' + enc(id) + '/resend',
    'json',
    { method: 'POST', timeoutMs: 300000 },
  )
}
