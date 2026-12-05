<template>
  <div class="app-ai-chat-main">
    <div class="quick-actions">
      <span class="quick-actions__label">快捷配置</span>
      <el-button
        v-for="action in quickActions"
        :key="action.txt"
        size="small"
        round
        @click="dispatchQuick(action.txt)"
      >
        {{ action.label }}
      </el-button>
    </div>
    <template v-for="(item, _index) in chatList" :key="_index">
      <div class="cell" :class="{ [item.user]: true }">
        <div class="icon">
          <template v-if="item.user === 'ai'">
            <yb-icon class="ai" :svg="import('@/svg/ai.svg?raw')" />
          </template>
          <template v-else>
            <User />
          </template>
        </div>
        <div class="content">
          <div class="text" v-html="DOMPurify.sanitize(item.content)"> </div>
          <template v-if="item?.action === 'ChooseSiteRoot'">
            <ChooseSiteRoot :item="item" />
          </template>
          <template v-else-if="item?.action === 'SiteAccessIssues'">
            <SiteAccessIssues />
          </template>
          <template v-else-if="item?.action === 'ProjectPlan'">
            <ProjectPlan :item="item" />
          </template>
          <template v-else-if="item?.action === 'SiteErrorFix'">
            <SiteErrorFix :item="item" />
          </template>
        </div>
      </div>
    </template>
    <div ref="bottom" class="bottom"></div>
  </div>
</template>

<script lang="ts" setup>
  import { computed, watch, ref, nextTick } from 'vue'
  import { AIStore } from '@/components/AI/store'
  import { AppStore } from '@/store/app'
  import { ServiceAIKeys } from '@/components/AI/serviceKeys'
  import { User } from '@element-plus/icons-vue'
  import ChooseSiteRoot from './Plant/chooseSiteRoot.vue'
  import SiteAccessIssues from './Plant/siteAccessIssues.vue'
  import ProjectPlan from './Plant/projectPlan.vue'
  import SiteErrorFix from './Plant/siteErrorFix.vue'
  import DOMPurify from 'dompurify'
  import { shell } from '@/util/NodeFn'

  const openDir = (dir: string) => {
    shell.openPath(dir)
  }
  const openUrl = (url: string) => {
    shell.openExternal(url)
  }

  window.openDir = openDir
  window.openUrl = openUrl

  const bottom = ref()
  const aiStore = AIStore()
  const appStore = AppStore()

  const quickActions = computed(() => {
    const zh = appStore.config.setup.lang === 'zh'
    const services = ServiceAIKeys(zh ? 'zh' : 'en').filter((item) =>
      ['nginx', 'php', 'mysql', 'redis', 'mongodb', 'node'].includes(item.module)
    )
    return [
      {
        label: zh ? '创建站点' : 'Create Site',
        txt: zh ? '创建站点' : 'Creating a Site'
      },
      ...services.map((item) => ({ label: item.txt, txt: item.txt }))
    ]
  })

  const dispatchQuick = (txt: string) => {
    window.dispatchEvent(new CustomEvent('servbase-ai-quick', { detail: txt }))
  }
  const chatList = computed(() => {
    return aiStore.chatList
  })
  watch(
    chatList,
    () => {
      nextTick().then(() => {
        const dom: HTMLElement = bottom?.value as any
        dom?.scrollIntoView({
          behavior: 'smooth',
          block: 'end'
        })
      })
    },
    {
      deep: true
    }
  )
</script>

<style scoped>
  .quick-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-bottom: 12px;
  }

  .quick-actions__label {
    font-size: 12px;
    color: var(--sb-text-3);
    margin-right: 2px;
  }
</style>
