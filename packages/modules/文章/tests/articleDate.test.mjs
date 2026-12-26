import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, server: { middlewareMode: true } })
try {
  const { 获取文章显示日期 } = await server.ssrLoadModule(
    '/packages/modules/文章/src/articleDate.ts',
  )

  test('文章显示日期优先使用文章创建时间', () => {
    assert.equal(
      获取文章显示日期({
        article_created_at: '2026-04-06T14:34:37Z',
        published_at: '2026-11-09T00:00:00Z',
        created_at: '2026-12-27T00:43:29Z',
      }),
      '2026-04-06T14:34:37Z',
    )
  })

  test('缺少文章创建时间时回退到发布时间和文件创建时间', () => {
    assert.equal(
      获取文章显示日期({ published_at: '2026-11-09T00:00:00Z', created_at: '2026-12-27T00:43:29Z' }),
      '2026-11-09T00:00:00Z',
    )
    assert.equal(获取文章显示日期({ created_at: '2026-12-27T00:43:29Z' }), '2026-12-27T00:43:29Z')
    assert.equal(获取文章显示日期({}), null)
  })
} finally {
  await server.close()
}
