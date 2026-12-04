<template>
  <div class="sb-overview">
    <header class="sb-overview__head">
      <div>
        <h1>总览</h1>
        <p>服务状态、站点与快捷入口</p>
      </div>
      <div class="sb-overview__actions">
        <button class="sb-btn" @click="go('/startup-group')">启动组</button>
        <button class="sb-btn sb-btn--primary" @click="go('/hosts')">管理站点</button>
      </div>
    </header>

    <section class="sb-stats">
      <div class="sb-stat">
        <span class="sb-stat__value">{{ hostCount }}</span>
        <span class="sb-stat__label">站点</span>
      </div>
      <div class="sb-stat">
        <span class="sb-stat__value sb-stat__value--accent">{{ runningCount }}</span>
        <span class="sb-stat__label">运行中服务</span>
      </div>
      <div class="sb-stat">
        <span class="sb-stat__value">{{ installedCount }}</span>
        <span class="sb-stat__label">已安装模块</span>
      </div>
    </section>

    <section v-for="group in groups" :key="group.key" class="sb-group">
      <div class="sb-group__title">{{ group.label }}</div>
      <div class="sb-grid">
        <div
          v-for="card in group.cards"
          :key="card.flag"
          class="sb-card"
          :class="{ 'sb-card--running': card.running }"
          @click="go(`/${card.flag}`)"
        >
          <div class="sb-card__icon">
            <ModuleIcon :type-flag="card.flag" />
          </div>
          <div class="sb-card__body">
            <div class="sb-card__name">{{ card.label }}</div>
            <div class="sb-card__sub">{{ card.sub }}</div>
          </div>
          <div class="sb-card__state" :class="card.stateClass">
            <span class="dot"></span>
            {{ card.stateText }}
          </div>
          <button
            v-if="card.toggle"
            class="sb-card__toggle"
            :class="{ danger: card.running }"
            :disabled="busy[card.flag] === true"
            @click.stop="toggle(card)"
          >
            {{ busy[card.flag] ? '处理中' : card.running ? '停止' : '启动' }}
          </button>
        </div>
      </div>
    </section>

    <div v-if="!loaded" class="sb-overview__loading">正在读取服务状态…</div>
  </div>
</template>

<script lang="ts" setup>
  import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
  import Router from '@/router'
  import IPC from '@/util/IPC'
  import { MessageError } from '@/util/Element'
  import { AppStore } from '@/store/app'
  import { AppModules } from '@/core/App'
  import ModuleIcon from './ModuleIcon.vue'

  type ServiceStatus = {
    flag: string
    running: boolean
    instances: Array<{ pid?: string; version?: string }>
    revision: number
  }

  type SoftVersion = {
    version?: string
    bin?: string
    path?: string
    enable?: boolean
  }

  const GROUP_DEFS = [
    { key: 'web', label: 'Web 服务器', flags: ['nginx', 'apache', 'caddy', 'frankenphp'] },
    { key: 'runtime', label: '语言运行时', flags: ['php', 'node', 'python', 'java', 'golang'] },
    {
      key: 'database',
      label: '数据库与缓存',
      flags: ['mysql', 'mariadb', 'postgresql', 'mongodb', 'redis', 'memcached']
    }
  ]

  const TOGGLE_SAFE = new Set([
    'nginx',
    'apache',
    'caddy',
    'mysql',
    'mariadb',
    'postgresql',
    'mongodb',
    'redis',
    'memcached'
  ])

  const appStore = AppStore()
  const statuses = ref<Record<string, ServiceStatus>>({})
  const installed = ref<Record<string, SoftVersion[]>>({})
  const fetchedHostCount = ref<number | null>(null)
  const busy = reactive<Record<string, boolean>>({})
  const loaded = ref(false)

  const request = <T,>(command: string, ...args: any[]) =>
    new Promise<T>((resolve, reject) => {
      IPC.send(command, ...args).then((key: string, res: any) => {
        IPC.off(key)
        if (res?.code === 0) resolve(res.data as T)
        else reject(new Error(res?.msg || command))
      })
    })

  const platformModules = computed(() => {
    let platform = ''
    if (window.Server.isMacOS) platform = 'macOS'
    else if (window.Server.isWindows) platform = 'Windows'
    else if (window.Server.isLinux) platform = 'Linux'
    return AppModules.filter((item) => !item.platform || item.platform.includes(platform))
  })

  const visibleFlags = computed(() => {
    const showItem = appStore.config.setup.common.showItem as Record<string, boolean>
    return new Set(
      platformModules.value
        .filter((item) => showItem?.[item.typeFlag] !== false)
        .map((item) => item.typeFlag)
    )
  })

  const labelOf = (flag: string) => {
    const item = platformModules.value.find((module) => module.typeFlag === flag)
    if (!item) return flag
    const label = item.label
    return (typeof label === 'function' ? label() : label) ?? flag
  }

  const currentVersionOf = (flag: string) =>
    (appStore.config.server as any)?.[flag]?.current?.version as string | undefined

  const groups = computed(() =>
    GROUP_DEFS.map((def) => {
      const cards = def.flags
        .filter((flag) => visibleFlags.value.has(flag))
        .map((flag) => {
          const list = installed.value[flag] ?? []
          const running = statuses.value[flag]?.running === true
          const current = currentVersionOf(flag)
          const sub = current
            ? `v${current}`
            : list.length
              ? `${list.length} 个版本`
              : '未安装'
          return {
            flag,
            label: labelOf(flag),
            sub,
            running,
            toggle: TOGGLE_SAFE.has(flag) && list.length > 0,
            stateText: running ? '运行中' : list.length ? '已停止' : '未安装',
            stateClass: running
              ? 'sb-card__state--running'
              : list.length
                ? 'sb-card__state--stopped'
                : 'sb-card__state--empty'
          }
        })
      return { key: def.key, label: def.label, cards }
    }).filter((group) => group.cards.length > 0)
  )

  const allFlags = computed(() => GROUP_DEFS.flatMap((def) => def.flags))

  const hostCount = computed(() => fetchedHostCount.value ?? appStore.hosts.length)

  const runningCount = computed(
    () => allFlags.value.filter((flag) => statuses.value[flag]?.running).length
  )

  const installedCount = computed(
    () => allFlags.value.filter((flag) => (installed.value[flag]?.length ?? 0) > 0).length
  )

  const refreshStatus = async () => {
    try {
      statuses.value = await request<Record<string, ServiceStatus>>(
        'servbase:service-status',
        allFlags.value
      )
    } catch (error) {
      console.warn('[overview] status refresh failed', error)
    }
  }

  const refreshInstalled = async () => {
    const flags = allFlags.value.filter((flag) => visibleFlags.value.has(flag))
    if (!flags.length) return
    try {
      const data = await request<Record<string, SoftVersion[]>>(
        'app-fork:version',
        'allInstalledVersions',
        flags
      )
      installed.value = data ?? {}
    } catch (error) {
      console.warn('[overview] installed refresh failed', error)
    } finally {
      loaded.value = true
    }
  }

  const toggle = async (card: { flag: string; running: boolean }) => {
    if (busy[card.flag]) return
    busy[card.flag] = true
    try {
      const list = installed.value[card.flag] ?? []
      const current = currentVersionOf(card.flag)
      const item = list.find((version) => version.version === current) ?? list[0]
      if (!item) return
      if (card.running) {
        const pid = statuses.value[card.flag]?.instances?.[0]?.pid
        await request(`app-fork:${card.flag}`, 'stopService', pid ? { ...item, pid } : item)
      } else {
        await request(`app-fork:${card.flag}`, 'startService', item)
      }
      await refreshStatus()
    } catch (error) {
      MessageError(`${error instanceof Error ? error.message : error}`)
    } finally {
      busy[card.flag] = false
    }
  }

  const go = (path: string) => {
    void Router.push({ path })
  }

  let timer: number | undefined

  onMounted(async () => {
    await refreshStatus()
    void refreshInstalled()
    void request<{ host?: unknown[] }>('app-fork:host', 'hostList')
      .then((data) => {
        fetchedHostCount.value = data?.host?.length ?? 0
      })
      .catch(() => {})
    timer = window.setInterval(refreshStatus, 3000)
  })

  onUnmounted(() => {
    if (timer) window.clearInterval(timer)
  })
</script>

<style lang="scss" scoped>
  .sb-overview {
    flex: 1;
    height: 100%;
    overflow: auto;
    background: var(--sb-bg);
    color: var(--sb-text);
    padding: 20px 24px 32px;
  }

  .sb-overview__head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 16px;

    h1 {
      margin: 0;
      font-size: 18px;
      font-weight: 600;
      letter-spacing: 0.2px;
    }

    p {
      margin: 4px 0 0;
      font-size: 12px;
      color: var(--sb-text-2);
    }
  }

  .sb-overview__actions {
    display: flex;
    gap: 8px;
  }

  .sb-btn {
    height: 30px;
    padding: 0 14px;
    border-radius: 8px;
    border: 1px solid var(--sb-border);
    background: var(--sb-card);
    color: var(--sb-text);
    font-size: 12px;
    cursor: pointer;
    transition: background 0.12s ease;

    &:hover {
      background: var(--sb-bg);
    }

    &--primary {
      background: var(--sb-accent);
      border-color: var(--sb-accent);
      color: #fff;

      &:hover {
        background: #06ad56;
      }
    }
  }

  .sb-stats {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
    margin-bottom: 20px;
  }

  .sb-stat {
    background: var(--sb-card);
    border: 1px solid var(--sb-border);
    border-radius: var(--sb-radius);
    box-shadow: var(--sb-shadow);
    padding: 14px 16px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .sb-stat__value {
    font-size: 22px;
    font-weight: 600;
    letter-spacing: 0.3px;

    &--accent {
      color: var(--sb-accent);
    }
  }

  .sb-stat__label {
    font-size: 12px;
    color: var(--sb-text-2);
  }

  .sb-group {
    margin-bottom: 20px;
  }

  .sb-group__title {
    font-size: 12px;
    color: var(--sb-text-2);
    margin-bottom: 10px;
  }

  .sb-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
    gap: 10px;
  }

  .sb-card {
    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    background: var(--sb-card);
    border: 1px solid var(--sb-border);
    border-radius: var(--sb-radius);
    box-shadow: var(--sb-shadow);
    padding: 12px 14px;
    cursor: pointer;
    transition:
      box-shadow 0.16s ease,
      transform 0.16s ease,
      border-color 0.16s ease;

    &:hover {
      box-shadow: var(--sb-shadow-hover);
      transform: translateY(-1px);
    }

    &--running {
      border-color: rgba(7, 193, 96, 0.35);
    }
  }

  .sb-card__icon {
    width: 34px;
    height: 34px;
    border-radius: 8px;
    background: var(--sb-bg);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .sb-card__body {
    min-width: 0;
    flex: 1;
  }

  .sb-card__name {
    font-size: 13px;
    font-weight: 500;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .sb-card__sub {
    margin-top: 2px;
    font-size: 11px;
    color: var(--sb-text-3);
  }

  .sb-card__state {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 11px;
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--sb-bg);
    color: var(--sb-text-2);
    flex-shrink: 0;

    .dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: currentColor;
      opacity: 0.55;
    }

    &--running {
      background: var(--sb-accent-weak);
      color: var(--sb-accent);

      .dot {
        opacity: 1;
      }
    }

    &--stopped {
      color: var(--sb-text-2);
    }

    &--empty {
      color: var(--sb-text-3);
    }
  }

  .sb-card__toggle {
    position: absolute;
    right: 10px;
    bottom: 8px;
    height: 22px;
    padding: 0 10px;
    border-radius: 6px;
    border: 1px solid var(--sb-border);
    background: var(--sb-card);
    color: var(--sb-text);
    font-size: 11px;
    cursor: pointer;
    opacity: 0;
    transition:
      opacity 0.12s ease,
      background 0.12s ease;

    &:hover {
      background: var(--sb-bg);
    }

    &.danger {
      color: var(--sb-danger);
    }

    &:disabled {
      cursor: default;
      opacity: 0.5;
    }
  }

  .sb-card:hover .sb-card__toggle {
    opacity: 1;
  }

  .sb-overview__loading {
    font-size: 12px;
    color: var(--sb-text-3);
  }
</style>
