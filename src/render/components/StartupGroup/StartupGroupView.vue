<template>
  <div class="startup-group-view">
    <header class="startup-group-view__head">
      <div>
        <h2>{{ I18nT('common.startupGroup.title') }}</h2>
        <p>{{ I18nT('common.startupGroup.description') }}</p>
      </div>
      <el-button type="primary" @click="addGroup">
        {{ I18nT('common.startupGroup.add') }}
      </el-button>
    </header>

    <GroupCard
      v-if="selected"
      :key="selected.id"
      :group="selected"
      :is-default="config.defaultStartupGroupId === selected.id"
      :reorder-enabled="false"
      @group-change="executeGroup"
      @member-change="executeMember"
      @edit="openGroupEditor"
      @delete="removeGroup"
      @default-change="defaultChange"
    />

    <el-empty v-else :description="I18nT('common.startupGroup.noGroups')">
      <el-button type="primary" @click="addGroup">
        {{ I18nT('common.startupGroup.add') }}
      </el-button>
    </el-empty>
  </div>
</template>

<script lang="ts" setup>
  import { computed, onMounted, watch } from 'vue'
  import { ElMessageBox } from 'element-plus'
  import Router from '@/router'
  import { I18nT } from '@lang/index'
  import { SetupStore } from '@/components/Setup/store'
  import { MessageError, MessageSuccess } from '@/util/Element'
  import GroupCard from './GroupCard.vue'
  import { StartupGroupManager } from './class/StartupGroupManager'
  import { StartupGroup } from './class/StartupGroup'
  import type { StartupGroupItem, StartupGroupRunResult } from './type'
  import { groupSelection, openGroupEditor } from './groupSelection'

  const store = StartupGroupManager.store
  store.init().catch()
  const setupStore = SetupStore()

  const groups = computed(() => store.groups)
  const config = computed(() => store.config)
  const selected = computed(
    () => groups.value.find((group) => group.id === groupSelection.id) ?? groups.value[0]
  )

  const itemLabel = (item: StartupGroupItem) =>
    StartupGroupManager.getMemberDisplayTitle(item, I18nT('common.startupGroup.noRemark'))

  const ensureSources = () =>
    StartupGroupManager.ensureSources(groups.value).catch((error) => {
      MessageError(error instanceof Error ? error.message : `${error}`)
    })

  const addGroup = () => {
    if (store.isCreationLocked(setupStore.isActive)) {
      setupStore.tab = 'licenses'
      void Router.push({ path: '/setup' })
      return
    }
    openGroupEditor()
  }

  const resultMessage = (result: StartupGroupRunResult) => {
    const lines = result.members.map((member) => {
      const error = member.error ? `: ${member.error}` : ''
      return `${itemLabel(member.item)} — ${I18nT(`common.startupGroup.outcome.${member.outcome}`)}${error}`
    })
    return lines.join('<br/>') || I18nT('base.success')
  }

  const execute = async (operation: () => Promise<StartupGroupRunResult | undefined>) => {
    try {
      const result = await operation()
      if (!result) return
      const hasError = result.members.some((item) => ['failed', 'invalid'].includes(item.outcome))
      if (hasError) MessageError(resultMessage(result))
      else MessageSuccess(resultMessage(result))
    } catch (error) {
      MessageError(error instanceof Error ? error.message : `${error}`)
    }
  }

  const executeGroup = (group: StartupGroup, enabled: boolean) =>
    execute(() => StartupGroupManager.setGroupEnabled(group, enabled))

  const executeMember = (group: StartupGroup, item: StartupGroupItem, enabled: boolean) =>
    execute(() => StartupGroupManager.setMemberEnabled(group, item, enabled))

  const removeGroup = async (group: StartupGroup) => {
    try {
      await ElMessageBox.confirm(
        I18nT('common.startupGroup.deleteConfirm', { name: group.name }),
        I18nT('host.warning'),
        { type: 'warning' }
      )
      await store.remove(group.id)
      await ensureSources()
    } catch {
      /* cancelled */
    }
  }

  const defaultChange = async (group: StartupGroup, enabled: boolean) => {
    const saved = await store.setDefault(enabled ? group.id : undefined)
    if (!saved) MessageError(I18nT('common.startupGroup.defaultEmptyDisabled'))
  }

  watch(
    () => groups.value.map((group) => `${group.id}:${group.updatedAt}`).join('|'),
    ensureSources
  )

  onMounted(ensureSources)
</script>

<style lang="scss" scoped>
  .startup-group-view {
    flex: 1;
    height: 100%;
    overflow: auto;
    padding: 18px 24px 24px;
    background: var(--sb-bg);
    color: var(--sb-text);
  }

  .startup-group-view__head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 16px;

    h2 {
      margin: 0;
      font-size: 18px;
      font-weight: 600;
    }

    p {
      margin: 4px 0 0;
      font-size: 12px;
      color: var(--sb-text-2);
    }
  }

  :deep(.startup-group-card) {
    max-width: 860px;
    border-radius: 12px;
  }
</style>
