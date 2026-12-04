<template>
  <aside class="sb-rail" :class="{ 'sb-rail--collapsed': shellState.railCollapsed }">
    <div class="sb-rail__brand">
      <img class="sb-rail__mark" :src="logoUrl" alt="ServBase" />
      <span class="sb-rail__wordmark">ServBase</span>
    </div>

    <div class="sb-rail__menu">
      <button
        class="sb-rail__item"
        :class="{ active: activeKey === 'overview' }"
        title="仪表盘"
        @click="go('/overview')"
      >
        <yb-icon :svg="import('@/svg/overview.svg?raw')" width="18" height="18" />
        <span>{{ I18nT('aside.dashboard') }}</span>
      </button>
      <button
        class="sb-rail__item"
        :class="{ active: activeKey === 'site' }"
        :title="I18nT('common.label.site')"
        @click="go('/hosts')"
      >
        <yb-icon :svg="import('@/svg/section-site.svg?raw')" width="18" height="18" />
        <span>{{ I18nT('common.label.site') }}</span>
      </button>
      <button
        class="sb-rail__item"
        :class="{ active: activeKey === 'console' }"
        :title="I18nT('common.startupGroup.title')"
        @click="go('/startup-group')"
      >
        <yb-icon :svg="import('@/svg/switch.svg?raw')" width="18" height="18" />
        <span>{{ I18nT('common.startupGroup.title') }}</span>
      </button>

      <div class="sb-rail__divider"></div>

      <button
        v-for="section in sections"
        :key="section.key"
        class="sb-rail__item"
        :class="{ active: activeKey === section.key }"
        :title="section.label"
        @click="goSection(section)"
      >
        <yb-icon :svg="section.icon()" width="18" height="18" />
        <span>{{ section.label }}</span>
      </button>
    </div>

    <div class="sb-rail__footer">
      <button
        class="sb-rail__tool"
        :title="shellState.railCollapsed ? '展开' : '收起'"
        @click="toggleRail"
      >
        <yb-icon
          :svg="shellState.railCollapsed ? import('@/svg/expand.svg?raw') : import('@/svg/fold.svg?raw')"
          width="16"
          height="16"
        />
      </button>
      <button class="sb-rail__tool" title="工具箱" @click="go('/tools')">
        <yb-icon :svg="import('@/svg/tool.svg?raw')" width="16" height="16" />
      </button>
      <button class="sb-rail__tool" title="App 日志" @click="showLog">
        <yb-icon :svg="import('@/svg/log.svg?raw')" width="16" height="16" />
      </button>
      <button class="sb-rail__tool" title="退出" @click="appExit">
        <yb-icon :svg="import('@/svg/exit.svg?raw')" width="16" height="16" />
      </button>
    </div>

    <button
      class="sb-rail__item sb-rail__settings"
      :class="{ active: activeKey === 'settings' }"
      :title="I18nT('base.settings')"
      @click="go('/setup')"
    >
      <yb-icon :svg="import('@/svg/setup.svg?raw')" width="18" height="18" />
      <span>{{ I18nT('base.settings') }}</span>
    </button>
  </aside>
</template>

<script lang="ts" setup>
  import { computed } from 'vue'
  import { ElMessageBox } from 'element-plus'
  import Router from '@/router'
  import IPC from '@/util/IPC'
  import { AsyncComponentShow } from '@/util/AsyncComponent'
  import { AppStore } from '@/store/app'
  import { AppModuleTypeList } from '@/core/type'
  import { I18nT } from '@lang/index'
  import { builtInModules, sectionKeyForPath, shellState } from './sections'
  import logoUrl from '@/assets/servbase.png'

  const appStore = AppStore()

  const SECTION_ICONS: Record<string, () => Promise<any>> = {
    webServer: () => import('@/svg/section-web.svg?raw'),
    language: () => import('@/svg/section-language.svg?raw'),
    dataBaseServer: () => import('@/svg/section-database.svg?raw'),
    cacheAndQueue: () => import('@/svg/section-cache.svg?raw'),
    other: () => import('@/svg/section-other.svg?raw'),
    ai: () => import('@/svg/ai.svg?raw'),
    aiCoding: () => import('@/svg/code.svg?raw'),
    emailServer: () => import('@/svg/mailpit.svg?raw'),
    dnsServer: () => import('@/svg/dns.svg?raw'),
    ftpServer: () => import('@/svg/ftp.svg?raw'),
    networkTunnel: () => import('@/svg/cloudflare.svg?raw'),
    objectStorage: () => import('@/svg/folder.svg?raw')
  }

  const fallbackIcon = () => import('@/svg/tool.svg?raw')

  const sections = computed(() => {
    const showItem = appStore.config.setup.common.showItem as Record<string, boolean>
    const modules = builtInModules().filter((module) => showItem?.[module.typeFlag] !== false)
    return AppModuleTypeList.filter((type) => !['console', 'site'].includes(type))
      .map((type) => {
        const items = modules.filter((module) => module.moduleType === type)
        return {
          key: type,
          label: I18nT(`aside.${type}`),
          icon: SECTION_ICONS[type] ?? fallbackIcon,
          first: items[0]
        }
      })
      .filter((section) => !!section.first)
  })

  const activeKey = computed(() => {
    const page = appStore.currentPage
    if (page === '/overview') return 'overview'
    if (page === '/hosts' || page === '/hosts-legacy') return 'site'
    if (page === '/startup-group') return 'console'
    if (page === '/setup') return 'settings'
    return sectionKeyForPath(page)
  })

  const go = (path: string) => {
    void Router.push({ path })
    appStore.currentPage = path
  }

  const goSection = (section: { first?: { typeFlag: string } }) => {
    if (!section.first) return
    go(`/${section.first.typeFlag}`)
  }

  const toggleRail = () => {
    shellState.railCollapsed = !shellState.railCollapsed
  }

  let LogVM: any
  import('@/components/AppLog/log.vue').then((res) => {
    LogVM = res.default
  })
  const showLog = () => {
    AsyncComponentShow(LogVM).then()
  }

  const appExit = () => {
    ElMessageBox.confirm(`${I18nT('aside.appExit')}?`, I18nT('host.warning'), {
      confirmButtonText: I18nT('base.confirm'),
      cancelButtonText: I18nT('base.cancel'),
      type: 'warning'
    })
      .then(() => {
        IPC.send('application:exit').then((key: string) => {
          IPC.off(key)
        })
      })
      .catch()
  }
</script>

<style lang="scss" scoped>
  .sb-rail {
    width: 190px;
    flex-shrink: 0;
    height: 100%;
    display: flex;
    flex-direction: column;
    padding: 10px 10px 8px;
    background: var(--sb-card);
    border-right: 1px solid var(--sb-border);
    color: var(--sb-text);
  }

  .sb-rail__brand {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px 14px;
  }

  .sb-rail__mark {
    width: 22px;
    height: 22px;
    flex-shrink: 0;
    display: block;
    border-radius: 7px;
    box-shadow: 0 2px 8px rgba(7, 193, 96, 0.26);
  }

  .sb-rail__wordmark {
    font-size: 15px;
    font-weight: 600;
    letter-spacing: 0.2px;
  }

  .sb-rail__menu {
    flex: 1;
    overflow: auto;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding-top: 2px;
  }

  .sb-rail__item {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    height: 34px;
    padding: 0 10px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--sb-text-2);
    font-size: 13px;
    text-align: left;
    cursor: pointer;
    transition:
      background 0.12s ease,
      color 0.12s ease;

    :deep(svg) {
      width: 18px;
      height: 18px;
      color: currentColor;
    }

    &:hover {
      background: var(--sb-bg);
      color: var(--sb-text);
    }

    &.active {
      background: var(--sb-accent-weak);
      color: var(--sb-accent);
      font-weight: 500;
    }
  }

  .sb-rail__divider {
    height: 1px;
    margin: 6px 6px;
    background: var(--sb-border);
  }

  .sb-rail__footer {
    display: flex;
    gap: 2px;
    padding: 6px 2px;
    margin-top: 4px;
    border-top: 1px solid var(--sb-border);
  }

  .sb-rail__tool {
    width: 30px;
    height: 30px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--sb-text-3);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;

    :deep(svg) {
      width: 16px;
      height: 16px;
      padding: 0;
      color: currentColor;
    }

    &:hover {
      background: var(--sb-bg);
      color: var(--sb-text);
    }
  }

  .sb-rail__settings {
    margin-top: 2px;
  }

  .sb-rail--collapsed {
    width: 58px;
    padding: 10px 8px 8px;

    .sb-rail__brand {
      justify-content: center;
      padding: 6px 0 12px;
    }

    .sb-rail__wordmark {
      display: none;
    }

    .sb-rail__item {
      justify-content: center;
      padding: 0;

      > span {
        display: none;
      }
    }

    .sb-rail__footer {
      flex-direction: column;
      align-items: center;
    }

    .sb-rail__divider {
      margin: 6px 4px;
    }
  }
</style>
