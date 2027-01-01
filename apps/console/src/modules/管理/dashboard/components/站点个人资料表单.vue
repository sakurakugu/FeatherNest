<script setup lang="ts">
import { ElButton, ElForm, ElFormItem, ElInput } from 'element-plus'
import { computed } from 'vue'
import { 站点内容表单 as form } from '../site-content-form'

const 文案文本 = computed({
  get: () => form.banner.typewriter_texts.join('\n'),
  set: (value: string) => {
    form.banner.typewriter_texts = value
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
  },
})

function 添加链接() {
  form.profile.links.push({ name: '', icon: '', url: '' })
}

function 删除链接(index: number) {
  form.profile.links.splice(index, 1)
}
</script>

<template>
  <div class="site-form">
    <section class="site-section">
      <header><h2>个人资料</h2></header>
      <ElForm label-position="top">
        <div class="site-form-grid">
          <ElFormItem label="头像地址">
            <ElInput v-model="form.profile.avatar" maxlength="2000" placeholder="/files/... 或完整 URL" />
          </ElFormItem>
          <ElFormItem label="个人简介">
            <ElInput v-model="form.profile.bio" maxlength="255" />
          </ElFormItem>
        </div>
        <ElFormItem label="邮箱">
          <ElInput v-model="form.profile.email" maxlength="255" placeholder="显示为邮件链接并支持一键复制" />
        </ElFormItem>
        <ElFormItem label="社交链接（个人资料卡与首页横幅共用）">
          <div v-for="(link, index) in form.profile.links" :key="index" class="site-subrow">
            <ElInput v-model="link.name" placeholder="名称（如 GitHub）" />
            <ElInput v-model="link.icon" placeholder="Iconify 图标（如 fa7-brands:github）" />
            <ElInput v-model="link.url" placeholder="链接地址" />
            <ElButton size="small" type="danger" plain @click="删除链接(index)">删除</ElButton>
          </div>
          <ElButton size="small" @click="添加链接">添加链接</ElButton>
        </ElFormItem>
      </ElForm>
    </section>

    <section class="site-section">
      <header><h2>首页横幅</h2></header>
      <ElForm label-position="top">
        <ElFormItem label="横幅主标题">
          <ElInput v-model="form.banner.title" maxlength="255" />
        </ElFormItem>
        <ElFormItem label="打字机欢迎语（每行一句）">
          <ElInput
            v-model="文案文本"
            type="textarea"
            :rows="4"
            placeholder="每行一句，留空则不显示打字机文案"
          />
        </ElFormItem>
        <small class="site-hint"
          >首页横幅快捷入口由社交链接、邮箱以及站内「赞助」「RSS」入口自动组合。</small
        >
      </ElForm>
    </section>
  </div>
</template>
