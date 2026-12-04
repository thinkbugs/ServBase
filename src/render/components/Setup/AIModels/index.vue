<template>
  <el-scrollbar>
    <div class="ai-models-page">
      <div class="plant-title">本地模型（Ollama）</div>
      <div class="main">
        <el-form label-position="top">
          <div class="local-grid">
            <el-form-item label="服务地址" required>
              <el-input v-model="local.url" placeholder="http://127.0.0.1:11434">
                <template #append>
                  <el-button @click="resetLocal">重置</el-button>
                </template>
              </el-input>
            </el-form-item>
            <el-form-item label="模型">
              <div class="model-row">
                <el-select
                  v-model="local.model"
                  filterable
                  allow-create
                  default-first-option
                  placeholder="选择或输入模型"
                  class="w-full"
                >
                  <el-option v-for="model in models" :key="model" :label="model" :value="model" />
                </el-select>
                <el-button :loading="fetching" @click="fetchModels">刷新</el-button>
              </div>
            </el-form-item>
          </div>
          <div v-if="error" class="local-error">{{ error }}</div>
          <div class="local-actions">
            <el-button type="primary" :disabled="!local.url.trim()" @click="saveLocal">
              保存本地模型配置
            </el-button>
          </div>
        </el-form>
      </div>

      <div class="plant-title">云端模型服务商</div>
      <div class="main">
        <AIProvidersPanel />
      </div>
    </div>
  </el-scrollbar>
</template>

<script lang="ts" setup>
  import { onMounted, reactive, ref } from 'vue'
  import { ElMessage } from 'element-plus'
  import IPC from '@/util/IPC'
  import { AISetup } from '@/components/AI/setup'
  import AIProvidersPanel from '@/components/AI/AIProvidersPanel.vue'

  const local = reactive({
    url: AISetup.ollamaServer.url || 'http://127.0.0.1:11434',
    model: AISetup.ollamaServer.model || ''
  })
  const models = ref<string[]>([])
  const fetching = ref(false)
  const error = ref('')

  const resetLocal = () => {
    local.url = 'http://127.0.0.1:11434'
    local.model = ''
    models.value = []
    error.value = ''
    fetchModels()
  }

  const fetchModels = () => {
    if (!local.url.trim()) return
    fetching.value = true
    error.value = ''
    IPC.send('app-fork:ollama', 'models', {
      url: `${local.url.replace(/\/+$/, '')}/api/tags`,
      headers: { 'Content-Type': 'application/json' },
      method: 'get'
    }).then((key: string, res: any) => {
      IPC.off(key)
      fetching.value = false
      if (res?.code === 0) {
        const list: any[] = res?.data?.models ?? []
        models.value = list.map((item) => item.name)
        if (!local.model && models.value.length) local.model = models.value[0]
      } else if (res?.code === 1) {
        error.value = res?.msg ?? '无法连接本地模型服务'
      }
    })
  }

  const saveLocal = () => {
    AISetup.ollamaServer.url = local.url.trim().replace(/\/+$/, '')
    AISetup.ollamaServer.model = local.model.trim()
    AISetup.save()
    ElMessage.success('已保存')
  }

  onMounted(fetchModels)
</script>

<style lang="scss" scoped>
  .ai-models-page {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .local-grid {
    display: grid;
    grid-template-columns: 1.2fr 1fr;
    gap: 0 16px;
  }

  .model-row {
    display: flex;
    gap: 8px;
    width: 100%;
  }

  .local-error {
    font-size: 12px;
    color: var(--sb-danger);
    margin: -6px 0 10px;
  }

  .local-actions {
    display: flex;
    justify-content: flex-end;
  }

  @media (max-width: 1100px) {
    .local-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
