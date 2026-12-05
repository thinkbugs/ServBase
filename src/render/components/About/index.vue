<template>
  <div class="about-page">
    <section class="about-hero">
      <button class="about-hero__mark" title="ServBase" @click="onIconClick">
        <img :src="logoUrl" alt="ServBase" />
      </button>
      <div class="about-hero__main">
        <div class="about-hero__title">
          <h1>ServBase</h1>
          <span class="about-hero__version">v{{ version }}</span>
        </div>
        <p class="about-hero__desc">本地全栈开发环境管理 · Tauri 重构版</p>
        <div class="about-hero__tags">
          <span>Tauri 2</span>
          <span>Rust</span>
          <span>Vue 3</span>
          <span>Node sidecar</span>
          <span>WebView2</span>
        </div>
      </div>
      <div class="about-hero__actions">
        <el-button @click="checkUpdate">{{ I18nT('update.checkForUpdates') }}</el-button>
        <el-button type="primary" @click="toFeedback">留言反馈</el-button>
      </div>
    </section>

    <div class="about-grid">
      <section class="about-card">
        <h3>项目</h3>
        <div class="about-row">
          <span class="about-row__label">GitHub</span>
          <a class="about-row__link" href="javascript:" @click="openExternal($event, GITHUB_URL)">
            {{ GITHUB_URL }}
          </a>
        </div>
        <div class="about-row">
          <span class="about-row__label">许可证</span>
          <span class="about-row__value">BSD 3-Clause</span>
        </div>
        <div class="about-row">
          <span class="about-row__label">上游项目</span>
          <a class="about-row__link" href="javascript:" @click="openExternal($event, UPSTREAM_URL)">
            FlyEnv（BSD 3-Clause）
          </a>
        </div>
        <div class="about-row">
          <span class="about-row__label">数据目录</span>
          <span class="about-row__value about-row__value--path">{{ baseDir }}</span>
          <el-button link class="about-row__action" @click="openBaseDir">打开</el-button>
        </div>
      </section>

      <section class="about-card">
        <h3>技术栈</h3>
        <div class="about-stack">
          <div class="about-stack__item"><strong>Tauri 2</strong><span>桌面壳 / 窗口 / 托盘 / 更新</span></div>
          <div class="about-stack__item"><strong>Rust</strong><span>进程管理 / 系统集成</span></div>
          <div class="about-stack__item"><strong>Vue 3</strong><span>界面与交互</span></div>
          <div class="about-stack__item"><strong>Node sidecar</strong><span>服务生命周期 / 下载安装 / PTY</span></div>
        </div>
      </section>

      <section class="about-card about-card--wide">
        <h3>致谢</h3>
        <p>
          本项目基于
          <a href="javascript:" @click="openExternal($event, UPSTREAM_URL)">FlyEnv</a>
          重构而来，遵循 BSD 3-Clause 许可证，感谢原作者与社区。
        </p>
      </section>
    </div>
  </div>
</template>

<script lang="ts" setup>
  import { onMounted, ref } from 'vue'
  import { AppStore } from '@/store/app'
  import { AsyncComponentShow } from '@/util/AsyncComponent'
  import { app, shell } from '@/util/NodeFn'
  import IPC from '@/util/IPC'
  import { I18nT } from '@lang/index'
  import logoUrl from '@/assets/servbase.png'

  const GITHUB_URL = 'https://github.com/thinkbugs/ServBase'
  const UPSTREAM_URL = 'https://github.com/xpf0000/FlyEnv'

  const appStore = AppStore()
  const version = ref('5.2.2')
  const baseDir = ref('')

  const openExternal = (event: Event, url: string) => {
    event.preventDefault()
    shell.openExternal(url)
  }

  const openBaseDir = () => {
    if (baseDir.value) shell.openPath(baseDir.value)
  }

  const checkUpdate = () => {
    appStore.checkUpdate(false)
  }

  const toFeedback = () => {
    import('@/components/Feedback/index.vue').then((res) => {
      AsyncComponentShow(res.default).then()
    })
  }

  let times = 0
  let timer: any
  const onIconClick = () => {
    clearTimeout(timer)
    times += 1
    if (times === 5) {
      times = 0
      IPC.send('application:open-dev-window').then((key: string) => {
        IPC.off(key)
      })
    }
    timer = setTimeout(() => {
      times = 0
    }, 800)
  }

  onMounted(async () => {
    version.value = (window.Server as any)?.APPVersion || (await app.getVersion()) || '0.1.0'
    baseDir.value = (window.Server as any)?.BaseDir || ''
  })
</script>

<style lang="scss" scoped>
  .about-page {
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding-bottom: 24px;
  }

  .about-hero {
    display: flex;
    align-items: center;
    gap: 18px;
    padding: 22px 24px;
    background: var(--sb-card);
    border: 1px solid var(--sb-border);
    border-radius: 14px;
    box-shadow: var(--sb-shadow);
  }

  .about-hero__mark {
    width: 56px;
    height: 56px;
    flex-shrink: 0;
    padding: 0;
    border: 0;
    border-radius: 16px;
    background: transparent;
    cursor: default;
    overflow: hidden;
    box-shadow: 0 6px 18px rgba(7, 193, 96, 0.28);

    img {
      display: block;
      width: 100%;
      height: 100%;
    }
  }

  .about-hero__main {
    flex: 1;
    min-width: 0;
  }

  .about-hero__title {
    display: flex;
    align-items: baseline;
    gap: 10px;

    h1 {
      margin: 0;
      font-size: 22px;
      font-weight: 700;
      letter-spacing: 0.2px;
      color: var(--sb-text);
    }
  }

  .about-hero__version {
    font-size: 12px;
    color: var(--sb-text-3);
  }

  .about-hero__desc {
    margin: 6px 0 10px;
    font-size: 13px;
    color: var(--sb-text-2);
  }

  .about-hero__tags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;

    span {
      font-size: 11px;
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--sb-bg);
      color: var(--sb-text-2);
    }
  }

  .about-hero__actions {
    display: flex;
    gap: 8px;
    flex-shrink: 0;
  }

  .about-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
  }

  .about-card {
    background: var(--sb-card);
    border: 1px solid var(--sb-border);
    border-radius: 14px;
    padding: 18px 20px;
    box-shadow: var(--sb-shadow);

    h3 {
      margin: 0 0 12px;
      font-size: 13px;
      font-weight: 600;
      color: var(--sb-text);
    }

    p {
      margin: 0 0 8px;
      font-size: 12px;
      line-height: 1.8;
      color: var(--sb-text-2);

      &:last-child {
        margin-bottom: 0;
      }
    }

    a {
      color: var(--sb-accent);
      text-decoration: none;

      &:hover {
        text-decoration: underline;
      }
    }

    &--wide {
      grid-column: 1 / -1;
    }
  }

  .about-row {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 7px 0;
    font-size: 12px;
    border-bottom: 1px dashed var(--sb-border);

    &:last-child {
      border-bottom: none;
    }
  }

  .about-row__label {
    width: 64px;
    flex-shrink: 0;
    color: var(--sb-text-3);
  }

  .about-row__value {
    color: var(--sb-text);
    min-width: 0;

    &--path {
      flex: 1;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }

  .about-row__link {
    flex: 1;
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .about-row__action {
    margin-left: auto;
  }

  .about-stack {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .about-stack__item {
    display: flex;
    align-items: baseline;
    gap: 10px;
    font-size: 12px;

    strong {
      width: 96px;
      flex-shrink: 0;
      color: var(--sb-text);
      font-weight: 600;
    }

    span {
      color: var(--sb-text-2);
    }
  }

  @media (max-width: 1100px) {
    .about-grid {
      grid-template-columns: 1fr;
    }

    .about-hero {
      flex-wrap: wrap;
    }
  }
</style>
