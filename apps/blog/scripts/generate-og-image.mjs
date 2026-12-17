#!/usr/bin/env node
/**
 * 使用 Takumi 生成博客分享图（1200×630 PNG）。
 * 由 generate-static.py 通过标准输入传入站点信息与文章列表，图片由本脚本原子写入目标目录。
 */

import { chmodSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Renderer } from 'takumi-js/node'

const 图宽 = 1200
const 图高 = 630
const 字体名 = 'Noto Sans SC'
const 脚本目录 = dirname(fileURLToPath(import.meta.url))
const 博客目录 = resolve(脚本目录, '..')
const 站点图标路径 = resolve(博客目录, 'public/favicon/icon-512.png')

function 整理文本(值) {
  return String(值 ?? '')
    .replace(/\s+/g, ' ')
    .trim()
}

function 解析UnicodeRange(值) {
  return 值.split(',').map((部分) => {
    const 原文 = 部分.trim().replace(/^U\+/i, '')
    const [开始, 结束] = 原文.split('-')
    const 转码点 = (文本) => Number.parseInt(文本.replace(/\?/g, '0'), 16)
    return [转码点(开始), 转码点((结束 ?? 开始).replace(/\?/g, 'F'))]
  })
}

async function 创建渲染器() {
  const 引入 = createRequire(import.meta.url)
  const unicode路径 = 引入.resolve('@fontsource-variable/noto-sans-sc/unicode.json')
  const 字体目录 = dirname(unicode路径)
  const 分片范围 = JSON.parse(readFileSync(unicode路径, 'utf8'))
  const 渲染器 = new Renderer()

  // Noto Sans SC 按 Unicode 范围切成百余个 woff2 分片，逐个注册为同一个字体家族。
  for (const [分片, 范围] of Object.entries(分片范围)) {
    const 名称 = 分片.replace(/^\[|\]$/g, '')
    const 数据 = readFileSync(resolve(字体目录, 'files', `noto-sans-sc-${名称}-wght-normal.woff2`))
    await 渲染器.registerFont(
      {
        name: 字体名,
        data: 数据,
        style: 'normal',
        unicodeRange: 解析UnicodeRange(范围),
      },
      `noto-sans-sc-${名称}`,
    )
  }

  return 渲染器
}

const 日期格式器 = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
})

function 格式化发布日期(值) {
  if (!值) return ''
  const 日期 = new Date(值)
  if (Number.isNaN(日期.getTime())) return ''
  const 部分 = Object.fromEntries(日期格式器.formatToParts(日期).map((项) => [项.type, 项.value]))
  return `${部分.year} 年 ${部分.month} 月 ${部分.day} 日`
}

function 装饰圆(样式) {
  return { type: 'container', style: { position: 'absolute', display: 'flex', ...样式 } }
}

function 创建站点图标节点(尺寸, 圆角) {
  return {
    type: 'image',
    src: 'site-icon',
    width: 尺寸,
    height: 尺寸,
    style: { width: 尺寸, height: 尺寸, borderRadius: 圆角 },
  }
}

function 创建文章卡片(文章, 站点) {
  const 标题 = 整理文本(文章.title) || '未命名文章'
  const 摘要 = 整理文本(文章.excerpt)
  const 分类 = 整理文本(文章.category)
  const 日期 = 格式化发布日期(文章.publishedAt)
  const 字符数 = Array.from(标题).length
  const 标题字号 = 字符数 <= 12 ? 90 : 字符数 <= 20 ? 78 : 68
  const 页脚文字 = [
    { type: 'text', text: 站点.author, style: { fontSize: 28, fontWeight: 600, color: '#3a2832' } },
  ]
  if (日期) {
    页脚文字.push(
      { type: 'text', text: '·', style: { fontSize: 28, color: '#c0a4b0' } },
      { type: 'text', text: 日期, style: { fontSize: 26, color: '#8d7583' } },
    )
  }

  return {
    type: 'container',
    style: {
      width: 图宽,
      height: 图高,
      display: 'flex',
      flexDirection: 'column',
      position: 'relative',
      overflow: 'hidden',
      backgroundColor: '#fff8fb',
      color: '#33232c',
      fontFamily: 字体名,
      padding: '46px 72px 38px',
    },
    children: [
      装饰圆({
        right: -160,
        top: -190,
        width: 560,
        height: 560,
        borderRadius: 280,
        backgroundColor: '#ffe1ed',
      }),
      装饰圆({
        right: 110,
        top: 170,
        width: 110,
        height: 110,
        borderRadius: 55,
        backgroundColor: '#ffd0e1',
      }),
      装饰圆({
        left: -110,
        bottom: -170,
        width: 360,
        height: 360,
        borderRadius: 180,
        backgroundColor: '#ffe9f2',
      }),
      {
        type: 'container',
        style: {
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          position: 'relative',
          zIndex: 1,
        },
        children: [
          {
            type: 'container',
            style: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              width: '100%',
            },
            children: [
              {
                type: 'container',
                style: { display: 'flex', alignItems: 'center', gap: 16 },
                children: [
                  创建站点图标节点(58, 16),
                  {
                    type: 'text',
                    text: 站点.title,
                    style: { fontSize: 31, fontWeight: 700, letterSpacing: 1, color: '#3a2832' },
                  },
                ],
              },
              分类
                ? {
                    type: 'container',
                    style: {
                      display: 'flex',
                      alignItems: 'center',
                      padding: '10px 26px',
                      borderRadius: 999,
                      backgroundColor: '#e3769b',
                      color: '#ffffff',
                      fontSize: 24,
                      fontWeight: 600,
                    },
                    children: [{ type: 'text', text: 分类 }],
                  }
                : { type: 'container', style: { width: 1, height: 1, display: 'flex' } },
            ],
          },
          {
            type: 'container',
            style: {
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              flexGrow: 1,
              paddingTop: 4,
              paddingBottom: 8,
            },
            children: [
              {
                type: 'container',
                style: {
                  width: 68,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: '#e3769b',
                  marginBottom: 20,
                  display: 'flex',
                },
              },
              {
                type: 'container',
                style: {
                  display: 'block',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  lineClamp: 3,
                  fontWeight: 800,
                  fontSize: 标题字号,
                  lineHeight: 1.2,
                  color: '#2b1d26',
                  letterSpacing: -1,
                },
                children: [{ type: 'text', text: 标题 }],
              },
              摘要
                ? {
                    type: 'container',
                    style: {
                      display: 'block',
                      marginTop: 18,
                      fontSize: 28,
                      lineHeight: 1.5,
                      color: '#806a77',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      lineClamp: 2,
                    },
                    children: [{ type: 'text', text: 摘要 }],
                  }
                : { type: 'container', style: { display: 'flex' } },
            ],
          },
          {
            type: 'container',
            style: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              width: '100%',
            },
            children: [
              {
                type: 'container',
                style: { display: 'flex', alignItems: 'center', gap: 16 },
                children: 页脚文字,
              },
              {
                type: 'container',
                style: {
                  display: 'flex',
                  alignItems: 'center',
                  padding: '9px 26px',
                  borderRadius: 999,
                  backgroundColor: '#e3769b',
                  color: '#ffffff',
                  fontSize: 24,
                  fontWeight: 600,
                },
                children: [{ type: 'text', text: '阅读全文' }],
              },
            ],
          },
        ],
      },
    ],
  }
}

function 创建站点卡片(站点) {
  return {
    type: 'container',
    style: {
      width: 图宽,
      height: 图高,
      display: 'flex',
      flexDirection: 'column',
      position: 'relative',
      overflow: 'hidden',
      backgroundColor: '#fff8fb',
      color: '#33232c',
      fontFamily: 字体名,
      padding: '48px 72px 46px',
    },
    children: [
      装饰圆({
        right: -150,
        top: -170,
        width: 580,
        height: 580,
        borderRadius: 290,
        backgroundColor: '#ffe1ed',
      }),
      装饰圆({
        right: 140,
        top: 170,
        width: 110,
        height: 110,
        borderRadius: 55,
        backgroundColor: '#ffd0e1',
      }),
      装饰圆({
        left: -120,
        bottom: -180,
        width: 400,
        height: 400,
        borderRadius: 200,
        backgroundColor: '#ffe9f2',
      }),
      {
        type: 'container',
        style: {
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          position: 'relative',
          zIndex: 1,
        },
        children: [
          {
            type: 'container',
            style: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              width: '100%',
            },
            children: [
              {
                type: 'text',
                text: 'SAKURAKUGU · BLOG',
                style: { fontSize: 22, fontWeight: 700, letterSpacing: 5, color: '#a92f5c' },
              },
              创建站点图标节点(62, 18),
            ],
          },
          {
            type: 'container',
            style: {
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              flexGrow: 1,
            },
            children: [
              {
                type: 'container',
                style: {
                  width: 68,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: '#e3769b',
                  marginBottom: 28,
                  display: 'flex',
                },
              },
              {
                type: 'text',
                text: 站点.title,
                style: {
                  fontSize: 92,
                  fontWeight: 800,
                  lineHeight: 1.2,
                  letterSpacing: 1,
                  color: '#2b1d26',
                },
              },
              {
                type: 'text',
                text: 站点.description,
                style: { marginTop: 26, fontSize: 32, lineHeight: 1.5, color: '#806a77' },
              },
            ],
          },
          {
            type: 'container',
            style: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              width: '100%',
            },
            children: [
              {
                type: 'text',
                text: 站点.host,
                style: { fontSize: 28, fontWeight: 600, color: '#a92f5c', letterSpacing: 1 },
              },
              {
                type: 'container',
                style: {
                  display: 'flex',
                  alignItems: 'center',
                  padding: '9px 26px',
                  borderRadius: 999,
                  backgroundColor: '#e3769b',
                  color: '#ffffff',
                  fontSize: 24,
                  fontWeight: 600,
                },
                children: [{ type: 'text', text: '阅读博客' }],
              },
            ],
          },
        ],
      },
    ],
  }
}

function 原子写入图片(目标, 数据) {
  mkdirSync(dirname(目标), { recursive: true })
  const 临时文件 = `${目标}.${process.pid}.${Date.now()}.tmp`
  try {
    writeFileSync(临时文件, 数据, { mode: 0o644 })
    chmodSync(临时文件, 0o644)
    renameSync(临时文件, 目标)
  } catch (错误) {
    try {
      unlinkSync(临时文件)
    } catch {
      // 临时文件可能未创建成功，无需处理清理失败。
    }
    throw 错误
  }
}

async function 读取输入() {
  const 分块列表 = []
  for await (const 分块 of process.stdin) {
    分块列表.push(分块)
  }
  const 原文 = Buffer.concat(分块列表).toString('utf8').trim()
  if (!原文) throw new Error('未收到 OG 图生成参数')
  return JSON.parse(原文)
}

async function 主流程() {
  const 输入 = await 读取输入()
  const 站点 = 输入?.site
  if (!站点?.title || !站点?.output) throw new Error('缺少站点信息或默认 OG 图输出路径')
  const 文章列表 = Array.isArray(输入.articles) ? 输入.articles : []
  const 渲染器 = await 创建渲染器()
  const 图标 = readFileSync(站点图标路径)
  const 共用选项 = {
    width: 图宽,
    height: 图高,
    format: 'png',
    images: [{ src: 'site-icon', data: 图标 }],
    fontFamilies: [字体名],
    lang: 'zh-CN',
  }

  for (const 文章 of 文章列表) {
    try {
      const 图片 = await 渲染器.render(创建文章卡片(文章, 站点), 共用选项)
      原子写入图片(文章.output, 图片)
    } catch (错误) {
      throw new Error(
        `生成文章 OG 图失败（${文章.slug || 文章.output}）：${错误 instanceof Error ? 错误.message : String(错误)}`,
      )
    }
  }

  const 站点图片 = await 渲染器.render(创建站点卡片(站点), 共用选项)
  原子写入图片(站点.output, 站点图片)
  console.log(JSON.stringify({ generated: 文章列表.length + 1 }))
}

await 主流程().catch((错误) => {
  console.error(`[OG] ${错误 instanceof Error ? 错误.message : String(错误)}`)
  process.exitCode = 1
})
