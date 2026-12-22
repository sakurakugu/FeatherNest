<script setup lang="ts">
import { ContentPagination } from '@feathernest/ui'

const props = defineProps<{
  currentPage: number
  totalPages: number
}>()

const emit = defineEmits<{
  'update:currentPage': [page: number]
}>()
</script>

<template>
  <ContentPagination
    :current-page="props.currentPage"
    :total-pages="props.totalPages"
    @update:current-page="emit('update:currentPage', $event)"
  />
</template>
