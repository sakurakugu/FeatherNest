<script setup lang="ts">
import { ElButton, ElForm, ElFormItem, ElInput } from 'element-plus'
import { 站点内容表单 as form } from '../site-content-form'

function 添加备案() {
  form.footer.beian_list.push({ domain: '', icp: '', police_number: '', police_code: '' })
}

function 删除备案(index: number) {
  form.footer.beian_list.splice(index, 1)
}
</script>

<template>
  <div class="site-form">
    <section class="site-section">
      <header><h2>站点信息</h2></header>
      <ElForm label-position="top">
        <ElFormItem label="站点标题">
          <ElInput
            v-model="form.title"
            maxlength="100"
            placeholder="显示在浏览器标题、顶栏、SSG 与 RSS 中"
          />
        </ElFormItem>
        <ElFormItem label="站点描述">
          <ElInput
            v-model="form.description"
            type="textarea"
            :rows="2"
            maxlength="500"
            placeholder="用于 SEO 描述、SSG 默认描述与 RSS 描述"
          />
        </ElFormItem>
      </ElForm>
    </section>

    <section class="site-section">
      <header>
        <h2>页脚与运行时间</h2>
        <ElButton size="small" @click="添加备案">添加备案</ElButton>
      </header>
      <ElForm label-position="top">
        <div class="site-form-grid">
          <ElFormItem label="版权署名">
            <ElInput v-model="form.footer.copyright_holder" maxlength="100" />
          </ElFormItem>
          <ElFormItem label="萌 ICP 备案号">
            <ElInput v-model="form.footer.icp" maxlength="255" />
          </ElFormItem>
        </div>
        <ElFormItem label="站点首次运行时间（ISO 8601）">
          <ElInput v-model="form.footer.started_at" placeholder="例如 2026-03-26T15:54:00+08:00" />
          <small class="site-hint"
            >用于版权起始年份与「运行天数」统计；留空则仅显示当前年份、隐藏运行天数。</small
          >
        </ElFormItem>
        <ElFormItem label="备案列表（按访问域名匹配，留空不显示）">
          <div
            v-for="(item, index) in form.footer.beian_list"
            :key="index"
            class="site-subrow site-beian-row"
          >
            <ElInput v-model="item.domain" placeholder="域名（如 example.com）" />
            <ElInput v-model="item.icp" placeholder="ICP 备案号" />
            <ElInput v-model="item.police_number" placeholder="公安备案号（可选）" />
            <ElInput v-model="item.police_code" placeholder="公安查询码（可选）" />
            <ElButton size="small" type="danger" plain @click="删除备案(index)">删除</ElButton>
          </div>
          <small class="site-hint"
            >访问域名匹配到哪一项就显示哪一项；多于一项时页脚显示切换按钮。</small
          >
        </ElFormItem>
      </ElForm>
    </section>

    <section class="site-section">
      <header><h2>文章许可</h2></header>
      <ElForm label-position="top">
        <div class="site-form-grid">
          <ElFormItem label="许可名称">
            <ElInput
              v-model="form.license.name"
              maxlength="100"
              placeholder="例如 CC BY-NC-SA 4.0"
            />
          </ElFormItem>
          <ElFormItem label="许可链接">
            <ElInput v-model="form.license.url" maxlength="2000" placeholder="https://..." />
          </ElFormItem>
        </div>
        <small class="site-hint">名称留空时不显示文章许可信息。</small>
      </ElForm>
    </section>
  </div>
</template>
