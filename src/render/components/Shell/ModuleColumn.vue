<template>
  <aside v-if="section" class="sb-column">
    <div class="sb-column__head">
      <span>{{ title }}</span>
      <span class="sb-column__count">{{ modules.length }}</span>
    </div>
    <el-scrollbar class="sb-column__scroll">
      <ul class="menu sb-column__menu">
        <component v-for="module in modules" :key="module.typeFlag" :is="module.aside" />
      </ul>
    </el-scrollbar>
  </aside>
</template>

<script lang="ts" setup>
  import { computed } from 'vue'
  import { AppStore } from '@/store/app'
  import { I18nT } from '@lang/index'
  import { builtInModules, sectionKeyForPath } from './sections'

  const appStore = AppStore()

  const section = computed(() => sectionKeyForPath(appStore.currentPage))

  const title = computed(() => (section.value ? I18nT(`aside.${section.value}`) : ''))

  const modules = computed(() => {
    if (!section.value) return []
    const showItem = appStore.config.setup.common.showItem as Record<string, boolean>
    return builtInModules()
      .filter((module) => module.moduleType === section.value)
      .filter((module) => showItem?.[module.typeFlag] !== false)
      .sort((a, b) => (a.typeFlag < b.typeFlag ? -1 : a.typeFlag > b.typeFlag ? 1 : 0))
  })
</script>

<style lang="scss" scoped>
  .sb-column {
    width: 232px;
    flex-shrink: 0;
    height: 100%;
    display: flex;
    flex-direction: column;
    background: var(--sb-bg);
    border-right: 1px solid var(--sb-border);
    overflow: hidden;
  }

  .sb-column__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 14px 8px;
    font-size: 12px;
    color: var(--sb-text-2);
  }

  .sb-column__count {
    font-size: 11px;
    color: var(--sb-text-3);
  }

  .sb-column__scroll {
    flex: 1;
    overflow: hidden;

    :deep(.el-scrollbar__wrap) {
      overflow-x: hidden;
    }
  }

  .sb-column__menu {
    padding: 0 8px 10px;

    :deep(> li) {
      height: 40px;
      display: flex !important;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 2px;
      padding: 0 8px;
      border-radius: 8px;
      color: var(--sb-text);
      cursor: pointer;
      transition: background 0.12s ease;

      &:hover {
        background: rgba(0, 0, 0, 0.04);
      }

      &.active {
        background: var(--sb-accent-weak);
        color: var(--sb-accent);

        svg {
          color: var(--sb-accent);
        }
      }

      .left {
        display: flex;
        align-items: center;
        gap: 8px;
        height: auto;
        flex: 1;
        min-width: 0;
      }

      .icon-block {
        width: 22px;
        height: 40px;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }

      .title {
        font-size: 13px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      svg {
        width: 18px;
        height: 18px;
        padding: 0;
        color: var(--sb-text-2);
      }

      :deep(.el-switch) {
        flex-shrink: 0;
        transform: scale(0.86);
        transform-origin: right center;
      }
    }
  }

  html.dark & {
    .sb-column__menu :deep(> li:hover) {
      background: rgba(255, 255, 255, 0.06);
    }
  }
</style>
