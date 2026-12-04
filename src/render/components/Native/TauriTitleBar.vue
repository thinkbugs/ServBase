<template>
  <div class="sb-titlebar" data-tauri-drag-region>
    <div class="sb-titlebar__brand" data-tauri-drag-region>
      <img class="sb-titlebar__mark" :src="logoUrl" alt="ServBase" />
      <span class="sb-titlebar__title">ServBase</span>
    </div>
    <div class="sb-titlebar__drag" data-tauri-drag-region></div>
    <div class="sb-titlebar__actions">
      <button class="sb-titlebar__btn" title="最小化" @click.stop="minimize">
        <svg width="10" height="10" viewBox="0 0 10 10"><path d="M2 5h6" stroke="currentColor" stroke-width="1" /></svg>
      </button>
      <button class="sb-titlebar__btn" title="最大化" @click.stop="toggleMaximize">
        <svg width="10" height="10" viewBox="0 0 10 10">
          <rect x="2.2" y="2.2" width="5.6" height="5.6" stroke="currentColor" stroke-width="1" fill="none" />
        </svg>
      </button>
      <button class="sb-titlebar__btn sb-titlebar__btn--close" title="关闭" @click.stop="close">
        <svg width="10" height="10" viewBox="0 0 10 10">
          <path d="M2.4 2.4l5.2 5.2M7.6 2.4L2.4 7.6" stroke="currentColor" stroke-width="1" />
        </svg>
      </button>
    </div>
  </div>
</template>

<script lang="ts" setup>
  import { invokeTauri } from '@/tauri/bridge'
  import logoUrl from '@/assets/servbase.png'

  const minimize = () => void invokeTauri('window_minimize')
  const toggleMaximize = () => void invokeTauri('window_toggle_maximize')
  const close = () => void invokeTauri('window_close')
</script>

<style lang="scss">
  html.tauri-shell #container {
    height: calc(100vh - 32px) !important;
    margin-top: 32px;
  }

  .sb-titlebar {
    position: fixed;
    inset: 0 0 auto 0;
    height: 32px;
    display: flex;
    align-items: center;
    background: #f5f5f5;
    border-bottom: 1px solid #e6e6e6;
    color: #4a4a4a;
    z-index: 6000;
    user-select: none;
    -webkit-user-select: none;

    .sb-titlebar__brand {
      display: flex;
      align-items: center;
      gap: 8px;
      padding-left: 12px;
      flex-shrink: 0;
    }

    .sb-titlebar__mark {
      width: 16px;
      height: 16px;
      display: block;
      border-radius: 5px;
    }

    .sb-titlebar__title {
      font-size: 12px;
      letter-spacing: 0.2px;
    }

    .sb-titlebar__drag {
      flex: 1;
      height: 100%;
    }

    .sb-titlebar__actions {
      display: flex;
      height: 100%;
    }

    .sb-titlebar__btn {
      width: 46px;
      height: 100%;
      border: 0;
      background: transparent;
      color: #4a4a4a;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: default;
      transition: background-color 0.12s ease;

      &:hover {
        background: #e2e2e2;
      }

      &--close:hover {
        background: #e81123;
        color: #fff;
      }
    }
  }

  html.dark {
    .sb-titlebar {
      background: #1f1f1f;
      border-bottom-color: #2c2c2c;
      color: #c9c9c9;

      .sb-titlebar__btn {
        color: #c9c9c9;

        &:hover {
          background: #333;
        }

        &--close:hover {
          background: #e81123;
          color: #fff;
        }
      }
    }
  }
</style>
