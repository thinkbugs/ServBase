<template>
  <div class="site-detail">
    <header class="site-detail__head">
      <div class="site-detail__title">
        <h2>{{ form.projectName || form.name || '新站点' }}</h2>
        <span class="site-detail__badge" :class="{ ssl: form.useSSL }">
          {{ form.useSSL ? 'HTTPS' : 'HTTP' }}
        </span>
      </div>
      <div class="site-detail__actions">
        <button class="icon-btn" title="打开站点" @click="openSite">
          <yb-icon :svg="import('@/svg/eye.svg?raw')" width="16" height="16" />
        </button>
        <button class="icon-btn" title="打开目录" @click="openDir">
          <yb-icon :svg="import('@/svg/folder.svg?raw')" width="16" height="16" />
        </button>
        <button class="icon-btn" title="高级设置" @click="openAdvanced">
          <yb-icon :svg="import('@/svg/config.svg?raw')" width="16" height="16" />
        </button>
      </div>
    </header>

    <el-scrollbar class="site-detail__scroll">
      <div class="form">
        <div class="form__row">
          <div class="field">
            <label>名字</label>
            <el-input v-model="form.projectName" placeholder="用于展示的站点名称" />
          </div>
        </div>

        <div class="form__row">
          <div class="field">
            <label>域名</label>
            <el-input v-model="form.name" placeholder="例如 tingxin.to" />
          </div>
        </div>

        <div class="form__row form__row--3">
          <div class="field">
            <label>Web 协议</label>
            <el-select v-model="protocol">
              <el-option label="HTTP & HTTPS" value="https-auto" />
              <el-option label="仅 HTTP" value="http" />
              <el-option label="HTTPS（自定义证书）" value="https-custom" />
            </el-select>
          </div>
          <div class="field field--switch">
            <label>自定义端口</label>
            <el-switch v-model="customPorts" />
          </div>
          <div class="field">
            <label>HTTP 端口</label>
            <el-input
              :model-value="String(form.port.nginx)"
              :disabled="!customPorts"
              @update:model-value="(value) => setPort('nginx', value)"
            />
          </div>
          <div class="field">
            <label>HTTPS 端口</label>
            <el-input
              :model-value="String(form.port.nginx_ssl)"
              :disabled="!customPorts"
              @update:model-value="(value) => setPort('nginx_ssl', value)"
            />
          </div>
        </div>

        <div v-if="protocol === 'https-custom'" class="form__row form__row--2">
          <div class="field">
            <label>SSL 证书</label>
            <div class="path-input">
              <el-input v-model="form.ssl.cert" placeholder="crt / pem 路径" />
              <button class="icon-btn" @click="pickCert('cert')">
                <yb-icon :svg="import('@/svg/folder.svg?raw')" width="14" height="14" />
              </button>
            </div>
          </div>
          <div class="field">
            <label>SSL 私钥</label>
            <div class="path-input">
              <el-input v-model="form.ssl.key" placeholder="key 路径" />
              <button class="icon-btn" @click="pickCert('key')">
                <yb-icon :svg="import('@/svg/folder.svg?raw')" width="14" height="14" />
              </button>
            </div>
          </div>
        </div>

        <div class="form__row form__row--3">
          <div class="field">
            <label>网站类型</label>
            <el-select v-model="form.type">
              <el-option v-for="item in TYPE_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
            </el-select>
          </div>
          <div v-if="form.type === 'php'" class="field">
            <label>PHP 版本</label>
            <el-select v-model="form.phpVersion" placeholder="未选择" clearable>
              <el-option
                v-for="item in phpVersions"
                :key="item.num"
                :label="`PHP ${item.version}`"
                :value="item.num"
              />
            </el-select>
          </div>
        </div>

        <div class="form__row">
          <div class="field">
            <label>网站根目录</label>
            <div class="path-input">
              <el-input v-model="form.root" placeholder="站点根目录" />
              <button class="icon-btn" @click="pickRoot">
                <yb-icon :svg="import('@/svg/folder.svg?raw')" width="14" height="14" />
              </button>
            </div>
          </div>
        </div>

        <div class="form__row">
          <div class="field">
            <label>Rewrite 规则</label>
            <el-input
              v-model="form.nginx.rewrite"
              type="textarea"
              :rows="4"
              placeholder="Nginx rewrite / location 片段"
            />
          </div>
        </div>
      </div>
    </el-scrollbar>

    <footer class="site-detail__footer">
      <el-button v-if="!isNew" text type="danger" @click="removeSite">删除站点</el-button>
      <div class="spacer"></div>
      <el-button @click="reset">清除</el-button>
      <el-button type="primary" :loading="saving" @click="save">保存</el-button>
    </footer>
  </div>
</template>

<script lang="ts" setup>
  import { computed, onMounted, ref, watch } from 'vue'
  import { ElMessageBox } from 'element-plus'
  import type { AppHost } from '@shared/app'
  import IPC from '@/util/IPC'
  import { AsyncComponentShow } from '@/util/AsyncComponent'
  import { MessageError, MessageSuccess } from '@/util/Element'
  import { dialog, shell } from '@/util/NodeFn'
  import { handleHost } from '@/util/Host'
  import { selectSite, clearSelection } from './siteSelection'

  const props = defineProps<{ host: AppHost; isNew: boolean }>()

  const TYPE_OPTIONS = [
    { label: 'PHP', value: 'php' },
    { label: 'Node.js', value: 'node' },
    { label: 'Go', value: 'go' },
    { label: 'Python', value: 'python' },
    { label: 'Java', value: 'java' },
    { label: 'Tomcat', value: 'tomcat' }
  ]

  const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value))
  const prepare = (value: AppHost): AppHost => {
    const next = clone(value)
    if (!next.projectName) next.projectName = next.name
    return next
  }
  const form = ref<AppHost>(prepare(props.host))
  const original = ref<AppHost>(clone(props.host))
  const phpVersions = ref<Array<{ num: number; version: string }>>([])
  const saving = ref(false)

  watch(
    () => props.host,
    (value) => {
      form.value = prepare(value)
      original.value = clone(value)
    },
    { immediate: true }
  )

  const protocol = computed({
    get() {
      if (!form.value.useSSL) return 'http'
      return form.value.autoSSL ? 'https-auto' : 'https-custom'
    },
    set(value: string) {
      if (value === 'http') {
        form.value.useSSL = false
        form.value.autoSSL = false
      } else if (value === 'https-auto') {
        form.value.useSSL = true
        form.value.autoSSL = true
      } else {
        form.value.useSSL = true
        form.value.autoSSL = false
      }
    }
  })

  const customPorts = computed({
    get() {
      return form.value.port.nginx !== 80 || form.value.port.nginx_ssl !== 443
    },
    set(value: boolean) {
      if (!value) {
        form.value.port.nginx = 80
        form.value.port.nginx_ssl = 443
      }
    }
  })

  const setPort = (key: 'nginx' | 'nginx_ssl', value: string) => {
    const port = Number.parseInt(value, 10)
    form.value.port[key] = Number.isFinite(port) ? port : key === 'nginx' ? 80 : 443
  }

  const siteUrl = () => {
    const ssl = form.value.useSSL === true
    const port = ssl ? form.value.port.nginx_ssl : form.value.port.nginx
    const suffix = port && port !== (ssl ? 443 : 80) ? `:${port}` : ''
    return `${ssl ? 'https' : 'http'}://${form.value.name}${suffix}`
  }

  const openSite = () => void shell.openExternal(siteUrl())
  const openDir = () => {
    if (form.value.root) void shell.openPath(form.value.root)
  }

  const openAdvanced = () => {
    import('./Edit.vue').then((res) => {
      AsyncComponentShow(res.default, { isEdit: !props.isNew, edit: form.value }).then((result) => {
        if (result) {
          reset()
        }
      })
    })
  }

  const pickRoot = () => {
    dialog
      .showOpenDialog({ properties: ['openDirectory', 'showHiddenFiles'] })
      .then(({ canceled, filePaths }: any) => {
        if (!canceled && filePaths?.[0]) form.value.root = filePaths[0]
      })
  }

  const pickCert = (type: 'cert' | 'key') => {
    dialog
      .showOpenDialog({
        properties: ['openFile', 'showHiddenFiles'],
        filters: [
          { name: type === 'cert' ? 'Certificate' : 'Private Key', extensions: ['pem', 'crt', 'cer', 'key'] }
        ]
      })
      .then(({ canceled, filePaths }: any) => {
        if (!canceled && filePaths?.[0]) form.value.ssl[type] = filePaths[0]
      })
  }

  const validate = () => {
    if (!form.value.name?.trim()) {
      MessageError('请填写域名')
      return false
    }
    let hostname = ''
    try {
      hostname = new URL(
        form.value.name.includes('http') ? form.value.name : `https://${form.value.name}`
      ).hostname
    } catch {
      MessageError('域名格式不正确')
      return false
    }
    if (!hostname) {
      MessageError('域名格式不正确')
      return false
    }
    form.value.name = hostname
    if (!form.value.root?.trim()) {
      MessageError('请选择网站根目录')
      return false
    }
    if (form.value.useSSL && !form.value.autoSSL) {
      if (!form.value.ssl.cert || !form.value.ssl.key) {
        MessageError('请选择 SSL 证书与私钥')
        return false
      }
    }
    return true
  }

  const save = async () => {
    if (saving.value || !validate()) return
    saving.value = true
    try {
      const data = clone(form.value)
      const result = await handleHost(
        data,
        props.isNew ? 'add' : 'edit',
        props.isNew ? ({} as AppHost) : original.value,
        false
      )
      if (result !== false) {
        if (props.isNew) {
          const { AppStore } = await import('@/store/app')
          const created = (AppStore().hosts as AppHost[]).find((item) => item.name === data.name)
          selectSite(created?.id ?? null)
        } else {
          selectSite(data.id)
        }
        MessageSuccess('已保存')
      }
    } catch (error) {
      MessageError(`${error instanceof Error ? error.message : error}`)
    } finally {
      saving.value = false
    }
  }

  const reset = () => {
    form.value = clone(original.value)
  }

  const removeSite = async () => {
    try {
      await ElMessageBox.confirm(
        `确定删除站点「${form.value.projectName || form.value.name}」？`,
        '提示',
        { confirmButtonText: '删除', cancelButtonText: '取消', type: 'warning' }
      )
    } catch {
      return
    }
    const result = await handleHost(form.value, 'del', form.value, false)
    if (result !== false) {
      clearSelection()
    }
  }

  const request = <T,>(command: string, ...args: any[]) =>
    new Promise<T>((resolve, reject) => {
      IPC.send(command, ...args).then((key: string, res: any) => {
        IPC.off(key)
        if (res?.code === 0) resolve(res.data as T)
        else reject(new Error(res?.msg || command))
      })
    })

  onMounted(async () => {
    try {
      const data = await request<Record<string, Array<{ num?: number; version?: string }>>>(
        'app-fork:version',
        'allInstalledVersions',
        ['php']
      )
      phpVersions.value = (data?.php ?? [])
        .filter((item) => typeof item.num === 'number' && item.version)
        .map((item) => ({ num: item.num as number, version: String(item.version).split('.').slice(0, 2).join('.') }))
      if (props.isNew && !form.value.phpVersion && phpVersions.value.length) {
        form.value.phpVersion = phpVersions.value[0].num
      }
    } catch (error) {
      console.warn('[sites] php versions load failed', error)
    }
  })
</script>

<style lang="scss" scoped>
  .site-detail {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-width: 0;
    background: var(--sb-card);
    color: var(--sb-text);
  }

  .site-detail__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 24px 10px;
  }

  .site-detail__title {
    display: flex;
    align-items: center;
    gap: 10px;

    h2 {
      margin: 0;
      font-size: 18px;
      font-weight: 600;
    }
  }

  .site-detail__badge {
    font-size: 11px;
    padding: 1px 8px;
    border-radius: 999px;
    background: var(--sb-bg);
    color: var(--sb-text-2);

    &.ssl {
      background: var(--sb-accent-weak);
      color: var(--sb-accent);
    }
  }

  .site-detail__actions {
    display: flex;
    gap: 4px;
  }

  .site-detail__scroll {
    flex: 1;
    overflow: hidden;
  }

  .form {
    padding: 4px 24px 20px;
  }

  .form__row {
    display: grid;
    grid-template-columns: 1fr;
    gap: 16px;
    margin-bottom: 16px;

    &--2 {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    &--3 {
      grid-template-columns: 1.2fr 0.6fr 0.7fr 0.7fr;
    }
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;

    label {
      font-size: 12px;
      font-weight: 500;
      color: var(--sb-text);
    }

    &--switch {
      align-items: flex-start;
    }

    :deep(.el-input__wrapper),
    :deep(.el-select__wrapper),
    :deep(.el-textarea__inner) {
      background: var(--sb-bg);
      box-shadow: none;
      border: 1px solid transparent;
      border-radius: 8px;
      min-height: 36px;

      &:hover {
        border-color: var(--sb-border);
      }

      &.is-focus {
        border-color: var(--sb-accent);
      }
    }

    :deep(.el-input__wrapper.is-disabled) {
      background: var(--sb-bg);
      opacity: 0.72;
    }
  }

  .path-input {
    display: flex;
    align-items: center;
    gap: 6px;

    :deep(.el-input) {
      flex: 1;
    }
  }

  .site-detail__footer {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 12px 96px 12px 24px;
    border-top: 1px solid var(--sb-border);

    .spacer {
      flex: 1;
    }
  }

  .icon-btn {
    width: 28px;
    height: 28px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--sb-text-2);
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
</style>
