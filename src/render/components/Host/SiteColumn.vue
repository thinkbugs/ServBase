<template>
  <aside class="site-column">
    <div class="site-column__search">
      <el-input v-model="search" placeholder="搜索站点" clearable size="default">
        <template #prefix>
          <yb-icon :svg="import('@/svg/search.svg?raw')" width="14" height="14" />
        </template>
      </el-input>
    </div>

    <div class="site-column__head">
      <span class="site-column__group">
        <span class="dot"></span>
        {{ typeFilter === 'all' ? '全部站点' : typeFilter.toUpperCase() }}
        <span class="count">{{ filtered.length }}</span>
      </span>
      <div class="site-column__head-actions">
        <el-popover trigger="click" placement="bottom-end" :width="240">
          <template #reference>
            <button class="icon-btn" title="站点设置">
              <yb-icon :svg="import('@/svg/setup.svg?raw')" width="15" height="15" />
            </button>
          </template>
          <div class="site-settings">
            <div class="row">
              <span>启用 hosts 写入</span>
              <el-switch
                :model-value="hostsSet.write"
                :loading="hostsSettings.saving"
                @update:model-value="(value) => hostsSettings.setWrite(value === true)"
              />
            </div>
            <div v-if="hostsSet.write" class="row">
              <span>IPv6</span>
              <el-switch
                :model-value="ipv6"
                :loading="hostsSettings.saving"
                @update:model-value="(value) => hostsSettings.setIPv6(value === true)"
              />
            </div>
            <div class="row">
              <el-button size="small" @click="openHosts">打开 hosts</el-button>
              <el-button size="small" @click="openLegacy">高级站点管理</el-button>
            </div>
          </div>
        </el-popover>
        <button class="icon-btn" title="新建站点" @click="createSite">
          <yb-icon :svg="import('@/svg/add.svg?raw')" width="15" height="15" />
        </button>
      </div>
    </div>

    <el-scrollbar class="site-column__scroll">
      <ul class="site-list">
        <li
          v-for="site in filtered"
          :key="site.id"
          class="site-card"
          :class="{ active: siteSelection.id === site.id }"
          @click="selectSite(site.id)"
        >
          <div class="site-card__main">
            <div class="site-card__title">
              <span class="dot" :class="{ 'dot--ssl': site.useSSL }"></span>
              <span class="name">{{ site.projectName || site.name }}</span>
            </div>
            <div class="site-card__domain">{{ site.name }}</div>
          </div>
          <div class="site-card__actions" @click.stop>
            <button class="icon-btn" title="打开站点" @click="openSite(site)">
              <yb-icon :svg="import('@/svg/eye.svg?raw')" width="14" height="14" />
            </button>
            <button class="icon-btn" title="打开目录" @click="openDir(site)">
              <yb-icon :svg="import('@/svg/folder.svg?raw')" width="14" height="14" />
            </button>
            <el-dropdown trigger="click" @command="(cmd: string) => onMore(cmd, site)">
              <button class="icon-btn" title="更多">
                <yb-icon :svg="import('@/svg/config.svg?raw')" width="14" height="14" />
              </button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item command="edit">高级设置</el-dropdown-item>
                  <el-dropdown-item command="copy">复制域名</el-dropdown-item>
                  <el-dropdown-item command="delete" divided>删除站点</el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </div>
        </li>
        <li v-if="filtered.length === 0" class="site-list__empty">暂无站点</li>
      </ul>
    </el-scrollbar>

    <div class="site-column__footer">
      <el-select v-model="typeFilter" size="small" class="type-filter">
        <el-option label="全部类型" value="all" />
        <el-option
          v-for="type in availableTypes"
          :key="type"
          :label="type.toUpperCase()"
          :value="type"
        />
      </el-select>
    </div>
  </aside>
</template>

<script lang="ts" setup>
  import { computed, ref } from 'vue'
  import { ElMessageBox } from 'element-plus'
  import { useRoute } from 'vue-router'
  import Router from '@/router'
  import { AppStore } from '@/store/app'
  import { AsyncComponentShow } from '@/util/AsyncComponent'
  import { MessageError, MessageSuccess } from '@/util/Element'
  import { clipboard, dialog, shell } from '@/util/NodeFn'
  import { handleHost } from '@/util/Host'
  import hostsSettings from './HostsSettingsController'
  import { selectSite, siteSelection, startDraft, defaultHost, clearSelection } from './siteSelection'
  import type { AppHost } from '@shared/app'

  const appStore = AppStore()
  const route = useRoute()
  const search = ref('')
  const typeFilter = ref('all')

  const hosts = computed(() => appStore.hosts as AppHost[])
  const hostsSet = computed(() => appStore.config.setup.hosts)
  const ipv6 = computed(() => hostsSet.value.ipv6 !== false)

  const typeOf = (site: AppHost) => site.subType || site.type || 'php'

  const availableTypes = computed(() => {
    const set = new Set<string>()
    hosts.value.forEach((site) => set.add(typeOf(site)))
    return [...set]
  })

  const filtered = computed(() => {
    const keyword = search.value.trim().toLowerCase()
    return hosts.value.filter((site) => {
      if (typeFilter.value !== 'all' && typeOf(site) !== typeFilter.value) return false
      if (!keyword) return true
      return [site.name, site.projectName, site.alias]
        .filter(Boolean)
        .some((text) => String(text).toLowerCase().includes(keyword))
    })
  })

  const siteUrl = (site: AppHost) => {
    if (site.url) return site.url
    const ssl = site.useSSL === true
    const port = ssl ? site.port?.nginx_ssl : site.port?.nginx
    const suffix = port && port !== (ssl ? 443 : 80) ? `:${port}` : ''
    return `${ssl ? 'https' : 'http'}://${site.name}${suffix}`
  }

  const openSite = (site: AppHost) => {
    void shell.openExternal(siteUrl(site))
  }

  const openDir = (site: AppHost) => {
    if (site.root) void shell.openPath(site.root)
  }

  const openHosts = () => {
    import('./Hosts.vue').then((res) => {
      AsyncComponentShow(res.default).then()
    })
  }

  const openLegacy = () => {
    void Router.push('/hosts-legacy')
  }

  const openAdvanced = (site: AppHost) => {
    import('./Edit.vue').then((res) => {
      AsyncComponentShow(res.default, { isEdit: true, edit: site }).then()
    })
  }

  const onMore = async (command: string, site: AppHost) => {
    if (command === 'edit') {
      openAdvanced(site)
      return
    }
    if (command === 'copy') {
      clipboard.writeText(site.name)
      MessageSuccess('已复制')
      return
    }
    if (command === 'delete') {
      try {
        await ElMessageBox.confirm(`确定删除站点「${site.projectName || site.name}」？`, '提示', {
          confirmButtonText: '删除',
          cancelButtonText: '取消',
          type: 'warning'
        })
      } catch {
        return
      }
      const result = await handleHost(site, 'del', site, false)
      if (result !== false) {
        if (siteSelection.id === site.id) clearSelection()
      }
    }
  }

  const createSite = () => {
    selectSite(null)
    startDraft(defaultHost())
    if (route.path !== '/hosts') {
      void Router.push('/hosts')
    }
  }

  defineExpose({ createSite })
</script>

<style lang="scss" scoped>
  .site-column {
    width: 252px;
    flex-shrink: 0;
    height: 100%;
    display: flex;
    flex-direction: column;
    background: var(--sb-bg);
    border-right: 1px solid var(--sb-border);
    overflow: hidden;
  }

  .site-column__search {
    padding: 12px 12px 8px;

    :deep(.el-input__wrapper) {
      border-radius: 8px;
      background: var(--sb-card);
      box-shadow: none;
      border: 1px solid var(--sb-border);
    }
  }

  .site-column__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 2px 12px 8px;
  }

  .site-column__group {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--sb-text-2);
    background: var(--sb-card);
    border: 1px solid var(--sb-border);
    border-radius: 999px;
    padding: 3px 10px;

    .dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--sb-text-3);
    }

    .count {
      color: var(--sb-text-3);
    }
  }

  .site-column__head-actions {
    display: flex;
    gap: 4px;
  }

  .site-column__scroll {
    flex: 1;
    overflow: hidden;

    :deep(.el-scrollbar__wrap) {
      overflow-x: hidden;
    }
  }

  .site-list {
    padding: 0 8px 10px;
    list-style: none;
    margin: 0;
  }

  .site-card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 10px 10px;
    margin-bottom: 4px;
    border-radius: 10px;
    cursor: pointer;
    border: 1px solid transparent;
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

  .site-card__main {
    min-width: 0;
    flex: 1;
  }

  .site-card__title {
    display: flex;
    align-items: center;
    gap: 6px;

    .dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--sb-accent);
      flex-shrink: 0;

      &--ssl {
        box-shadow: 0 0 0 2px var(--sb-accent-weak);
      }
    }

    .name {
      font-size: 13px;
      font-weight: 500;
      color: var(--sb-text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }

  .site-card__domain {
    margin-top: 3px;
    margin-left: 13px;
    font-size: 11px;
    color: var(--sb-text-3);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .site-card__actions {
    display: flex;
    gap: 2px;
    opacity: 0;
    transition: opacity 0.12s ease;
  }

  .site-card:hover .site-card__actions,
  .site-card.active .site-card__actions {
    opacity: 1;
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
      width: 14px;
      height: 14px;
      padding: 0;
      color: currentColor;
    }

    &:hover {
      background: var(--sb-card);
      color: var(--sb-text);
    }
  }

  .site-list__empty {
    padding: 16px 10px;
    font-size: 12px;
    color: var(--sb-text-3);
    text-align: center;
  }

  .site-column__footer {
    padding: 8px 12px 12px;
    border-top: 1px solid var(--sb-border);
  }

  .type-filter {
    width: 100%;
  }

  .site-settings {
    display: flex;
    flex-direction: column;
    gap: 10px;

    .row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 12px;
      color: var(--sb-text-2);
    }
  }
</style>
