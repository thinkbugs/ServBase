<template>
  <SiteDetail
    v-if="selected"
    :key="`${selected.id}-${isNew}`"
    :host="selected"
    :is-new="isNew"
  />
  <div v-else class="hosts-empty">
    <div class="hosts-empty__icon">+</div>
    <div class="hosts-empty__title">还没有站点</div>
    <div class="hosts-empty__tips">从左侧新建一个站点，或选择已有站点进行编辑。</div>
    <el-button type="primary" @click="create">新建站点</el-button>
  </div>
</template>

<script lang="ts" setup>
  import { computed, watch } from 'vue'
  import type { AppHost } from '@shared/app'
  import { AppStore } from '@/store/app'
  import SiteDetail from './SiteDetail.vue'
  import { siteSelection, selectSite, startDraft, defaultHost } from './siteSelection'

  const appStore = AppStore()
  const hosts = computed(() => appStore.hosts as AppHost[])

  const isNew = computed(() => siteSelection.draft !== null)

  const selected = computed<AppHost | null>(() => {
    if (siteSelection.draft) return siteSelection.draft
    if (siteSelection.id === null) return null
    return hosts.value.find((site) => site.id === siteSelection.id) ?? null
  })

  watch(
    () => [hosts.value.length, siteSelection.id, siteSelection.draft],
    () => {
      if (siteSelection.draft) return
      if (siteSelection.id !== null && !hosts.value.some((site) => site.id === siteSelection.id)) {
        selectSite(hosts.value[0]?.id ?? null)
        return
      }
      if (siteSelection.id === null && hosts.value.length) {
        selectSite(hosts.value[0].id)
      }
    },
    { immediate: true }
  )

  const create = () => {
    startDraft(defaultHost())
  }
</script>

<style lang="scss" scoped>
  .hosts-empty {
    flex: 1;
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    background: var(--sb-card);
    color: var(--sb-text);

    &__icon {
      width: 44px;
      height: 44px;
      border-radius: 12px;
      background: var(--sb-accent-weak);
      color: var(--sb-accent);
      font-size: 24px;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 4px;
    }

    &__title {
      font-size: 15px;
      font-weight: 600;
    }

    &__tips {
      font-size: 12px;
      color: var(--sb-text-2);
      margin-bottom: 8px;
    }
  }
</style>
