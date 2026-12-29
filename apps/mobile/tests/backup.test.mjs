import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  backupStatusLabel,
  formatBackupSize,
  r2DraftFromSummary,
  r2PayloadFromDraft,
  validateR2Draft,
} from '../src/system-admin/backup.ts'

test('R2 表单按后端规则校验并整理提交内容', () => {
  const draft = r2DraftFromSummary(null)
  assert.equal(draft.jurisdiction, 'default')
  assert.ok(validateR2Draft(draft, false).length >= 3)

  const valid = {
    account_id: 'a'.repeat(32),
    jurisdiction: 'eu',
    bucket: 'private-backups',
    prefix: '/feathernest/backup/',
    access_key_id: 'testID',
    secret_access_key: 'secret',
  }
  assert.deepEqual(validateR2Draft(valid, false), [])
  assert.deepEqual(r2PayloadFromDraft(valid), {
    ...valid,
    prefix: 'feathernest/backup',
  })
  assert.equal(r2PayloadFromDraft(valid).jurisdiction, 'eu')
  assert.ok(
    validateR2Draft({ ...valid, secret_access_key: '' }, true).length === 0,
  )
  assert.deepEqual(validateR2Draft({ ...valid, secret_access_key: '' }, false), [
    '请填写 R2 秘密密钥',
  ])
})

test('备份大小与状态文案', () => {
  assert.equal(formatBackupSize(0), '0 B')
  assert.equal(formatBackupSize(1024 * 1024 * 16.3), '16.3 MB')
  assert.equal(backupStatusLabel('running'), '备份中')
  assert.equal(backupStatusLabel('success'), '备份完成')
  assert.equal(backupStatusLabel('failed'), '备份失败')
})
