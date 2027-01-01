<script setup lang="ts">
import {
  ElButton,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElSwitch,
} from 'element-plus'
import type { 站点书签分组 } from '../../types'
import { 站点内容表单 as form } from '../site-content-form'

function 添加分组() {
  form.bookmarks.groups.push({
    id: `group-${Date.now().toString(36)}`,
    name: '新分组',
    icon: '',
    desc: '',
    weight: 0,
    enabled: true,
    items: [],
  })
}

function 删除分组(index: number) {
  form.bookmarks.groups.splice(index, 1)
}

function 添加书签(group: 站点书签分组) {
  group.items.push({ title: '', url: '', desc: '', icon: '', weight: 0, enabled: true })
}

function 删除书签(group: 站点书签分组, index: number) {
  group.items.splice(index, 1)
}
</script>

<template>
  <div class="site-form">
    <section class="site-section">
      <header><h2>页面设置</h2></header>
      <ElForm label-position="top">
        <div class="site-form-grid">
          <ElFormItem label="页面标题">
            <ElInput v-model="form.bookmarks.page.title" maxlength="100" />
          </ElFormItem>
          <ElFormItem label="页面描述">
            <ElInput v-model="form.bookmarks.page.description" maxlength="255" />
          </ElFormItem>
          <ElFormItem label="自动获取 favicon">
            <ElSwitch v-model="form.bookmarks.page.favicon_enabled" />
          </ElFormItem>
          <ElFormItem label="favicon 接口（{domain} 为占位符）">
            <ElInput
              v-model="form.bookmarks.page.favicon_api"
              maxlength="500"
              placeholder="https://a.favicon.im/{domain}"
            />
          </ElFormItem>
        </div>
      </ElForm>
    </section>

    <section
      v-for="(bookmarkGroup, groupIndex) in form.bookmarks.groups"
      :key="groupIndex"
      class="site-section"
    >
      <header>
        <h2>分组 {{ groupIndex + 1 }}：{{ bookmarkGroup.name || '未命名' }}</h2>
        <ElButton size="small" type="danger" plain @click="删除分组(groupIndex)">删除分组</ElButton>
      </header>
      <ElForm label-position="top">
        <div class="site-form-grid">
          <ElFormItem label="分组名称">
            <ElInput v-model="bookmarkGroup.name" maxlength="100" />
          </ElFormItem>
          <ElFormItem label="分组 ID（页面锚点，需唯一）">
            <ElInput v-model="bookmarkGroup.id" maxlength="100" />
          </ElFormItem>
          <ElFormItem label="图标（Iconify 名）">
            <ElInput v-model="bookmarkGroup.icon" maxlength="200" placeholder="material-symbols:code-rounded" />
          </ElFormItem>
          <ElFormItem label="描述">
            <ElInput v-model="bookmarkGroup.desc" maxlength="255" />
          </ElFormItem>
          <ElFormItem label="排序权重（越大越靠前）">
            <ElInputNumber v-model="bookmarkGroup.weight" />
          </ElFormItem>
          <ElFormItem label="启用">
            <ElSwitch v-model="bookmarkGroup.enabled" />
          </ElFormItem>
        </div>
        <div class="site-subform">
          <strong>书签（{{ bookmarkGroup.items.length }}）</strong>
          <div class="site-subrow site-bookmark-row site-bookmark-head" aria-hidden="true">
            <span>名称</span>
            <span>链接</span>
            <span>描述</span>
            <span>图标</span>
            <span>权重</span>
            <span>启用</span>
            <span></span>
          </div>
          <div
            v-for="(bookmark, bookmarkIndex) in bookmarkGroup.items"
            :key="bookmarkIndex"
            class="site-subrow site-bookmark-row"
          >
            <ElInput v-model="bookmark.title" placeholder="名称" />
            <ElInput v-model="bookmark.url" placeholder="链接地址" />
            <ElInput v-model="bookmark.desc" placeholder="描述" />
            <ElInput v-model="bookmark.icon" placeholder="图标" />
            <ElInputNumber v-model="bookmark.weight" :controls="false" />
            <ElSwitch v-model="bookmark.enabled" />
            <ElButton size="small" type="danger" plain @click="删除书签(bookmarkGroup, bookmarkIndex)"
              >删除</ElButton
            >
          </div>
          <ElButton size="small" @click="添加书签(bookmarkGroup)">添加书签</ElButton>
        </div>
      </ElForm>
    </section>

    <div>
      <ElButton type="primary" plain @click="添加分组">添加分组</ElButton>
    </div>
  </div>
</template>
