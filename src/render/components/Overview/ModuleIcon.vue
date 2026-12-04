<template>
  <span class="sb-module-icon" v-html="svg"></span>
</template>

<script lang="ts" setup>
  import { onMounted, ref } from 'vue'
  import { AppModules } from '@/core/App'

  const props = defineProps<{ typeFlag: string }>()
  const svg = ref('')

  onMounted(async () => {
    const item = AppModules.find((module) => module.typeFlag === props.typeFlag)
    if (!item?.icon) return
    const mod =
      typeof item.icon === 'string' ? { default: item.icon } : await (item.icon as Promise<any>)
    svg.value = mod?.default ?? ''
  })
</script>

<style scoped>
  .sb-module-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
  }

  .sb-module-icon :deep(svg) {
    width: 20px;
    height: 20px;
    display: block;
  }
</style>
