import assert from 'node:assert/strict'
import { test } from 'node:test'
import { 比较中文自然顺序 } from '../src/utils/中文排序.ts'

test('中文按拼音排序，标题中的数字按数值排序', () => {
  const titles = ['中篇10', '阿篇10', '阿篇2']
  assert.deepEqual([...titles].sort(比较中文自然顺序), ['阿篇2', '阿篇10', '中篇10'])
  assert.deepEqual([...titles].sort((a, b) => 比较中文自然顺序(b, a)), [
    '中篇10', '阿篇10', '阿篇2',
  ])
})

test('大小写、重音、全角字符与前导零采用相同的比较规则', () => {
  for (const [left, right] of [['A2', 'a2'], ['é2', 'e2'], ['Ａ2', 'A2'], ['第02篇', '第2篇']]) {
    assert.equal(比较中文自然顺序(left, right), 0)
  }
  assert.ok(比较中文自然顺序('文件2', '文件10') < 0)
  assert.ok(比较中文自然顺序('', '文章') < 0)
})
