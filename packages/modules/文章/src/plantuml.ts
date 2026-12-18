import { deflateSync } from 'fflate'

/** PlantUML 压缩编码使用的字母表：0-9A-Za-z-_。 */
const PLANTUML字母表 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_'

function 编码六位值(value: number): string {
  return PLANTUML字母表.charAt(value & 0x3f)
}

function 编码三字节(b1: number, b2: number, b3: number): string {
  const c1 = b1 >> 2
  const c2 = ((b1 & 0x3) << 4) | (b2 >> 4)
  const c3 = ((b2 & 0xf) << 2) | (b3 >> 6)
  const c4 = b3 & 0x3f
  return 编码六位值(c1) + 编码六位值(c2) + 编码六位值(c3) + 编码六位值(c4)
}

/** 按 PlantUML 约定编码已压缩的字节，末尾不补 `=`。 */
export function 编码PlantUML字节(bytes: Uint8Array): string {
  let result = ''
  for (let index = 0; index < bytes.length; index += 3) {
    if (index + 2 === bytes.length) {
      result += 编码三字节(bytes[index]!, bytes[index + 1]!, 0)
    } else if (index + 1 === bytes.length) {
      result += 编码三字节(bytes[index]!, 0, 0)
    } else {
      result += 编码三字节(bytes[index]!, bytes[index + 1]!, bytes[index + 2]!)
    }
  }
  return result
}

/**
 * 将 PlantUML 源码转为可拼接到 `/svg/` 后的编码。
 * 依次执行 UTF-8 编码、raw DEFLATE 压缩和 PlantUML 专用 base64 编码。
 */
export function 编码PlantUML源码(source: string): string {
  const bytes = new TextEncoder().encode(source)
  const deflated = deflateSync(bytes, { level: 9 })
  return 编码PlantUML字节(deflated)
}

/**
 * 在 PlantUML 源码头部注入 `!theme` 主题指令。
 * 源码已显式设置主题或背景色时保持原样，避免覆盖作者意图。
 */
export function 注入PlantUML主题(source: string, themeName: string): string {
  const theme = themeName.trim()
  if (!theme) {
    return source
  }
  if (/^\s*!theme\s+\S+/m.test(source) || /^\s*skinparam\s+backgroundColor\b/im.test(source)) {
    return source
  }

  const themeDirective = `!theme ${theme}`
  const startumlMatch = source.match(/^[^\S\r\n]*@startuml[^\r\n]*\r?\n?/)
  if (startumlMatch) {
    const insertAt = (startumlMatch.index ?? 0) + startumlMatch[0].length
    return `${source.slice(0, insertAt)}${themeDirective}\n${source.slice(insertAt)}`
  }
  return `${themeDirective}\n${source}`
}

/** 拼接 PlantUML 服务器 SVG 地址，自动去掉地址尾部斜杠。 */
export function 构建PlantUML地址(server: string, encoded: string): string {
  return `${server.trim().replace(/\/+$/, '')}/svg/${encoded}`
}
