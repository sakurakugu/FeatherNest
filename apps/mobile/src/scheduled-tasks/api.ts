/** 定时任务云端接口封装：只通过 useService 的 api 发请求，不额外建请求层。 */
import type { client } from '../features'
import { buildHistoryQueryString } from './helpers'
import type {
  PushChannel,
  ScriptFileContent,
  ScriptFileInfo,
  ScriptRun,
  ScriptRunHistoryQuery,
  ScriptRunHistoryResponse,
  ScriptTask,
  ScriptTaskPayload,
} from './types'

export type ScheduledTasksApi = ReturnType<typeof client>

const base = '/scheduled-tasks'

function encodeFilePath(path: string) {
  return encodeURIComponent(path).replace(/%2F/g, '/')
}

export function getTasks(api: ScheduledTasksApi) {
  return api<ScriptTask[]>(base)
}

export function getRuntimes(api: ScheduledTasksApi) {
  return api<Record<string, string | null>>(base + '/runtimes')
}

/** 推送渠道沿用消息推送模块的既有接口。 */
export function getChannels(api: ScheduledTasksApi) {
  return api<PushChannel[]>('/notifications/channels')
}

export function getScriptFiles(api: ScheduledTasksApi) {
  return api<ScriptFileInfo[]>(base + '/files')
}

export function readScriptFile(api: ScheduledTasksApi, path: string) {
  return api<ScriptFileContent>(base + '/files/' + encodeFilePath(path))
}

export function writeScriptFile(api: ScheduledTasksApi, path: string, content: string) {
  return api<{ path: string; size: number }>(base + '/files/' + encodeFilePath(path), 'PUT', {
    content,
  })
}

export function getGlobalEnvironment(api: ScheduledTasksApi) {
  return api<{ keys: string[] }>(base + '/environment/global')
}

export function saveGlobalEnvironment(
  api: ScheduledTasksApi,
  environment: Record<string, string>,
) {
  return api<{ keys: string[] }>(base + '/environment/global', 'PUT', { environment })
}

export function installPythonPackages(api: ScheduledTasksApi, packages: string[]) {
  return api<{ installed: string[] }>(base + '/dependencies/python', 'POST', { packages })
}

export function installNodePackages(api: ScheduledTasksApi, packages: string[]) {
  return api<{ installed: string[] }>(base + '/dependencies/node', 'POST', { packages })
}

export function saveTask(api: ScheduledTasksApi, id: string | null, payload: ScriptTaskPayload) {
  return id
    ? api<ScriptTask>(base + '/' + encodeURIComponent(id), 'PUT', payload)
    : api<ScriptTask>(base, 'POST', payload)
}

export function deleteTask(api: ScheduledTasksApi, id: string) {
  return api<void>(base + '/' + encodeURIComponent(id), 'DELETE')
}

export function runTask(api: ScheduledTasksApi, id: string) {
  return api<ScriptRun>(base + '/' + encodeURIComponent(id) + '/run', 'POST')
}

export function getRunHistory(api: ScheduledTasksApi, query: ScriptRunHistoryQuery) {
  return api<ScriptRunHistoryResponse>(base + '/runs/history?' + buildHistoryQueryString(query))
}

export function getRunLog(api: ScheduledTasksApi, id: string) {
  return api<ScriptRun>(base + '/runs/' + encodeURIComponent(id))
}

export function cancelRun(api: ScheduledTasksApi, id: string) {
  return api<ScriptRun>(base + '/runs/' + encodeURIComponent(id) + '/cancel', 'POST')
}
