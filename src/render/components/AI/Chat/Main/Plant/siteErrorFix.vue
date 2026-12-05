<template>
  <div class="site-fix">
    <div class="site-fix__rows">
      <div class="site-fix__row">
        <span class="site-fix__label">Web 服务器</span>
        <span class="site-fix__state" :class="webRunning ? 'is-ok' : 'is-bad'">
          {{ webRunning ? '运行中' : '未运行' }}
        </span>
      </div>
      <div class="site-fix__row">
        <span class="site-fix__label">PHP</span>
        <span class="site-fix__state" :class="phpRunning ? 'is-ok' : 'is-bad'">
          {{ !phpInstalled ? '未安装' : phpRunning ? '运行中' : '未运行' }}
        </span>
        <span v-if="phpVersion" class="site-fix__version">{{ phpVersion }}</span>
      </div>
    </div>
    <div class="site-fix__actions">
      <el-button
        v-if="phpInstalled && !phpRunning"
        size="small"
        type="primary"
        :loading="starting"
        @click="startPhp"
      >
        启动 PHP
      </el-button>
      <el-button size="small" @click="openPage('/hosts')">打开站点配置</el-button>
      <el-button size="small" @click="openPage('/php')">打开 PHP 配置</el-button>
      <el-button size="small" @click="openPage('/nginx')">打开 Nginx 配置</el-button>
    </div>
  </div>
</template>

<script lang="ts" setup>
  import { computed, ref } from 'vue'
  import { AIStore } from '@/components/AI/store'
  import { AISetup } from '@/components/AI/setup'
  import { BrewStore } from '@/store/brew'
  import Router from '@/router'

  const props = defineProps<{ item: any }>()
  const aiStore = AIStore()
  const brewStore = BrewStore()
  const starting = ref(false)
  const running = ref(!!props.item.siteError?.phpRunning)
  const webRunning = computed(() => !!props.item.siteError?.webRunning)
  const phpInstalled = computed(() => !!props.item.siteError?.phpInstalled)
  const phpVersion = computed(() => props.item.siteError?.phpVersion ?? '')
  const phpRunning = computed(() => running.value)

  const openPage = (path: string) => {
    AISetup.aiShow = false
    aiStore.requestClose()
    Router.push({ path }).catch(() => undefined)
  }

  const startPhp = async () => {
    if (starting.value) return
    const module = brewStore.module('php')
    const target =
      module.installed.find((item) => item.version === phpVersion.value) ??
      module.installed.find((item) => item.num === props.item.siteError?.phpNum) ??
      module.installed.find((item) => item.enable) ??
      module.installed[0]
    if (!target) {
      aiStore.chatList.push({ user: 'ai', content: '没有找到已安装的 PHP 版本，请先在 PHP 页面安装。' })
      return
    }
    starting.value = true
    try {
      const result = await target.start(true)
      if (result === true) {
        running.value = true
        aiStore.chatList.push({
          user: 'ai',
          content: `PHP ${target.version} 已启动，请重新打开站点查看是否恢复。`
        })
      } else {
        aiStore.chatList.push({ user: 'ai', content: `PHP 启动失败：${result}` })
      }
    } catch (error: any) {
      aiStore.chatList.push({ user: 'ai', content: `PHP 启动失败：${error?.message ?? error}` })
    } finally {
      starting.value = false
    }
  }
</script>

<style scoped>
  .site-fix {
    margin-top: 10px;
    border: 1px solid var(--sb-border);
    border-radius: 12px;
    background: var(--sb-card);
    overflow: hidden;
  }

  .site-fix__rows {
    display: flex;
    flex-direction: column;
  }

  .site-fix__row {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 9px 12px;
    border-bottom: 1px solid var(--sb-border);
    font-size: 12.5px;

    &:last-child {
      border-bottom: 0;
    }
  }

  .site-fix__label {
    flex: 1;
    color: var(--sb-text);
    font-weight: 600;
  }

  .site-fix__state.is-ok {
    color: #07c160;
  }

  .site-fix__state.is-bad {
    color: #ef4444;
  }

  .site-fix__version {
    color: var(--sb-text-3);
    font-size: 11.5px;
  }

  .site-fix__actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 8px;
    padding: 10px 12px;
    background: var(--sb-bg);
    border-top: 1px solid var(--sb-border);
  }
</style>
