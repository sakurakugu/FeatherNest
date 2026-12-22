import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { 获取赞赏公开数据 } from './api'
import { 默认赞赏数据, type 赞赏公开数据 } from './types'

/** 赞赏页与文章赞赏按钮共用的公开数据，避免每个组件重复请求。 */
export const 使用赞赏存储 = defineStore('sponsor', () => {
  const data = ref<赞赏公开数据>({ ...默认赞赏数据 })
  const loaded = ref(false)
  const loading = ref(false)
  let fetchTask: Promise<void> | null = null

  const enabledMethods = computed(() => data.value.methods.filter((method) => method.enabled))

  async function fetchSponsor(): Promise<void> {
    loading.value = true
    try {
      data.value = await 获取赞赏公开数据()
    } catch (error) {
      console.error('[赞赏] 加载赞赏数据失败', error)
    } finally {
      loading.value = false
      loaded.value = true
    }
  }

  function ensureSponsorLoaded(): Promise<void> {
    if (loaded.value) {
      return Promise.resolve()
    }
    if (fetchTask) {
      return fetchTask
    }
    fetchTask = fetchSponsor().finally(() => {
      fetchTask = null
    })
    return fetchTask
  }

  function 更新本地数据(next: 赞赏公开数据): void {
    data.value = next
    loaded.value = true
  }

  return {
    data,
    loaded,
    loading,
    enabledMethods,
    fetchSponsor,
    ensureSponsorLoaded,
    更新本地数据,
  }
})
