<div align="center">
  <img src="docs/screenshots/logo.png" width="88" alt="ServBase" />
  <h1>ServBase</h1>
  <p>把本地全栈开发环境装进一个工作台</p>
  <p>
    <a href="https://github.com/thinkbugs/ServBase/releases/latest"><img alt="Release" src="https://img.shields.io/github/v/release/thinkbugs/ServBase?label=release&color=2f6bff" /></a>
    <a href="https://github.com/thinkbugs/ServBase/blob/main/LICENSE"><img alt="License" src="https://img.shields.io/badge/license-BSD%203--Clause-2f6bff" /></a>
    <a href="https://github.com/thinkbugs/ServBase/releases/latest"><img alt="Platform" src="https://img.shields.io/badge/platform-Windows%2010%2F11-2f6bff" /></a>
    <img alt="Tauri" src="https://img.shields.io/badge/Tauri-2-24C8DB" />
  </p>
  <p>
    <a href="https://thinkbugs.github.io/ServBase/">官网</a> ·
    <a href="https://github.com/thinkbugs/ServBase/releases/latest">下载</a> ·
    <a href="https://github.com/thinkbugs/ServBase/issues">问题反馈</a>
  </p>
</div>

![ServBase 仪表盘](docs/screenshots/dashboard.png)

## ServBase 是什么

ServBase 是面向 Windows 的本地全栈开发环境管理器：把 Web 服务器、语言运行时、数据库、缓存与 AI 助手收进同一个桌面工作台，一键安装、统一启停。服务直接运行在本机，不依赖 Docker。

- **原生轻量**：Tauri 2 + Rust + WebView2，安装包内置 Node 运行时与 Go helper，无需预装开发环境
- **三栏工作台**：站点、启动组、模块分区清晰，详情右栏展开；支持深色 / 浅色主题与窗口状态记忆
- **服务与站点**：Nginx / PHP / Node.js / Python / Java / Go、MySQL / PostgreSQL / MongoDB / Redis 等按需安装，多版本并存
- **AI 智能体**：统一会话与模型选择，支持文件/图片、工具调用与写操作确认；可读环境、启停服务、建站/删站、建库/导 SQL、诊断 502
- **多模型**：DeepSeek、Kimi、通义千问、OpenAI 等 OpenAI 兼容服务，以及本地 Ollama 工具调用
- **插件市场**：官方与第三方插件源，持续扩展 Kafka、SQL Server、OpenSearch、llama.cpp 等模块
- **内网穿透**：Cloudflare Tunnel、FRP、Ngrok，支持版本安装、配置文件编辑、一键启停与日志
- **免费开源**：BSD 3-Clause，更新通过 GitHub Releases 分发

## 界面

| 模块与开关 | AI 项目分析 |
| --- | --- |
| ![模块设置](docs/screenshots/modules.png) | ![AI 项目分析](docs/screenshots/ai-project.png) |

## 支持的服务

| 分类 | 模块 |
| --- | --- |
| Web 服务器 | Nginx、Apache、Caddy、FrankenPHP、Http Serve |
| 语言 & 运行时 | PHP、Node.js、Python、Java、Go、Ruby、Rust、.NET、Deno、Bun |
| 数据库 | MySQL、MariaDB、PostgreSQL、MongoDB、ClickHouse、Neo4j |
| 缓存 & 消息 | Redis、Memcached、RabbitMQ、etcd |
| 搜索 & 向量 | Elasticsearch、Meilisearch、Typesense、Qdrant |
| 对象存储 & 网络 | MinIO、RustFS、内网穿透（Cloudflare Tunnel / FRP / Ngrok）、DNS、FTP、Mailpit、mkcert |

插件市场还可继续扩展 Kafka、SQL Server、达梦、MySQL Cluster、llama.cpp、命令快捷方式等模块。

## AI 智能体

![ServBase Agent 会话](docs/screenshots/ai-agent.png)

左侧是会话列表，底部可随时切换本地 Ollama 或云端模型；同一会话保留上下文。

- **读环境**：站点、已安装模块、服务状态、项目扫描、站点诊断、启动日志
- **执行操作**：安装版本、启动/停止服务、创建/删除/修复站点、启动/停止项目进程、建库/删库/导入 SQL、HTTP 校验
- **逐次确认**：写操作先展示影响说明，确认后才执行；只读分析自动进行
- **场景技能**：项目环境配置、反向代理站点、Node 项目启动、502/403/404 排障、数据库初始化，先读后写并验证 HTTP 200
- **附件**：读取本地文本文件（≤2MB），图片按所选模型能力发送

支持 DeepSeek、Kimi、通义千问、OpenAI 等 OpenAI 兼容服务与本地 Ollama。

## 快速开始

1. 从 [GitHub Releases](https://github.com/thinkbugs/ServBase/releases/latest) 下载 Windows x64 安装包并完成安装
2. 首次启动选择常用技术栈，应用会按需展示模块
3. 安装运行时与数据库、创建站点、填写域名与根目录，然后一键启动

数据目录：`C:\ProgramData\ServBase`。升级不会影响项目代码。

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
- `src/main/`、`src/fork/`、`src/shared/`：服务生命周期、模块与插件运行时
- 数据目录：Windows 下为 `C:\ProgramData\ServBase`

## 开发

要求：Node.js 20+、Yarn 1.x、Rust stable，Windows 需 WebView2 与 Visual Studio Build Tools。

```bash
yarn install

# 构建 sidecar / fork / 语言资源
node scripts/build-sidecar.mjs
node node_modules/tsx/dist/cli.mjs scripts/build-fork.ts
node node_modules/tsx/dist/cli.mjs scripts/build-lang.ts

# 终端 1：Vite
node node_modules/tsx/dist/cli.mjs scripts/tauri-vite.ts

# 终端 2：Tauri
node node_modules/@tauri-apps/cli/tauri.js dev
```

调试 WebView：启动前设置 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222`。

## 构建安装包

```bash
# 组装内置 Node、sidecar、fork、语言资源、生产依赖与 Windows helper
node scripts/prepare-tauri-bundle.mjs

# 生成 NSIS 安装包
node node_modules/@tauri-apps/cli/tauri.js build
```

产物位于 `src-tauri/target/release/bundle/nsis/`。

## 更新

应用内「关于我们 → 检查更新」读取本仓库的 GitHub Releases 最新版本；发布时把安装包上传到新的 Release 即可。

## 许可证与致谢

BSD 3-Clause。ServBase 基于 [FlyEnv](https://github.com/xpf0000/FlyEnv) 重构，桌面端迁移至 Tauri 2，遵循其 BSD 3-Clause 许可证，感谢原作者与社区。
