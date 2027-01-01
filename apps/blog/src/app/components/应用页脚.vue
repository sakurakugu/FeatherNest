<script setup lang="ts">
import { Switch } from '@element-plus/icons-vue';
import { 获取站点当前日期时间, 获取站点日期时间部件, 格式化版权年份 } from '@feathernest/domain/site-config';
import { 使用站点内容存储 } from '@feathernest/module-blog';
import { ElIcon, ElTooltip } from 'element-plus';
import { computed, ref } from 'vue';

withDefaults(defineProps<{
  showFeatherNest?: boolean
}>(), {
  showFeatherNest: true,
})

const siteContent = 使用站点内容存储()
const 页脚 = computed(() => siteContent.content.footer)
const 当前年份 = 获取站点当前日期时间().year
const 起始年份 = computed(() => 获取站点日期时间部件(页脚.value.started_at)?.year ?? 当前年份)
const 版权年份 = computed(() => 格式化版权年份(起始年份.value, 当前年份))
const 版权署名 = computed(() => 页脚.value.copyright_holder.trim())
const 版权文本 = computed(
  () => `© ${版权年份.value}${版权署名.value ? ` ${版权署名.value}` : ''}. All Rights Reserved.`,
)
const 萌ICP备案号 = computed(() => 页脚.value.icp.trim())
const 萌ICP编号 = computed(() => 萌ICP备案号.value.match(/\d+/)?.[0] ?? '')
const 萌ICP链接 = computed(() => (萌ICP编号.value ? `https://icp.gov.moe/${萌ICP编号.value}.html` : ''))
const 备案列表 = computed(() => 页脚.value.beian_list)
const 访问域名 = window.location.hostname.toLowerCase()
const 初始索引 = 备案列表.value.findIndex(
  (item) => item.domain.trim() && 访问域名.endsWith(item.domain.trim().toLowerCase()),
)
const 当前索引 = ref(初始索引 >= 0 ? 初始索引 : 0)
const 备案信息 = computed(() => 备案列表.value[当前索引.value] ?? 备案列表.value[0] ?? null)

function 切换备案域名() {
  if (备案列表.value.length < 2) return
  当前索引.value = (当前索引.value + 1) % 备案列表.value.length
}
</script>

<template>
  <footer class="app-footer">
    <div class="footer-divider" />
    <div class="footer-card">
      <div class="footer-content">
        <div class="footer-custom" />
        <div class="footer-line">{{ 版权文本 }}</div>
        <div v-if="备案信息 && (备案信息.icp || 备案信息.police_number)" class="footer-line">
          <a v-if="备案信息.icp" class="footer-link" href="https://beian.miit.gov.cn" target="_blank" rel="noopener noreferrer">{{ 备案信息.icp }}</a>
          <template v-if="备案信息.police_number">
            <span v-if="备案信息.icp">/</span>
            <a
              v-if="备案信息.police_code"
              class="footer-link"
              :href="`https://beian.mps.gov.cn/#/query/webSearch?code=${备案信息.police_code}`"
              target="_blank"
              rel="noopener noreferrer"
            >
              {{ 备案信息.police_number }}
            </a>
            <span v-else class="footer-link">{{ 备案信息.police_number }}</span>
          </template>
          <ElTooltip
            v-if="备案列表.length > 1"
            :content="`当前显示 ${备案信息.domain} 的备案号，点击切换`"
            placement="top"
          >
            <button
              type="button"
              class="footer-beian-switch"
              :aria-label="`切换备案域名，当前为 ${备案信息.domain}`"
              @click="切换备案域名"
            >
              <ElIcon><Switch /></ElIcon>
            </button>
          </ElTooltip>
        </div>
        <div v-if="萌ICP备案号" class="footer-line">
          <a
            v-if="萌ICP链接"
            class="footer-link"
            :href="萌ICP链接"
            target="_blank"
            rel="noopener noreferrer"
          >{{ 萌ICP备案号 }}</a>
          <span v-else>{{ 萌ICP备案号 }}</span>
        </div>
        <div class="footer-line powered-by">
          Powered by
          <a class="footer-link" href="https://cn.vuejs.org/" target="_blank" rel="noopener noreferrer">Vue3</a>
          <template v-if="showFeatherNest">
            &
            <a class="footer-link" href="https://github.com/sakurakugu/FeatherNest" target="_blank" rel="noopener noreferrer">FeatherNest</a>
          </template>
        </div>
      </div>
    </div>
  </footer>
</template>

<style scoped>
.app-footer {
  padding: 0 0 calc(24px + var(--app-safe-area-bottom));
  text-align: center;
}

.footer-divider {
  border-top: 1px dashed color-mix(in srgb, var(--el-color-primary) 38%, rgba(0, 0, 0, 0.32));
  margin: 1.5rem 10% 0.5rem;
  transition: border-color 0.3s;
}

:global(.dark) .footer-divider {
  border-top-color: color-mix(in srgb, var(--el-color-primary-light-5) 52%, rgba(255, 255, 255, 0.2));
}

.footer-card {
  border: none;
  border-radius: 0;
  margin-bottom: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 0.5rem 1rem 1rem;
}

.footer-content {
  font-size: 0.875rem;
  line-height: 1.625;
  color: var(--text-primary);
  text-align: center;
}

.footer-line {
  margin: 0.125rem 0;
}

.footer-beian-switch {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.25rem;
  height: 1.25rem;
  margin-left: 0.375rem;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: var(--el-color-primary);
  cursor: pointer;
  vertical-align: -0.1rem;
  transition: color 0.15s, background-color 0.15s;
}

.footer-beian-switch:hover {
  color: var(--el-color-primary-dark-2);
  background: color-mix(in srgb, var(--el-color-primary) 14%, transparent);
}

.footer-beian-switch:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 2px;
}

:global(.dark) .footer-beian-switch {
  color: var(--el-color-primary-light-5);
}

:global(.dark) .footer-beian-switch:hover {
  color: var(--el-color-primary-light-3);
}

.footer-link {
  color: var(--el-color-primary);
  font-weight: 500;
  text-decoration: none;
  transition: color 0.15s;
}

.footer-link:hover {
  color: var(--el-color-primary-dark-2);
  text-decoration: underline;
}

:global(.dark) .footer-link {
  color: var(--el-color-primary-light-5);
}

:global(.dark) .footer-link:hover {
  color: var(--el-color-primary-light-3);
}

.powered-by {
  color: inherit;
}

@media (max-width: 992px) {
  .footer-divider {
    margin: 1.5rem 10% 0.5rem;
  }
}

@media (max-width: 576px) {
  .footer-divider {
    margin: 1rem 10% 0.5rem;
  }

  .footer-card {
    padding: 0.5rem 1rem 1rem;
  }
}
</style>
