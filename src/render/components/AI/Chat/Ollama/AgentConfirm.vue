<template>
  <div class="agent-confirm">
    <div class="agent-confirm__head">
      <span>需要确认的环境操作</span>
      <span class="agent-confirm__state" :class="`is-${status}`">{{ stateText }}</span>
    </div>
    <ul class="agent-confirm__list">
      <li v-for="(tool, index) in tools" :key="index">
        <span class="agent-confirm__dot"></span>{{ tool.summary }}
      </li>
    </ul>
    <div v-if="status === 'pending'" class="agent-confirm__actions">
      <el-button size="small" @click="answer(false)">取消</el-button>
      <el-button size="small" type="primary" @click="answer(true)">允许执行</el-button>
    </div>
  </div>
</template>

<script lang="ts" setup>
  import { computed, ref } from 'vue'
  import { confirmAgent } from '@/components/AI/agent/runtime'

  const props = defineProps<{ item: any }>()
  const answered = ref(false)
  const status = computed(() => props.item?.agent?.status ?? 'pending')
  const tools = computed(() => props.item?.agent?.items ?? [])
  const stateText = computed(() => {
    if (status.value === 'pending') return '待确认'
    if (status.value === 'approved') return '执行中'
    if (status.value === 'done') return '已完成'
    return '已取消'
  })
  const answer = (approved: boolean) => {
    if (answered.value) return
    answered.value = true
    props.item.agent.status = approved ? 'approved' : 'rejected'
    confirmAgent(props.item.agent.runtimeId, approved)
  }
</script>

<style scoped>
  .agent-confirm {
    margin-top: 10px;
    border: 1px solid var(--sb-border);
    border-radius: 12px;
    overflow: hidden;
    background: var(--sb-card);
  }

  .agent-confirm__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 12px;
    font-size: 12.5px;
    font-weight: 600;
    color: var(--sb-text);
    border-bottom: 1px solid var(--sb-border);
  }

  .agent-confirm__state {
    font-size: 11px;
    font-weight: 500;
    color: var(--sb-text-3);
  }

  .agent-confirm__state.is-approved {
    color: #2f6bff;
  }

  .agent-confirm__state.is-done {
    color: #07c160;
  }

  .agent-confirm__list {
    margin: 0;
    padding: 8px 12px;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .agent-confirm__list li {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    font-size: 12px;
    line-height: 1.6;
    color: var(--sb-text-2);
  }

  .agent-confirm__dot {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--sb-accent);
    margin-top: 7px;
    flex-shrink: 0;
  }

  .agent-confirm__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    padding: 10px 12px;
    background: var(--sb-bg);
    border-top: 1px solid var(--sb-border);
  }
</style>
