<script setup lang="ts">
import { SwitchButton } from '@element-plus/icons-vue'
import { UniversalAvatar, 默认头像地址 } from '@feathernest/ui'
import { ElButton, ElForm, ElFormItem, ElInput, ElMessage } from 'element-plus'
import { useRouter, type RouteLocationRaw } from 'vue-router'
import { onMounted, ref } from 'vue'
import { 使用个人资料编辑器 } from '../使用个人资料编辑器'

const props = withDefaults(
  defineProps<{
    /** 退出登录或修改密码后的跳转位置 */
    sessionEndRedirect?: RouteLocationRaw
  }>(),
  {
    sessionEndRedirect: () => ({ path: '/' }),
  },
)

const router = useRouter()
const loggingOut = ref(false)
const {
  auth,
  changePassword,
  passwordForm,
  profileForm,
  saveProfile,
  savingPassword,
  savingProfile,
  syncFormFromUser,
} = 使用个人资料编辑器({
  notifier: {
    error: (message) => ElMessage.error(message),
    success: (message) => ElMessage.success(message),
  },
})

/** 用户信息恢复后由父页面调用，把表单同步为最新资料。 */
defineExpose({ syncFormFromUser })

// 面板在加载骨架结束后才挂载，父页面的首次同步此时拿不到实例，需要自己初始化一次。
onMounted(syncFormFromUser)

async function handleChangePassword() {
  // 修改密码会撤销全部会话，成功后需要重新登录
  if (await changePassword()) {
    await router.replace(props.sessionEndRedirect)
  }
}

async function handleLogout() {
  loggingOut.value = true
  let errorMessage = ''
  try {
    try {
      await auth.登出()
    } catch (error: any) {
      errorMessage = error?.response?.data?.detail || '退出登录失败'
    }
    await router.replace(props.sessionEndRedirect)
    if (errorMessage) {
      ElMessage.error(errorMessage)
    }
  } finally {
    loggingOut.value = false
  }
}
</script>

<template>
  <div class="account-profile-grid">
    <section class="manager-panel profile-panel">
      <header>
        <span>基础信息</span>
        <span class="manager-muted">博客与全站通用资料</span>
      </header>

      <div class="identity-block">
        <UniversalAvatar
          :src="默认头像地址"
          :text="(profileForm.username || 'U').charAt(0)"
          :size="56"
          alt="头像预览"
          class="identity-avatar"
          background="var(--theme-accent-gradient)"
        />
        <div class="identity-copy">
          <span class="identity-label">用户名</span>
          <ElInput v-model="profileForm.username" class="identity-input" />
          <span class="identity-hint">用于登录和全站展示</span>
        </div>
      </div>

      <ElForm class="manager-form" label-position="top" @submit.prevent="saveProfile">
        <div class="form-grid">
          <ElFormItem label="关于我" class="span-2">
            <ElInput
              v-model="profileForm.about"
              type="textarea"
              :rows="9"
              maxlength="50000"
              show-word-limit
              placeholder="支持 Markdown，会展示在博客的「关于我」页面"
            />
            <span class="field-tip">支持 Markdown，保存后会同步到博客的「关于我」页面。</span>
          </ElFormItem>
        </div>
        <div class="form-actions">
          <ElButton type="primary" native-type="submit" :loading="savingProfile">
            保存资料
          </ElButton>
        </div>
      </ElForm>
    </section>

    <section class="manager-panel security-panel">
      <header>
        <span>修改密码</span>
        <span class="manager-muted">修改后需重新登录，WebDAV、MCP、S3、Git 等访问凭证会保留</span>
      </header>

      <ElForm class="manager-form" label-position="top" @submit.prevent="handleChangePassword">
        <ElFormItem label="当前密码">
          <ElInput v-model="passwordForm.current_password" type="password" show-password />
        </ElFormItem>
        <ElFormItem label="新密码">
          <ElInput v-model="passwordForm.new_password" type="password" show-password />
        </ElFormItem>
        <ElFormItem label="确认新密码">
          <ElInput v-model="passwordForm.confirm_password" type="password" show-password />
        </ElFormItem>
        <div class="form-actions">
          <ElButton type="primary" native-type="submit" :loading="savingPassword">
            更新密码
          </ElButton>
        </div>
      </ElForm>

      <div class="account-actions">
        <div class="account-actions__copy">
          <strong>退出当前账号</strong>
          <span>仅退出当前设备的登录会话</span>
        </div>
        <ElButton plain :icon="SwitchButton" :loading="loggingOut" @click="handleLogout">
          {{ loggingOut ? '退出中' : '退出登录' }}
        </ElButton>
      </div>
    </section>
  </div>
</template>

<style scoped>
.account-profile-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(300px, 1fr);
  align-items: start;
  gap: 14px;
}

.manager-panel {
  min-width: 0;
  padding: 14px 16px 15px;
  border: 1px solid var(--manager-line);
  border-radius: 7px;
}

.manager-panel > header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--manager-line);
}

.manager-panel > header > span:first-child {
  flex: none;
  color: var(--manager-ink);
  font-size: 12.5px;
  font-weight: 500;
}

.manager-panel > header > span:last-child {
  margin-left: auto;
  color: var(--manager-placeholder);
  font-size: 10.5px;
}

.identity-block {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 0 4px;
}

.identity-avatar {
  flex: none;
}

.identity-copy {
  display: grid;
  gap: 3px;
  flex: 1;
  min-width: 0;
}

.identity-label {
  color: var(--manager-muted);
  font-size: 11.5px;
}

.identity-input {
  width: 100%;
}

.identity-input :deep(.el-input__inner) {
  font-size: 16px;
  font-weight: 500;
}

.identity-hint {
  color: var(--manager-placeholder);
  font-size: 10.5px;
}

.manager-form {
  padding-top: 8px;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 14px;
}

.span-2 {
  grid-column: 1 / -1;
}

.manager-form :deep(.el-form-item) {
  margin-bottom: 13px;
}

.manager-form :deep(.el-form-item__label) {
  padding-bottom: 4px;
  color: var(--manager-muted);
  font-size: 11.5px;
  line-height: 1.5;
}

.manager-form :deep(.el-input__wrapper),
.manager-form :deep(.el-textarea__inner) {
  border-radius: 5px;
  font-size: 12px;
}

.form-actions {
  display: flex;
  justify-content: flex-end;
  padding-top: 2px;
}

.form-actions :deep(.el-button) {
  border-radius: 5px;
  font-size: 12px;
}

.security-panel .form-actions {
  margin-bottom: 16px;
}

.field-tip {
  margin-top: 4px;
  color: var(--manager-placeholder);
  font-size: 10.5px;
  line-height: 1.5;
}

.account-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 0;
  padding-top: 16px;
  border-top: 1px solid var(--manager-line);
}

.account-actions__copy {
  display: grid;
  gap: 2px;
  flex: 1;
  min-width: 0;
}

.account-actions__copy strong {
  color: var(--manager-ink);
  font-size: 11.5px;
  font-weight: 500;
}

.account-actions__copy span {
  color: var(--manager-placeholder);
  font-size: 10.5px;
}

.account-actions :deep(.el-button) {
  flex: none;
  border-radius: 5px;
  font-size: 12px;
}

@media (max-width: 960px) {
  .account-profile-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 560px) {
  .manager-panel {
    padding: 12px;
  }

  .form-grid {
    grid-template-columns: 1fr;
  }

  .span-2 {
    grid-column: auto;
  }

  .account-actions {
    align-items: stretch;
    flex-direction: column;
  }

  .account-actions :deep(.el-button) {
    width: 100%;
  }
}
</style>
