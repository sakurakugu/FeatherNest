<script setup lang="ts">
import {
  ElButton,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElOption,
  ElSelect,
} from 'element-plus'
import type { 站点项目项 } from '../../types'
import { 站点内容表单 as form } from '../site-content-form'

/** 项目状态的标准键（与前台筛选保持一致）。 */
const 项目状态选项 = [
  { value: 'planning', label: '计划中' },
  { value: 'developing', label: '开发中' },
  { value: 'published', label: '已发布' },
  { value: 'archived', label: '已归档' },
]

function 添加项目() {
  form.projects.items.push({
    id: `project-${Date.now().toString(36)}`,
    title: '新项目',
    description: '',
    image: '',
    status: 'planning',
    tags: [],
    published: '',
    weight: 0,
    link: [],
  })
}

function 删除项目(index: number) {
  form.projects.items.splice(index, 1)
}

function 添加外链(project: 站点项目项) {
  project.link.push({ label: '', icon: '', url: '' })
}

function 删除外链(project: 站点项目项, index: number) {
  project.link.splice(index, 1)
}

function 读取标签(project: 站点项目项) {
  return project.tags.join('、')
}

function 写入标签(project: 站点项目项, value: string) {
  project.tags = value
    .split(/[，,、\n]/)
    .map((tag) => tag.trim())
    .filter(Boolean)
}
</script>

<template>
  <div class="site-form">
    <section
      v-for="(project, index) in form.projects.items"
      :key="index"
      class="site-section"
    >
      <header>
        <h2>项目 {{ index + 1 }}：{{ project.title || '未命名' }}</h2>
        <ElButton size="small" type="danger" plain @click="删除项目(index)">删除项目</ElButton>
      </header>
      <ElForm label-position="top">
        <div class="site-form-grid">
          <ElFormItem label="项目名称">
            <ElInput v-model="project.title" maxlength="200" />
          </ElFormItem>
          <ElFormItem label="项目 ID（卡片锚点，需唯一）">
            <ElInput v-model="project.id" maxlength="100" />
          </ElFormItem>
        </div>
        <ElFormItem label="简介">
          <ElInput v-model="project.description" type="textarea" :rows="2" maxlength="1000" />
        </ElFormItem>
        <div class="site-form-grid">
          <ElFormItem label="封面图片地址">
            <ElInput
              v-model="project.image"
              maxlength="2000"
              placeholder="留空则不显示封面"
            />
          </ElFormItem>
          <ElFormItem label="状态">
            <ElSelect
              v-model="project.status"
              filterable
              allow-create
              default-first-option
              clearable
            >
              <ElOption
                v-for="option in 项目状态选项"
                :key="option.value"
                :label="option.label"
                :value="option.value"
              />
            </ElSelect>
          </ElFormItem>
          <ElFormItem label="标签（逗号或顿号分隔）">
            <ElInput
              :model-value="读取标签(project)"
              @update:model-value="(value) => 写入标签(project, String(value))"
            />
          </ElFormItem>
          <ElFormItem label="发布日期（YYYY-MM-DD）">
            <ElInput v-model="project.published" maxlength="20" placeholder="2026-01-01" />
          </ElFormItem>
          <ElFormItem label="排序权重（越大越靠前）">
            <ElInputNumber v-model="project.weight" />
          </ElFormItem>
        </div>
        <ElFormItem label="外链按钮">
          <div
            v-for="(link, linkIndex) in project.link"
            :key="linkIndex"
            class="site-subrow site-project-link-row"
          >
            <ElInput v-model="link.label" placeholder="名称" />
            <ElInput v-model="link.icon" placeholder="Iconify 图标" />
            <ElInput v-model="link.url" placeholder="链接地址" />
            <ElButton size="small" type="danger" plain @click="删除外链(project, linkIndex)"
              >删除</ElButton
            >
          </div>
          <ElButton size="small" @click="添加外链(project)">添加外链</ElButton>
        </ElFormItem>
      </ElForm>
    </section>

    <div>
      <ElButton type="primary" plain @click="添加项目">添加项目</ElButton>
    </div>
  </div>
</template>
