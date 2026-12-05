<template>
  <div class="agent-tool-status">
    <span class="agent-tool-status__dot"></span>
    <span>{{ item.agent?.summary || item.content }}</span>
  </div>
</template>

<script lang="ts" setup>
  defineProps<{ item: any }>()
</script>

<style scoped>
  .agent-tool-status {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    margin-top: 6px;
    padding: 4px 9px;
    border-radius: 6px;
    background: var(--sb-bg);
    border: 1px solid var(--sb-border);
    font-size: 11px;
    color: var(--sb-text-3);
  }

  .agent-tool-status__dot {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--sb-accent);
  }
</style>
