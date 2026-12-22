import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, server: { middlewareMode: true } })
after(() => server.close())
const { 解析文章署名链接 } = await server.ssrLoadModule('/packages/modules/文章/src/credit.ts')

test('纯文本作者名不生成链接', () => {
  assert.deepEqual(解析文章署名链接('Dan Koe'), { text: 'Dan Koe', href: null })
})

test('Markdown 链接只展示链接文字', () => {
  assert.deepEqual(解析文章署名链接('[Dan Koe](https://x.com/thedankoe)'), {
    text: 'Dan Koe',
    href: 'https://x.com/thedankoe',
  })
})

test('@用户名作为关键词进行网页搜索', () => {
  assert.deepEqual(解析文章署名链接('[@thedankoe](@thedankoe)'), {
    text: '@thedankoe',
    href: 'https://www.bing.com/search?q=%40thedankoe',
  })
  assert.deepEqual(解析文章署名链接('@thedankoe'), {
    text: '@thedankoe',
    href: 'https://www.bing.com/search?q=%40thedankoe',
  })
})

test('来源链接支持 Markdown 文本与 http 地址', () => {
  assert.deepEqual(解析文章署名链接('[修复你的人生](http://example.com/post)'), {
    text: '修复你的人生',
    href: 'http://example.com/post',
  })
  assert.deepEqual(解析文章署名链接('https://example.com/post'), {
    text: 'https://example.com/post',
    href: 'https://example.com/post',
  })
})

test('不安全的链接不会生成可点击地址', () => {
  assert.deepEqual(解析文章署名链接('[点我](javascript:alert(1))'), {
    text: '点我',
    href: null,
  })
  assert.equal(解析文章署名链接('普通文字').href, null)
  assert.equal(解析文章署名链接(' /about ').href, '/about')
})
