import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { ElLoading } from 'element-plus'
import { 配置全局消息 } from '@feathernest/app-core'
import { 使用站点内容存储 } from '@feathernest/module-blog'
import { 使用博客外观存储 } from '@feathernest/module-blog/store'
import { 初始化应用外壳 } from '../../console/src/app/bootstrap'
import App from './App.vue'
import router from './app/router'
import './shared/styles/element-plus'
import '@feathernest/theme/base.css'
import '@feathernest/theme/element-plus.css'
import 'virtual:uno.css'
import './shared/styles/app.css'
const app = createApp(App)
const pinia = createPinia()
配置全局消息()
app.use(ElLoading).use(pinia)
使用博客外观存储(pinia).init()
app.use(router)
// 旧静态快照可能保留挂到 body 的 Teleport 节点（浮动分页、Popper 容器等），
// 挂载前清理，避免它们与客户端实时渲染的同名浮层同时出现。
function 清理静态快照残留节点() {
  const 应用根节点 = document.getElementById('app')
  // 只有静态快照里 #app 才已有预渲染内容，普通空白入口无需处理。
  if (!应用根节点 || 应用根节点.childElementCount === 0) return
  for (const 节点 of [...document.body.children]) {
    if (节点 === 应用根节点 || 节点.tagName === 'SCRIPT') continue
    节点.remove()
  }
}

void 初始化应用外壳(pinia)
  .then(() => 使用站点内容存储(pinia).ensureSiteContentLoaded())
  .then(() => router.isReady())
  .then(() => {
    清理静态快照残留节点()
    app.mount('#app')
  })
