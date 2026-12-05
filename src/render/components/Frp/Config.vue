<template>
  <Conf
    ref="conf"
    :type-flag="'frp'"
    :default-file="defaultFile"
    :file="file"
    :file-ext="'toml'"
    :show-commond="false"
  >
  </Conf>
</template>

<script lang="ts" setup>
  import { computed, ref } from 'vue'
  import Conf from '@/components/Conf/index.vue'
  import IPC from '@/util/IPC'
  import { join } from '@/util/path-browserify'
  import { fs } from '@/util/NodeFn'
  import { BrewStore } from '@/store/brew'

  const conf = ref()
  const brewStore = BrewStore()
  const file = computed(() => join(window.Server.BaseDir!, 'frp/frpc.toml'))
  const defaultFile = computed(() => `${file.value}.default`)

  fs.existsSync(file.value).then((exists) => {
    if (exists) return
    const current = brewStore.currentVersion('frp')
    IPC.send('app-fork:frp', 'initConfig', JSON.parse(JSON.stringify(current ?? {}))).then(
      (key: string) => {
        IPC.off(key)
        conf?.value?.update()
      }
    )
  })
</script>
