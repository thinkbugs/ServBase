<template>
  <aside class="group-column">
    <div class="group-column__head">
      <span class="group-column__title">
        启动组
        <span class="group-column__count">{{ groups.length }}</span>
      </span>
      <button class="icon-btn" title="新建启动组" @click="addGroup">
        <yb-icon :svg="import('@/svg/add.svg?raw')" width="15" height="15" />
      </button>
    </div>

    <el-scrollbar class="group-column__scroll">
      <ul class="group-list">
        <li
          v-for="group in groups"
          :key="group.id"
          class="group-card"
          :class="{ active: groupSelection.id === group.id }"
          @click="selectGroup(group.id)"
        >
          <span class="group-card__dot" :style="{ backgroundColor: group.color || '#07c160' }"></span>
          <span class="group-card__main">
            <span class="group-card__name">{{ group.name }}</span>
            <span class="group-card__sub">
              {{ group.items.length }} 个服务
              <template v-if="config.defaultStartupGroupId === group.id"> · 默认</template>
            </span>
          </span>
          <span
            class="group-card__state"
            :class="{ running: StartupGroupManager.isGroupRunning(group) }"
          >
            {{ StartupGroupManager.isGroupRunning(group) ? '运行中' : '已停止' }}
          </span>
        </li>
        <li v-if="groups.length === 0" class="group-list__empty">暂无启动组</li>
      </ul>
    </el-scrollbar>

    <GroupEditor
      v-model="groupEditorState.visible"
      :group="groupEditorState.group"
      @saved="afterMutation"
    />
  </aside>
</template>

<script lang="ts" setup>
  import { computed, onMounted, watch } from 'vue'
  import Router from '@/router'
  import { I18nT } from '@lang/index'
  import { SetupStore } from '@/components/Setup/store'
  import GroupEditor from './GroupEditor.vue'
  import { StartupGroupManager } from './class/StartupGroupManager'
  import { groupEditorState, groupSelection, selectGroup, openGroupEditor } from './groupSelection'

  const store = StartupGroupManager.store
  store.init().catch()
  const setupStore = SetupStore()

  const groups = computed(() => store.groups)
  const config = computed(() => store.config)

  const ensureSources = () =>
    StartupGroupManager.ensureSources(groups.value).catch(() => {})

  const afterMutation = () => {
    groupEditorState.group = undefined
    void ensureSources()
  }

  const toLicense = () => {
    setupStore.tab = 'licenses'
    void Router.push({ path: '/setup' })
  }

  const addGroup = () => {
    if (store.isCreationLocked(setupStore.isActive)) {
      toLicense()
      return
    }
    openGroupEditor()
  }

  watch(
    () => groups.value.map((group) => group.id).join('|'),
    () => {
      if (!groups.value.length) {
        selectGroup(null)
        return
      }
      if (!groups.value.some((group) => group.id === groupSelection.id)) {
        selectGroup(groups.value[0].id)
      }
    },
    { immediate: true }
  )

  watch(
    () => groups.value.map((group) => `${group.id}:${group.updatedAt}`).join('|'),
    ensureSources
  )

  onMounted(ensureSources)
</script>

<style lang="scss" scoped>
  .group-column {
    width: 252px;
    flex-shrink: 0;
    height: 100%;
    display: flex;
    flex-direction: column;
    background: var(--sb-bg);
    border-right: 1px solid var(--sb-border);
    overflow: hidden;
  }

  .group-column__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 14px 12px 8px;
  }

  .group-column__title {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--sb-text-2);
    background: var(--sb-card);
    border: 1px solid var(--sb-border);
    border-radius: 999px;
    padding: 3px 10px;
  }

  .group-column__count {
    color: var(--sb-text-3);
  }

  .group-column__scroll {
    flex: 1;
    overflow: hidden;

    :deep(.el-scrollbar__wrap) {
      overflow-x: hidden;
    }
  }

  .group-list {
    padding: 0 8px 10px;
    margin: 0;
    list-style: none;
  }

  .group-card {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px;
    margin-bottom: 4px;
    border-radius: 10px;
    border: 1px solid transparent;
    cursor: pointer;
    transition:
      background 0.12s ease,
      border-color 0.12s ease;

    &:hover {
      background: rgba(0, 0, 0, 0.035);
    }

    &.active {
      background: var(--sb-accent-weak);
      border-color: rgba(7, 193, 96, 0.35);
    }
  }

  .group-card__dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  .group-card__main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .group-card__name {
    font-size: 13px;
    font-weight: 500;
    color: var(--sb-text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .group-card__sub {
    font-size: 11px;
    color: var(--sb-text-3);
  }

  .group-card__state {
    font-size: 11px;
    color: var(--sb-text-3);
    flex-shrink: 0;

    &.running {
      color: var(--sb-accent);
    }
  }

  .group-list__empty {
    padding: 16px 10px;
    text-align: center;
    font-size: 12px;
    color: var(--sb-text-3);
  }

  .icon-btn {
    width: 26px;
    height: 26px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--sb-text-2);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;

    :deep(svg) {
      width: 15px;
      height: 15px;
      padding: 0;
      color: currentColor;
    }

    &:hover {
      background: var(--sb-card);
      color: var(--sb-text);
    }
  }

  html.dark & {
    .group-card:hover {
      background: rgba(255, 255, 255, 0.06);
    }
  }
</style>
