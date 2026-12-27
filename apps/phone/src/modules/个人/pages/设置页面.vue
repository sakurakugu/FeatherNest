<script setup lang="ts">
import ProfileEntryCard from '@/modules/个人/components/个人入口卡片.vue'
import { 支持手机推送, 手机推送开启, 推送提示, 切换手机推送, 打开通知设置 } from '@/app/phone-push'
import { ElSwitch } from 'element-plus'
import { 使用API环境存储 } from '@/shared/stores/api-environment'
import { Bell, Brush, Connection, Grid, User } from '@element-plus/icons-vue'
import { 使用认证存储 } from '@feathernest/domain/auth'
import { PageSectionShell } from '@feathernest/ui'
import { computed } from 'vue'

const auth = 使用认证存储()
const apiEnvironmentStore = 使用API环境存储()
const isAuthenticated = computed(() => auth.isAuthenticated)
const canSwitchEnvironment = computed(() => apiEnvironmentStore.canSwitchEnvironment)
const activeEnvironmentName = computed(() => apiEnvironmentStore.activeEnvironment?.name || '未选择')
</script>

<template>
  <section class="page">
    <PageSectionShell
      title="设置"
      to="/me"
      :show-back="true"
    />

    <div class="settings-groups">
      <div v-if="isAuthenticated" class="panel-card panel-list">
        <ProfileEntryCard
          title="账号与安全"
          to="/me/account"
          :icon="User"
        />
        <div v-if="支持手机推送" class="push-setting">
          <Bell />
          <button type="button" @click="打开通知设置">
            <strong>后台推送</strong>
            <span>{{ 推送提示 || '系统通知设置' }}</span>
          </button>
          <ElSwitch
            aria-label="后台推送"
            :model-value="手机推送开启"
            @update:model-value="切换手机推送($event === true)"
          />
        </div>
      </div>

      <div class="panel-card panel-list">
        <ProfileEntryCard
          title="主题设置"
          to="/me/theme"
          :icon="Brush"
        />

        <ProfileEntryCard
          title="底部导航"
          to="/me/tab-bar"
          :icon="Grid"
        />
      </div>

      <div v-if="canSwitchEnvironment" class="panel-card panel-list">
        <ProfileEntryCard
          title="接口环境"
          to="/me/api-environment"
          :icon="Connection"
          :value="activeEnvironmentName"
        />
      </div>
    </div>
  </section>
</template>

<style scoped>
.push-setting {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 16px;
}

.push-setting svg {
  width: 18px;
  fill: var(--theme-accent-strong);
}

.push-setting button {
  flex: 1;
  text-align: left;
  color: inherit;
  font: inherit;
  border: none;
  background: none;
  padding: 0;
}

.push-setting span {
  display: block;
  margin-top: 4px;
  font-size: 0.85rem;
  color: var(--text-tertiary);
}

.settings-groups {
  display: grid;
  gap: 14px;
}
</style>
