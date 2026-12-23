<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { 解析文章封面地址列表, 是否为随机封面地址 } from '../cover'

const props = defineProps<{
  url: string | null
  alt?: string
  preview?: boolean
  /** 用于给随机封面生成稳定种子，使同一篇文章拿到同一张图。 */
  seed?: string
}>()

const 可尝试地址 = computed(() => 解析文章封面地址列表(props.url, props.seed))
const 是随机封面 = computed(() => 是否为随机封面地址(props.url))
const 当前索引 = ref(0)
const 加载失败 = ref(false)
const 当前地址 = computed(() => 可尝试地址.value[当前索引.value] ?? '')

watch(可尝试地址, () => {
  当前索引.value = 0
  加载失败.value = false
})

/** 随机图接口失败时继续尝试下一个接口，全部失败后隐藏图片。 */
function 处理加载失败() {
  if (!是随机封面.value) return
  if (当前索引.value + 1 < 可尝试地址.value.length) {
    当前索引.value += 1
    return
  }
  加载失败.value = true
}
</script>

<template>
  <img
    v-if="当前地址 && !(是随机封面 && 加载失败)"
    :src="当前地址"
    :alt="props.alt || ''"
    :data-fancybox="props.preview ? 'article-cover' : undefined"
    loading="lazy"
    decoding="async"
    @error="处理加载失败"
  >
</template>
