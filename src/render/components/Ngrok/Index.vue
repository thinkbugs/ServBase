<template>
  <div class="soft-index-panel main-right-panel">
    <el-radio-group v-model="tab" class="mt-3">
      <template v-for="(item, _index) in tabs" :key="_index">
        <el-radio-button :label="item" :value="_index"></el-radio-button>
      </template>
    </el-radio-group>
    <el-alert
      v-if="tab === 1"
      class="mb-3"
      type="info"
      :closable="false"
      show-icon
      title="官方 CDN 在部分网络可能无法访问。可手动下载 ngrok.exe，点击版本管理右上角「+」添加其目录；或在设置 → 代理中启用代理后重试。"
    />
    <div class="main-block">
      <Service
        v-if="tab === 0"
        title="Ngrok"
        type-flag="ngrok"
        :fetch-data-when-create="true"
      ></Service>
      <Manager
        v-else-if="tab === 1"
        type-flag="ngrok"
        title="Ngrok"
        url="https://dashboard.ngrok.com/get-started/setup/windows"
        :has-static="false"
        :show-brew-lib="false"
        :show-port-lib="false"
      ></Manager>
      <Config v-else-if="tab === 2"></Config>
      <Logs v-else-if="tab === 3"></Logs>
    </div>
  </div>
</template>

<script lang="ts" setup>
  import Service from '@/components/ServiceManager/base.vue'
  import Manager from '@/components/VersionManager/index.vue'
  import Config from './Config.vue'
  import Logs from './Logs.vue'
  import { AppModuleSetup } from '@/core/Module'
  import { I18nT } from '@lang/index'

  const { tab } = AppModuleSetup('ngrok')
  const tabs = [
    I18nT('base.service'),
    I18nT('base.versionManager'),
    I18nT('base.configFile'),
    I18nT('base.log')
  ]
</script>
