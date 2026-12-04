# ServBase

ServBase 是一款本地全栈开发环境管理工具：一键安装与启停 Web 服务器、语言运行时、数据库、缓存、搜索等组件，并通过站点、启动组和插件市场把本地环境组织成可复用的工作区。

- 桌面端：Tauri 2（Rust + WebView2），不再依赖 Electron
- 界面：Vue 3 + Element Plus 三栏工作台，交互与细节参考微信 PC 端，信息架构参考 ServBay
- 后端：复用 FlyEnv 的 Node 服务层，以 sidecar 进程运行，服务生命周期、下载安装与 PTY 均由 Node 承担
- 平台：Windows（当前主要目标），macOS / Linux 构建目标保留

## 功能

- **服务管理**：Nginx / Apache / Caddy、PHP / Node.js / Python / Java / Go、MySQL / MariaDB / PostgreSQL / MongoDB / Redis / Memcached 等
- **站点**：域名、端口、Web 协议、运行时与根目录集中配置，自动维护 hosts
- **启动组**：把常用服务组合成一键启动的工作区
- **插件市场**：官方与第三方插件源，插件可提供新的服务模块与界面入口
- **AI 助手**：内置快捷配置，可接入 DeepSeek、Kimi、通义千问、OpenAI 及任意 OpenAI 兼容服务，也支持本地 Ollama
- **桌面体验**：无边框标题栏、托盘状态、深浅色主题、窗口位置记忆
- **更新**：检查 GitHub Releases（`thinkbugs/ServBase`），有新版本时跳转下载

## 架构

```
Tauri shell (Rust)
├── WebView2 renderer (Vue 3 + Pinia + Element Plus)
├── Node sidecar (CJS)  — 配置、服务管理、下载安装、PTY、插件
│   └── fork process (ESM) — 各服务模块的实际执行
└── Go helper (Windows) — 需要管理员权限的系统操作
```

- `src-tauri/`：Tauri 2 壳、窗口 / 托盘 / 单实例 / NDJSON 桥
- `sidecar/`：Node sidecar 入口与 Electron API 兼容层
- `src/render/`：界面；`src/render/tauri/` 为 WebView 侧的 IPC 桥
- `src/main/`、`src/fork/`、`src/shared/`：沿用并扩展自 FlyEnv 的主进程与 fork 运行时
- 数据目录：Windows 下为 `C:\ProgramData\ServBase`

## 开发

要求：Node.js 20+、Yarn 1.x、Rust stable，Windows 需 WebView2 与 Visual Studio Build Tools。

```bash
yarn install

# 构建 sidecar / fork / 语言资源
node scripts/build-sidecar.mjs
node node_modules/tsx/dist/cli.mjs scripts/build-fork.ts
node node_modules/tsx/dist/cli.mjs scripts/build-lang.ts

# 启动 Vite（终端 1）
node node_modules/tsx/dist/cli.mjs scripts/tauri-vite.ts

# 启动 Tauri（终端 2）
node node_modules/@tauri-apps/cli/tauri.js dev
```

调试 WebView：启动前设置 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222`。

## 构建安装包

```bash
node node_modules/@tauri-apps/cli/tauri.js build
```

安装包由 Tauri NSIS 生成。发布时把安装包上传到 GitHub Releases，应用的“检查更新”会读取同一仓库的最新 Release。

## 许可证

BSD 3-Clause。ServBase 基于 [FlyEnv](https://github.com/xpf0000/FlyEnv) 重构，遵循其 BSD 3-Clause 许可证，感谢原作者与社区。
