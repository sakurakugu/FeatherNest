import { NativeModules, Platform } from 'react-native'
// expo-file-system 随 expo@58 的依赖安装在嵌套 node_modules 中，未在 app 依赖里重复声明。
// 通过相对路径引用，避免新增共享依赖；如果升级 Expo 后路径变更，此处的文件保存功能会降级提示。
import * as LegacyFileSystem from '../../node_modules/expo/node_modules/expo-file-system/build/legacy/index.js'
import { bytesToBase64, decodeImage, type ImageCanvas } from './imageCodec'

export type PickedFile = { name: string; type: string; uri: string }
export type LoadedImage = { picked: PickedFile; bytes: Uint8Array; canvas: ImageCanvas }

type NestPhonePicker = { pick?: (mode: string) => Promise<unknown> }

export function hasNativePicker(): boolean {
  const phone = NativeModules.NestPhone as NestPhonePicker | undefined
  return typeof phone?.pick === 'function'
}

function validatePicked(value: unknown): PickedFile | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  if (typeof raw.uri !== 'string' || !raw.uri) return null
  return {
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : '未命名文件',
    type: typeof raw.type === 'string' && raw.type ? raw.type : 'application/octet-stream',
    uri: raw.uri,
  }
}

/** 调用现有 Android NestPhone 原生选择器（ACTION_OPEN_DOCUMENT，单选）。 */
export async function pickNativeFile(mode: 'image' | 'file'): Promise<PickedFile | null> {
  const phone = NativeModules.NestPhone as NestPhonePicker | undefined
  if (typeof phone?.pick !== 'function') throw Error('当前环境不支持系统文件选择器')
  const value = await phone.pick(mode)
  return validatePicked(value)
}

/** 读取 content:// 或 file:// 文件字节：优先 XHR，失败再用 fetch 兜底。 */
export async function readUriBytes(uri: string): Promise<Uint8Array> {
  try {
    const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open('GET', uri)
      xhr.responseType = 'arraybuffer'
      xhr.onload = () => {
        if (xhr.response instanceof ArrayBuffer) resolve(xhr.response)
        else reject(Error('无法读取文件内容'))
      }
      xhr.onerror = () => reject(Error('无法读取文件内容'))
      xhr.onabort = () => reject(Error('已取消读取'))
      xhr.send()
    })
    return new Uint8Array(buffer)
  } catch {
    const response = await fetch(uri)
    if (!response.ok) throw Error('无法读取所选文件（' + response.status + '）')
    return new Uint8Array(await response.arrayBuffer())
  }
}

export function looksLikeImage(picked: PickedFile): boolean {
  if (picked.type.startsWith('image/')) return true
  return /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(picked.name)
}

export async function loadPickedImage(picked: PickedFile): Promise<LoadedImage> {
  if (!looksLikeImage(picked)) throw Error('请选择图片文件（支持 JPG、PNG）')
  const bytes = await readUriBytes(picked.uri)
  if (!bytes.length) throw Error('图片文件为空')
  const canvas = decodeImage(bytes)
  return { picked, bytes, canvas }
}

export function sanitizeFileName(name: string, fallback = 'image'): string {
  const cleaned = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim()
  return (cleaned || fallback).slice(0, 100)
}

/** 规范化不带扩展名的文件名，并拼上目标扩展名。 */
export function buildOutputFileName(name: string, extension: string, fallback: string): string {
  const base = (name || '').trim().replace(/\.[^.]+$/, '') || fallback
  return sanitizeFileName(base, fallback) + '.' + extension
}

export function toDataUri(bytes: Uint8Array, mime: string): string {
  return 'data:' + mime + ';base64,' + bytesToBase64(bytes)
}

export type SaveResult = { uri: string; message: string }

/** 保存到用户通过系统目录选择器指定的位置；Android 使用 StorageAccessFramework。 */
export async function saveBytesToChosenDirectory(
  fileName: string,
  mime: string,
  bytes: Uint8Array,
): Promise<SaveResult | null> {
  const safeName = sanitizeFileName(fileName, 'image-' + Date.now())
  const base64 = bytesToBase64(bytes)
  if (Platform.OS === 'android') {
    const saf = (LegacyFileSystem as unknown as {
      StorageAccessFramework?: {
        requestDirectoryPermissionsAsync?: () => Promise<{ granted: boolean; directoryUri: string }>
        createFileAsync?: (directoryUri: string, fileName: string, mimeType: string) => Promise<string>
      }
    }).StorageAccessFramework
    if (saf?.requestDirectoryPermissionsAsync && saf.createFileAsync) {
      const permission = await saf.requestDirectoryPermissionsAsync()
      if (!permission?.granted) return null
      const uri = await saf.createFileAsync(permission.directoryUri, safeName, mime)
      await LegacyFileSystem.writeAsStringAsync(uri, base64, { encoding: 'base64' })
      return { uri, message: '已保存到所选目录：' + safeName }
    }
  }
  const cacheDirectory = (LegacyFileSystem as unknown as { cacheDirectory?: string }).cacheDirectory
  if (!cacheDirectory) throw Error('当前环境没有可用的文件写入能力')
  const uri = cacheDirectory.replace(/\/+$/, '') + '/' + safeName
  await LegacyFileSystem.writeAsStringAsync(uri, base64, { encoding: 'base64' })
  return { uri, message: '已写入应用缓存：' + uri }
}

/** 仅写入应用缓存目录，供“临时文件”或后续手动保存使用。 */
export async function writeTempBytes(fileName: string, bytes: Uint8Array): Promise<string | null> {
  const cacheDirectory = (LegacyFileSystem as unknown as { cacheDirectory?: string }).cacheDirectory
  if (!cacheDirectory) return null
  const uri = cacheDirectory.replace(/\/+$/, '') + '/' + sanitizeFileName(fileName, 'temp-' + Date.now())
  await LegacyFileSystem.writeAsStringAsync(uri, bytesToBase64(bytes), { encoding: 'base64' })
  return uri
}



export type SaveDirectory = { uri: string; isCache: boolean }

/** 选择保存目录：Android 走 SAF 目录授权，其它平台回退到应用缓存目录。 */
export async function chooseSaveDirectory(): Promise<SaveDirectory | null> {
  const saf = (LegacyFileSystem as unknown as {
    StorageAccessFramework?: {
      requestDirectoryPermissionsAsync?: () => Promise<{ granted: boolean; directoryUri: string }>
    }
  }).StorageAccessFramework
  const cacheDirectory = (LegacyFileSystem as unknown as { cacheDirectory?: string }).cacheDirectory
  if (Platform.OS === 'android' && saf?.requestDirectoryPermissionsAsync) {
    const permission = await saf.requestDirectoryPermissionsAsync()
    if (!permission?.granted) return null
    return { uri: permission.directoryUri, isCache: false }
  }
  if (!cacheDirectory) throw Error('当前环境没有可用的文件写入能力')
  return { uri: cacheDirectory, isCache: true }
}

export async function writeBytesToSaveDirectory(
  directory: SaveDirectory,
  fileName: string,
  mime: string,
  bytes: Uint8Array,
): Promise<string> {
  const safeName = sanitizeFileName(fileName, 'image-' + Date.now())
  let uri = directory.uri.replace(/\/+$/, '') + '/' + safeName
  if (!directory.isCache) {
    const saf = (LegacyFileSystem as unknown as {
      StorageAccessFramework?: {
        createFileAsync?: (directoryUri: string, fileName: string, mimeType: string) => Promise<string>
      }
    }).StorageAccessFramework
    if (!saf?.createFileAsync) throw Error('当前环境缺少目录写入能力')
    uri = await saf.createFileAsync(directory.uri, safeName, mime)
  }
  await LegacyFileSystem.writeAsStringAsync(uri, bytesToBase64(bytes), { encoding: 'base64' })
  return uri
}

export type SaveManyEntry = { fileName: string; mime: string; bytes: Uint8Array }
export type SaveManyResult = { saved: number; failed: number; errors: string[] }

/** 批量保存时只弹一次目录选择，然后逐个写入所选目录。 */
export async function saveManyBytesToChosenDirectory(
  entries: SaveManyEntry[],
): Promise<SaveManyResult | null> {
  if (!entries.length) return { saved: 0, failed: 0, errors: [] }
  const saf = (LegacyFileSystem as unknown as {
    StorageAccessFramework?: {
      requestDirectoryPermissionsAsync?: () => Promise<{ granted: boolean; directoryUri: string }>
      createFileAsync?: (directoryUri: string, fileName: string, mimeType: string) => Promise<string>
    }
  }).StorageAccessFramework
  const cacheDirectory = (LegacyFileSystem as unknown as { cacheDirectory?: string }).cacheDirectory
  let directoryUri = ''
  if (Platform.OS === 'android' && saf?.requestDirectoryPermissionsAsync && saf.createFileAsync) {
    const permission = await saf.requestDirectoryPermissionsAsync()
    if (!permission?.granted) return null
    directoryUri = permission.directoryUri
  } else if (!cacheDirectory) {
    throw Error('当前环境没有可用的文件写入能力')
  }
  let saved = 0
  let failed = 0
  const errors: string[] = []
  for (const entry of entries) {
    const safeName = sanitizeFileName(entry.fileName, 'image-' + Date.now())
    try {
      const uri = directoryUri
        ? await saf!.createFileAsync!(directoryUri, safeName, entry.mime)
        : cacheDirectory!.replace(/\/+$/, '') + '/' + safeName
      await LegacyFileSystem.writeAsStringAsync(uri, bytesToBase64(entry.bytes), { encoding: 'base64' })
      saved += 1
    } catch (error) {
      failed += 1
      errors.push(safeName + '：' + (error instanceof Error ? error.message : '写入失败'))
    }
  }
  return { saved, failed, errors }
}

export async function deleteTempFile(uri: string | null): Promise<void> {
  if (!uri) return
  try {
    await LegacyFileSystem.deleteAsync(uri, { idempotent: true })
  } catch {
    // 删除临时文件失败不影响主要流程
  }
}
