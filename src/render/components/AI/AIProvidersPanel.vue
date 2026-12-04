<template>
  <div class="providers-panel">
    <div class="providers-panel__presets">
      <span>快速添加：</span>
      <el-button
        v-for="preset in AI_PROVIDER_PRESETS"
        :key="preset.id"
        size="small"
        round
        @click="usePreset(preset)"
      >
        {{ preset.name }}
      </el-button>
    </div>

    <div v-if="AISetup.providers.length" class="provider-list">
      <div v-for="item in AISetup.providers" :key="item.id" class="provider-row">
        <div class="provider-row__main">
          <div class="provider-row__name">{{ item.name }}</div>
          <div class="provider-row__meta">{{ item.model }} · {{ item.baseUrl }}</div>
        </div>
        <el-button link @click="edit(item)">编辑</el-button>
        <el-button link type="danger" @click="remove(item)">删除</el-button>
      </div>
    </div>
    <el-empty v-else :image-size="56" description="尚未添加云端服务商" />

    <div class="provider-form">
      <div class="provider-form__title">{{ editing ? '编辑服务商' : '新增服务商' }}</div>
      <el-form label-position="top">
        <div class="provider-form__grid">
          <el-form-item label="名称" required>
            <el-input v-model="draft.name" placeholder="例如 DeepSeek" maxlength="40" />
          </el-form-item>
          <el-form-item label="模型" required>
            <el-input v-model="draft.model" placeholder="例如 deepseek-chat" />
          </el-form-item>
        </div>
        <el-form-item label="Base URL" required>
          <el-input v-model="draft.baseUrl" placeholder="https://api.deepseek.com/v1" />
        </el-form-item>
        <el-form-item label="API Key">
          <el-input
            v-model="draft.apiKey"
            type="password"
            show-password
            placeholder="sk-...（本地服务可留空）"
          />
        </el-form-item>
      </el-form>
      <div class="provider-form__actions">
        <el-button v-if="editing" @click="resetDraft">取消编辑</el-button>
        <el-button type="primary" :disabled="!canSave" @click="save">
          {{ editing ? '保存修改' : '添加服务商' }}
        </el-button>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
  import { computed, reactive, ref } from 'vue'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import { uuid } from '@/util/Index'
  import { AISetup } from '@/components/AI/setup'
  import { AI_PROVIDER_PRESETS, type AIProviderConfig, type AIProviderPreset } from './providers'

  const editing = ref(false)
  const draft = reactive<AIProviderConfig>({
    id: '',
    name: '',
    baseUrl: '',
    apiKey: '',
    model: ''
  })

  const canSave = computed(
    () => !!draft.name.trim() && !!draft.baseUrl.trim() && !!draft.model.trim()
  )

  const resetDraft = () => {
    editing.value = false
    Object.assign(draft, { id: '', name: '', baseUrl: '', apiKey: '', model: '' })
  }

  const usePreset = (preset: AIProviderPreset) => {
    editing.value = false
    Object.assign(draft, {
      id: '',
      name: preset.name,
      baseUrl: preset.baseUrl,
      apiKey: '',
      model: preset.model
    })
  }

  const edit = (item: AIProviderConfig) => {
    editing.value = true
    Object.assign(draft, { ...item })
  }

  const syncChats = (config: AIProviderConfig) => {
    AISetup.modelChatList.forEach((chat: any) => {
      if (chat?.kind === 'provider' && chat.providerId === config.id) {
        chat.baseUrl = config.baseUrl
        chat.apiKey = config.apiKey
        chat.model = config.model
        chat.providerName = config.name
      }
    })
  }

  const save = () => {
    if (!canSave.value) return
    const config: AIProviderConfig = {
      id: draft.id || uuid(),
      name: draft.name.trim(),
      baseUrl: draft.baseUrl.trim().replace(/\/+$/, ''),
      apiKey: draft.apiKey.trim(),
      model: draft.model.trim()
    }
    const index = AISetup.providers.findIndex((item) => item.id === config.id)
    if (index >= 0) AISetup.providers.splice(index, 1, config)
    else AISetup.providers.push(config)
    syncChats(config)
    AISetup.save()
    ElMessage.success('已保存')
    resetDraft()
  }

  const remove = async (item: AIProviderConfig) => {
    try {
      await ElMessageBox.confirm(`确定删除服务商「${item.name}」？`, '提示', {
        confirmButtonText: '删除',
        cancelButtonText: '取消',
        type: 'warning'
      })
    } catch {
      return
    }
    const index = AISetup.providers.findIndex((entry) => entry.id === item.id)
    if (index >= 0) AISetup.providers.splice(index, 1)
    AISetup.save()
  }
</script>

<style lang="scss" scoped>
  .providers-panel {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .providers-panel__presets {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    font-size: 12px;
    color: var(--sb-text-2);
  }

  .provider-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-height: 220px;
    overflow: auto;
  }

  .provider-row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    border: 1px solid var(--sb-border);
    border-radius: 8px;
    background: var(--sb-card);
  }

  .provider-row__main {
    flex: 1;
    min-width: 0;
  }

  .provider-row__name {
    font-size: 13px;
    font-weight: 500;
    color: var(--sb-text);
  }

  .provider-row__meta {
    font-size: 11px;
    color: var(--sb-text-3);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .provider-form {
    border: 1px solid var(--sb-border);
    border-radius: 12px;
    padding: 14px 16px;
    background: var(--sb-bg);
  }

  .provider-form__title {
    font-size: 13px;
    font-weight: 600;
    margin-bottom: 10px;
    color: var(--sb-text);
  }

  .provider-form__grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0 14px;
  }

  .provider-form__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
</style>
