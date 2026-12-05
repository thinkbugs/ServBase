<template>
  <Conf
    ref="conf"
    :type-flag="'ngrok'"
    :default-file="defaultFile"
    :file="file"
    :file-ext="'yml'"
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
  const file = computed(() => join(window.Server.BaseDir!, 'ngrok/ngrok.yml'))
  const defaultFile = computed(() => `${file.value}.default`)

  fs.existsSync(file.value).then((exists) => {
    if (exists) return
    const current = brewStore.currentVersion('ngrok')
    IPC.send('app-fork:ngrok', 'initConfig', JSON.parse(JSON.stringify(current ?? {}))).then(
      (key: string) => {
        IPC.off(key)
        conf?.value?.update()
      }
    )
  })
</script>
