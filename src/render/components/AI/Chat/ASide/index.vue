<template>
  <div
    ref="aside"
    class="pt-[1px] pr-[1px] w-64 flex-shrink-0 h-full overflow-hidden dark:pt-0 dark:pr-0"
  >
    <div class="h-full overflow-hidden bg-white dark:bg-slate-900">
      <el-scrollbar>
        <div class="w-full flex flex-col p-2 pt-4 gap-3">
          <div class="ai-side-top">
            <template v-if="AISetup.tab === 'flyenv'">
              <el-button round type="primary">ServBase</el-button>
            </template>
            <template v-else>
              <el-button round @click.stop="toChat(undefined)">ServBase</el-button>
            </template>
            <el-button link class="ai-side-top__new" title="新对话" @click.stop="startNewChat">
              <yb-icon class="w-5 h-5" :svg="import('@/svg/chat-new.svg?raw')" />
            </el-button>
          </div>

          <div v-if="AISetup.providers.length" class="provider-section">
            <div class="provider-section__list">
              <div
                v-for="provider in AISetup.providers"
                :key="provider.id"
                class="provider-section__item"
                @click.stop="startProviderChat(provider)"
              >
                <span class="name">{{ provider.name }}</span>
                <span class="model">{{ provider.model }}</span>
                <yb-icon
                  class="chat-icon"
                  :svg="import('@/svg/chat-new.svg?raw')"
                  width="14"
                  height="14"
                />
              </div>
            </div>
          </div>
          <div class="px-2 dark:text-[#ffffffb2]">
            <template v-for="citem in AISetup.modelChatList" :key="citem.id">
              <div
                class="p-2 cursor-pointer relative rounded-[12px] overflow-hidden model-chat-list"
                :class="{
                  active: AISetup.tab === citem.id
                }"
                @click.stop="toChat(citem as any)"
              >
                <span class="text-sm">{{ citem.title }}</span>
                <div class="right-hover"></div>
                <div class="right-tool-mask"></div>
                <el-dropdown
                  :teleported="true"
                  trigger="click"
                  class="right-tool"
                  popper-class="app-popper-z-99999"
                >
                  <template #default>
                    <div class="ds-icon" style="font-size: 16px; width: 16px; height: 16px"
                      ><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                        <path
                          fill="currentColor"
                          fill-rule="evenodd"
                          d="M3 12a2 2 0 1 1 4 0 2 2 0 0 1-4 0m7 0a2 2 0 1 1 4 0 2 2 0 0 1-4 0m7 0a2 2 0 1 1 4 0 2 2 0 0 1-4 0"
                          clip-rule="evenodd"
                        ></path></svg
                    ></div>
                  </template>
                  <template #dropdown>
                    <el-dropdown-menu>
                      <el-dropdown-item :icon="Edit" @click.stop="editChat(citem as any)">
                        {{ I18nT('common.action.edit') }}
                      </el-dropdown-item>
                      <el-dropdown-item :icon="CopyDocument" @click.stop="copyChat(citem as any)">
                        {{ I18nT('common.action.copy') }}
                      </el-dropdown-item>
                      <el-dropdown-item
                        :icon="Delete"
                        divided
                        @click.stop="delChat(citem as any)"
                        >{{ I18nT('common.action.delete') }}</el-dropdown-item
                      >
                    </el-dropdown-menu>
                  </template>
                </el-dropdown>
              </div>
            </template>
          </div>
        </div>
      </el-scrollbar>
    </div>
  </div>
</template>
<script lang="ts" setup>
  import { ref } from 'vue'
  import { AISetup, Setup } from '@/components/AI/setup'
  import { CopyDocument, Delete, Edit } from '@element-plus/icons-vue'
  import { I18nT } from '@lang/index'

  const aside = ref<HTMLElement>()

  const {
    toChat,
    delChat,
    copyChat,
    editChat,
    startNewChat,
    startProviderChat
  } = Setup()
</script>
<style lang="scss">
  .app-popper-z-99999 {
    z-index: 99999 !important;
  }
  .model-chat-list {
    --ds-rgb-blue-50: 239 246 255;
    --ds-rgb-blue-100: 219 234 254;
    --dsr-side-bg-rgb: 249, 251, 255;
    --dsr-local-active-bg: rgb(var(--ds-rgb-blue-100));
    --dsr-side-bg: #f9fbff;
    --dsr-side-hover-bg-rgb: 239, 246, 255;
    --dsr-side-hover-bg: rgb(var(--ds-rgb-blue-50));

    .right-hover {
      content: '';
      pointer-events: none;
      border-top-right-radius: 12px;
      border-bottom-right-radius: 12px;
      position: absolute;
      top: 0;
      bottom: 0;
      right: 0;
      background: linear-gradient(
        90deg,
        rgba(var(--dsr-side-bg-rgb), 0) 0%,
        var(--dsr-side-bg) 50%,
        var(--dsr-side-bg) 100%
      );
      width: 24px;
      opacity: 0;
    }

    .right-tool-mask {
      content: '';
      pointer-events: none;
      border-top-right-radius: 12px;
      border-bottom-right-radius: 12px;
      position: absolute;
      top: 0;
      bottom: 0;
      right: 0;
      opacity: 0;
      width: 84px;
    }

    .right-tool {
      opacity: 0;
      z-index: 1;
      --ds-focus-ring-border-radius: 8px;
      border-radius: 8px;
      outline: none;
      justify-content: center;
      align-items: center;
      width: 24px;
      height: 24px;
      display: flex;
      position: absolute;
      top: 50%;
      right: 10px;
      transform: translateY(-50%);

      .ds-icon {
        line-height: 0;
        display: inline-flex;
      }

      &:hover {
        opacity: 1;
        background-color: var(--dsr-side-bg);
      }
    }

    &:not(.active):hover {
      background-color: var(--dsr-side-hover-bg);

      .right-hover {
        opacity: 1;
      }

      .right-tool-mask {
        background: linear-gradient(
          90deg,
          rgba(var(--dsr-side-hover-bg-rgb), 0) 0%,
          var(--dsr-side-hover-bg) 60%,
          var(--dsr-side-hover-bg) 100%
        );
        opacity: 1;
      }

      .right-tool {
        opacity: 1;
      }
    }

    &.active {
      background-color: var(--dsr-local-active-bg);

      .right-tool-mask {
        background: linear-gradient(
          90deg,
          rgba(var(--dsr-side-hover-bg-rgb), 0) 0%,
          var(--dsr-side-hover-bg) 60%,
          var(--dsr-side-hover-bg) 100%
        );
        opacity: 1;
      }

      .right-tool {
        opacity: 1;
      }
    }
  }

  .dark {
    .model-chat-list {
      --ds-rgb-blue-50: 71 85 105;
      --ds-rgb-blue-100: 51 65 85;
      --dsr-side-bg-rgb: 30, 41, 59;
      --dsr-side-bg: rgb(30 41 59 / var(--tw-bg-opacity, 1));
      --dsr-side-hover-bg-rgb: 71, 85, 105;
    }
  }

  .provider-section {
    margin-top: 4px;
    margin-bottom: 8px;
  }

  .provider-section__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 4px 4px 6px;
    font-size: 13px;
    color: var(--sb-text-2);
    border-bottom: 1px solid var(--sb-border);
    margin-bottom: 6px;
  }

  .provider-section__list {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .provider-section__item {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px 10px;
    border-radius: 8px;
    cursor: pointer;
    color: var(--sb-text);
    transition: background 0.12s ease;

    &:hover {
      background: var(--sb-bg);

      .chat-icon {
        color: var(--sb-accent);
      }
    }

    .name {
      font-size: 13px;
      font-weight: 500;
    }

    .model {
      flex: 1;
      min-width: 0;
      font-size: 11px;
      color: var(--sb-text-3);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .chat-icon {
      color: var(--sb-text-3);
      flex-shrink: 0;
    }
  }

  .provider-section__hint {
    font-size: 11px;
    color: var(--sb-text-3);
  }

  .provider-section__empty {
    padding: 6px 6px 2px;
    font-size: 11px;
    color: var(--sb-text-3);
  }

  .ai-side-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 4px 2px;

    .ai-side-top__new {
      color: var(--sb-accent);
    }
  }
</style>
