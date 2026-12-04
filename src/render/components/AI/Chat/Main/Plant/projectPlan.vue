<template>
  <div class="project-plan">
    <div class="project-plan__list">
      <div v-for="need in services" :key="need.module" class="project-plan__row">
        <div class="project-plan__meta">
          <span class="project-plan__name">{{ need.label }}</span>
          <span class="project-plan__reason">{{ need.reason }}</span>
        </div>
        <span class="project-plan__state" :class="`is-${stateOf(need).tone}`">
          {{ stateOf(need).text }}
        </span>
        <el-button size="small" round @click="openModule(need)">配置</el-button>
      </div>
    </div>
    <div class="project-plan__actions">
      <el-button size="small" round @click="openDir">打开项目目录</el-button>
      <el-button
        size="small"
        round
        type="primary"
        :loading="starting"
        :disabled="!startables.length"
        @click="startInstalled"
      >
        启动已安装服务
      </el-button>
    </div>
  </div>
</template>

<script lang="ts" setup>
  import { computed, onMounted, reactive, ref } from 'vue'
  import { BrewStore } from '@/store/brew'
  import { AIStore } from '@/components/AI/store'
  import { AISetup } from '@/components/AI/setup'
  import { AppStore } from '@/store/app'
  import Router from '@/router'
  import { shell } from '@/util/NodeFn'

  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

  const props = defineProps<{ item: any }>()
  const brewStore = BrewStore()
  const aiStore = AIStore()
  const appStore = AppStore()
  const zh = computed(() => appStore.config.setup.lang === 'zh')
  const starting = ref(false)
  const version = ref(0)

  const services = computed(() => props.item.project?.services ?? [])

  const moduleOf = (need: any) => {
    try {
      return brewStore.module(need.module)
    } catch {
      return undefined
    }
  }

  const installedItem = (need: any) => {
    const module = moduleOf(need)
    if (!module) return undefined
    return module.installed.find((item: any) => item.enable) ?? module.installed[0]
  }

  const stateOf = (need: any) => {
    version.value
    const module = moduleOf(need)
    if (!module) return { text: zh.value ? '未安装' : 'Not installed', tone: 'missing' }
    const item = installedItem(need)
    if (!item) {
      if (module.installedFetched) {
        return { text: zh.value ? '未安装' : 'Not installed', tone: 'missing' }
      }
      return { text: zh.value ? '检测中' : 'Checking', tone: 'pending' }
    }
    if (item.running || item.run || item.pid) {
      return { text: zh.value ? '运行中' : 'Running', tone: 'running' }
    }
    return { text: zh.value ? '已安装' : 'Installed', tone: 'ready' }
  }

  const startables = computed(() => {
    version.value
    return services.value.filter((need: any) => {
      if (need.runtime || need.external) return false
      const module = moduleOf(need)
      const item = installedItem(need)
      return !!module && !!item && !(item.running || item.run || item.pid)
    })
  })

  const openModule = (need: any) => {
    AISetup.aiShow = false
    aiStore.requestClose()
    Router.push({ path: `/${need.module}` }).catch(() => undefined)
  }

  const openDir = () => {
    const dir = props.item.project?.path
    if (dir) shell.openPath(dir)
  }

  const startInstalled = async () => {
    if (starting.value) return
    starting.value = true
    const done: string[] = []
    const failed: string[] = []
    for (const need of startables.value) {
      const item = installedItem(need)
      if (!item) continue
      try {
        const result = await item.start(true)
        if (result === true) done.push(need.label)
        else failed.push(`${need.label}: ${result}`)
      } catch (error: any) {
        failed.push(`${need.label}: ${error?.message ?? error}`)
      }
    }
    version.value += 1
    starting.value = false
    const lines = [
      zh.value ? '服务启动结果：' : 'Service start results:',
      ...done.map((name) => `${zh.value ? '已启动' : 'Started'} ${name}`),
      ...failed.map((line) => `${zh.value ? '失败' : 'Failed'} ${line}`)
    ]
    if (!done.length && !failed.length) {
      lines.push(zh.value ? '没有可启动的已安装服务。' : 'No installed services to start.')
    }
    aiStore.chatList.push({ user: 'ai', content: lines.join('<br>') })
  }

  onMounted(async () => {
    const pending = services.value.map((need: any) => {
      const module = moduleOf(need)
      if (module && !module.installedFetched) {
        return module.fetchInstalled().catch(() => undefined)
      }
      return Promise.resolve()
    })
    await Promise.race([Promise.all(pending), wait(2500)])
    version.value += 1
  })
</script>

<style scoped>
  .project-plan {
    margin-top: 10px;
    border: 1px solid var(--sb-border);
    border-radius: 12px;
    background: var(--sb-card);
    overflow: hidden;
  }

  .project-plan__list {
    display: flex;
    flex-direction: column;
  }

  .project-plan__row {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 12px;
    border-bottom: 1px solid var(--sb-border);

    &:last-child {
      border-bottom: 0;
    }
  }

  .project-plan__meta {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .project-plan__name {
    font-size: 13px;
    font-weight: 600;
    color: var(--sb-text);
  }

  .project-plan__reason {
    font-size: 12px;
    color: var(--sb-text-3);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .project-plan__state {
    font-size: 12px;
    white-space: nowrap;

    &.is-running {
      color: #07c160;
    }

    &.is-ready {
      color: #2f6bff;
    }

    &.is-missing {
      color: var(--sb-text-3);
    }

    &.is-pending {
      color: var(--sb-text-3);
      opacity: 0.7;
    }
  }

  .project-plan__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    padding: 10px 12px;
    background: var(--sb-bg);
    border-top: 1px solid var(--sb-border);
  }
</style>
