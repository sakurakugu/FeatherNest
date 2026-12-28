import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildGitRemoteURL,
  buildWebDAVBase,
  buildWebDAVCredentialURL,
  formatDateTime,
  validateBasicUsername,
  validateBucketName,
  validateRepoName,
} from './helpers.ts'

test('WebDAV 与 Git 地址按云端规则走主域', () => {
  assert.equal(
    buildWebDAVBase('https://api.sakurakugu.com/api/v1'),
    'https://www.sakurakugu.com/dav/',
  )
  assert.equal(buildWebDAVBase('http://10.0.2.2:8000/api/v1'), 'http://10.0.2.2:8000/dav/')
  assert.equal(
    buildGitRemoteURL('https://api.sakurakugu.top/api/v1', '/git/MyNotes.git'),
    'https://www.sakurakugu.com/git/MyNotes.git',
  )
  assert.equal(
    buildGitRemoteURL('https://example.test/api/v1', '/git/demo.git'),
    'https://example.test/git/demo.git',
  )
})

test('暴露入口文件夹时凭证地址追加编码后的文件夹名', () => {
  const base = 'https://example.test/dav/'
  assert.equal(
    buildWebDAVCredentialURL(base, { root_folder_exposed: false, root_folder_name: '笔记' }),
    base,
  )
  assert.equal(
    buildWebDAVCredentialURL(base, { root_folder_exposed: true, root_folder_name: '我的 笔记' }),
    base + encodeURIComponent('我的 笔记') + '/',
  )
  assert.equal(
    buildWebDAVCredentialURL(base, { root_folder_exposed: true, root_folder_name: null }),
    base,
  )
})

test('存储桶、仓库与 Basic 用户名按后端规则校验', () => {
  assert.equal(validateBucketName('personal-files'), '')
  assert.equal(validateBucketName('my.bucket-1'), '')
  for (const name of ['ab', 'Bad', '-abc', 'abc-', 'a..b', '1.2.3.4'])
    assert.notEqual(validateBucketName(name), '')
  assert.equal(validateRepoName('MyNotes_1'), '')
  for (const name of ['', '-abc', 'my notes', 'a'.repeat(64)])
    assert.notEqual(validateRepoName(name), '')
  assert.equal(validateBasicUsername('手机同步', 'WebDAV 用户名'), '')
  assert.equal(validateBasicUsername(''), '请输入用户名')
  assert.equal(validateBasicUsername('', 'Git 用户名'), '请输入 Git 用户名')
  assert.notEqual(validateBasicUsername('a:b'), '')
  assert.notEqual(validateBasicUsername('a\u0001b'), '')
  assert.notEqual(validateBasicUsername('a'.repeat(101)), '')
})

test('时间显示使用本地格式并处理空值', () => {
  assert.equal(formatDateTime(null), '未记录')
  assert.equal(formatDateTime(null, '未使用'), '未使用')
  assert.equal(formatDateTime('not-a-date'), 'not-a-date')
  assert.equal(
    formatDateTime(new Date(2026, 0, 2, 3, 4, 5).toISOString()),
    '2026-01-02 03:04:05',
  )
})
