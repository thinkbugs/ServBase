<template>
  <el-config-provider :locale="locale">
    <el-container id="container" class="overflow-hidden h-screen sb-shell">
      <NavRail />
      <SiteColumn v-if="showSiteColumn" />
      <GroupColumn v-else-if="showGroupColumn" />
      <ModuleColumn v-else-if="showModuleColumn" />
      <div class="sb-content">
        <router-view />
      </div>
      <el-drawer
        v-model="AppToolStore.floatShow"
        size="90%"
        :destroy-on-close="false"
        :with-header="false"
      >
        <ToolIndex />
      </el-drawer>
    </el-container>
  </el-config-provider>
</template>

<script lang="ts" setup>
  import { computed } from 'vue'
  import NavRail from '@/components/Shell/NavRail.vue'
  import ModuleColumn from '@/components/Shell/ModuleColumn.vue'
  import SiteColumn from '@/components/Host/SiteColumn.vue'
  import GroupColumn from '@/components/StartupGroup/GroupColumn.vue'
  import { sectionKeyForPath, shellState } from '@/components/Shell/sections'
  import { RendererLanguage } from '@/core/LanguageService'
  import { AppToolStore } from '@/components/Tools/store'
  import { AppStore } from '@/store/app'
  import ToolIndex from '@/components/Tools/Index.vue'

  const locale = computed(() => RendererLanguage.elementPlusLocale.value)
  const appStore = AppStore()
  const showSiteColumn = computed(() => appStore.currentPage === '/hosts')
  const showGroupColumn = computed(() => appStore.currentPage === '/startup-group')
  const showModuleColumn = computed(() => !!sectionKeyForPath(appStore.currentPage))
</script>
