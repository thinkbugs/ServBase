<template>
  <el-scrollbar>
    <div class="ai-assistant-page">
      <div class="plant-title">默认角色</div>
      <div class="main">
        <el-form label-position="top">
          <el-form-item label="系统提示（新会话默认角色设定）">
            <el-input v-model="draft.defaultPrompt" type="textarea" :rows="8" resize="vertical" />
          </el-form-item>
          <div class="row-actions">
            <span class="hint">角色设定只影响语气与领域侧重，不能绕过工具确认、安全审计与数据诚实规则。</span>
            <el-button link type="primary" @click="draft.defaultPrompt = DEFAULT_ASSISTANT_PROMPT">
              恢复默认
            </el-button>
          </div>
        </el-form>
      </div>

      <div class="plant-title">
        <span>内置技能</span>
        <span class="count">已启用 {{ draft.enabledSkills.length }} / {{ SKILLS.length }}</span>
      </div>
      <div class="main">
        <div class="skill-actions">
          <el-button size="small" @click="enableAll">全部启用</el-button>
          <el-button size="small" @click="draft.enabledSkills = []">全部关闭</el-button>
          <span class="hint">关闭的技能不会出现在索引中，也无法被 load_skill 加载。</span>
        </div>
        <div class="skill-list">
          <div v-for="skill in SKILLS" :key="skill.id" class="skill-row">
            <div class="skill-main">
              <div class="skill-title">{{ skill.title }}</div>
              <div class="skill-when">{{ skill.when }}</div>
            </div>
            <el-switch
              :model-value="draft.enabledSkills.includes(skill.id)"
              @update:model-value="(value: boolean) => toggleSkill(skill.id, value)"
            />
          </div>
        </div>
      </div>

      <div class="plant-title">运行策略</div>
      <div class="main">
        <el-form label-position="top">
          <div class="policy-grid">
            <el-form-item label="单轮最大工具调用次数">
              <el-input-number v-model="draft.maxSteps" :min="4" :max="24" :step="2" />
            </el-form-item>
            <el-form-item label="自动加载技能">
              <el-switch v-model="draft.autoLoadSkills" />
              <span class="inline-hint">开启后，复杂任务会先加载相关技能</span>
            </el-form-item>
            <el-form-item label="在系统提示中展示技能索引">
              <el-switch v-model="draft.injectSkillIndex" />
              <span class="inline-hint">关闭后仅能按需调用 list_skills</span>
            </el-form-item>
            <el-form-item label="写操作确认">
              <el-tag type="success" effect="plain">始终开启</el-tag>
              <span class="inline-hint">启动服务、改文件、跑脚本、迁移数据库都需确认</span>
            </el-form-item>
          </div>
        </el-form>
        <div class="footer-actions">
          <el-button @click="reset">重置全部</el-button>
          <el-button type="primary" @click="save">保存设置</el-button>
        </div>
      </div>
    </div>
  </el-scrollbar>
</template>

<script lang="ts" setup>
  import { onMounted, reactive } from 'vue'
  import { ElMessage } from 'element-plus'
  import { SKILLS } from '@/components/AI/agent/skills'
  import {
    assistantConfig,
    DEFAULT_ASSISTANT_PROMPT,
    resetAssistantConfig,
    saveAssistantConfig
  } from '@/components/AI/assistantConfig'

  const snapshot = () => JSON.parse(JSON.stringify(assistantConfig))
  const draft = reactive(snapshot())

  const toggleSkill = (id: string, value: boolean) => {
    const index = draft.enabledSkills.indexOf(id)
    if (value && index < 0) draft.enabledSkills.push(id)
    if (!value && index >= 0) draft.enabledSkills.splice(index, 1)
  }

  const enableAll = () => {
    draft.enabledSkills = SKILLS.map((item) => item.id)
  }

  const save = () => {
    if (!draft.defaultPrompt.trim()) {
      ElMessage.warning('默认角色不能为空')
      return
    }
    Object.assign(assistantConfig, {
      defaultPrompt: draft.defaultPrompt.trim(),
      enabledSkills: [...draft.enabledSkills],
      autoLoadSkills: draft.autoLoadSkills,
      injectSkillIndex: draft.injectSkillIndex,
      maxSteps: draft.maxSteps
    })
    saveAssistantConfig()
    ElMessage.success('AI 助手设置已保存，新会话生效')
  }

  const reset = () => {
    resetAssistantConfig()
    Object.assign(draft, snapshot())
    ElMessage.success('已重置为默认设置')
  }

  onMounted(() => {
    Object.assign(draft, snapshot())
  })
</script>

<style lang="scss" scoped>
  .ai-assistant-page {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .plant-title {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .count {
    font-size: 12px;
    font-weight: 400;
    color: var(--el-text-color-secondary);
  }

  .row-actions,
  .skill-actions,
  .footer-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-top: 4px;
  }

  .footer-actions {
    justify-content: flex-end;
    margin-top: 16px;
  }

  .hint {
    font-size: 12px;
    line-height: 1.6;
    color: var(--el-text-color-secondary);
  }

  .skill-list {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;
    overflow: hidden;
  }

  .skill-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 12px 14px;
    border-bottom: 1px solid var(--el-border-color-lighter);
  }

  .skill-row:last-child {
    border-bottom: none;
  }

  .skill-main {
    min-width: 0;
  }

  .skill-title {
    font-size: 13px;
    font-weight: 600;
  }

  .skill-when {
    margin-top: 2px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .policy-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 4px 24px;
  }

  .inline-hint {
    margin-left: 8px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  @media (max-width: 900px) {
    .policy-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
