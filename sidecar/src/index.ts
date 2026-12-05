import './shims/bootstrap'
import { createInterface } from 'node:readline'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import ConfigManager from '../../src/main/core/ConfigManager'
import ServerManager from '../../src/main/core/ServerManager'
import { ForkManager } from '../../src/main/core/ForkManager'
import ServiceProcessManager from '../../src/main/core/ServiceProcess'
import ServiceVersionManager from '../../src/main/core/ServiceVersionManager'
import { WindowsPrivilegeCoordinator } from '../../src/main/core/WindowsPrivilegeCoordinator'
import { WindowsPrivilegeBridge } from '../../src/main/core/WindowsPrivilegeBridge'
import {
  applyWindowsPrivilegeSnapshot,
  isWindowsProcessElevated,
  setWindowsPrivilegeProvider,
  withWindowsPrivilegeInteraction
} from '../../src/shared/WindowsPrivilege'
import { WINDOWS_ELEVATION_CHOICE_VERSION } from '../../src/shared/WindowsHelperState'
import IPCHandler from '../../src/main/core/IPCHandler'
import AppNodeFnManager from '../../src/main/core/AppNodeFn'
import PluginManager from '../../src/main/plugins/PluginManager'
import { LanguageCoordinator } from '../../src/main/core/LanguageCoordinator'
import { normalizeLocale } from '../../src/lang/catalog'
import { ipcMain } from './shims/electron'
import { nodePtyRuntime } from '../../src/main/core/lazy/OptionalRuntimes'
import {
  crawlSite,
  probeHttp,
  projectStatus,
  runPackageScript,
  startProject,
  stopAllProjects,
  stopProject
} from './projectRunner'

const stderrWrite = (...args: unknown[]) => {
  const text = args
    .map((item) => (typeof item === 'string' ? item : String(item)))
    .join(' ')
  process.stderr.write(`${text}\n`)
}
console.log = stderrWrite as any
console.info = stderrWrite as any
console.debug = stderrWrite as any

const here = __dirname
const repoRoot = process.env.SERVBASE_ROOT
  ? resolve(process.env.SERVBASE_ROOT)
  : resolve(here, '../..')
const langDir = join(repoRoot, 'dist/electron/static/lang')
const forkPath = process.env.SERVBASE_FORK_PATH || join(repoRoot, 'dist/electron/fork.mjs')

const dataRoot =
  process.env.SERVBASE_DATA_ROOT ??
  (process.platform === 'win32' && process.env.ProgramData
    ? join(process.env.ProgramData, 'ServBase')
    : join(process.env.APPDATA ?? join(process.env.USERPROFILE ?? '', 'AppData', 'Roaming'), 'ServBase'))

for (const dir of [
  'server',
  'app',
  'server/nginx',
  'server/php',
  'server/mysql',
  'server/mariadb',
  'server/apache',
  'server/memcached',
  'server/redis',
  'server/mongodb',
  'server/ftp',
  'server/postgresql',
  'server/clickhouse',
  'server/neo4j',
  'server/cache'
]) {
  mkdirSync(join(dataRoot, dir), { recursive: true })
}

let sequence = 0
function out(payload: Record<string, unknown>) {
  process.stdout.write(`${JSON.stringify(payload)}\n`)
}
function log(message: string) {
  out({ t: 'log', msg: message })
}
function push(command: string, ...args: unknown[]) {
  out({ t: 'event', command, key: command, args })
}

const relay = (command: string, key: string, ...args: unknown[]) => {
  out({ t: 'reply', command, key, args })
}

const fakeWindow = {
  webContents: {
    send: (_channel: string, command: string, key: string, ...args: unknown[]) => {
      relay(command, key, ...args)
    }
  },
  isDestroyed: () => false
}

const windowManager = {
  willQuit: false,
  sendCommandTo: (_win: unknown, command: string, key: string, ...args: unknown[]) => {
    relay(command, key, ...args)
  },
  getFocusedWindow: () => null,
  openWindow: () => fakeWindow,
  showWindow: async () => fakeWindow,
  sendToMain: (command: string, key: string, ...args: unknown[]) => relay(command, key, ...args)
}

const trayManager = {
  notifyLayoutApplied() {},
  iconChange() {},
  menuChange() {},
  sendCommandTo: (_win: unknown, command: string, key: string, ...args: unknown[]) => {
    relay(command, key, ...args)
  }
}

const configManager = new ConfigManager()
const serverManager = new ServerManager(configManager)

// Dev build has no installer-owned helper task yet: default to per-action UAC.
if (process.platform === 'win32' && process.env.SERVBASE_FORCE_UAC !== '0') {
  configManager.setWindowsElevationChoice('uac', WINDOWS_ELEVATION_CHOICE_VERSION)
}

let forkManager: ForkManager | undefined
let ipcHandler: IPCHandler | undefined
let pluginManager: PluginManager | undefined
let languageCoordinator: LanguageCoordinator | undefined
let windowsPrivilege: WindowsPrivilegeCoordinator | undefined
const privilegeOwner = {}

async function main() {
  const dataDirectoryReady = await serverManager.initServerDir()
  ;(globalThis as any).Server.DataDirectoryReady = dataDirectoryReady
  ;(globalThis as any).Server.APPVersion = process.env.SERVBASE_VERSION ?? '6.2.0'
  serverManager.setProxy()
  serverManager.updateGlobalConfig()

  // 一次性迁移：历史引导可能把未选模块写成 false；本期要求所有模块默认开启。
  try {
    const migrated = configManager.getConfig('setup.common.showItemAllOnMigrated' as any)
    if (!migrated) {
      const showItem = {
        ...((configManager.getConfig('setup.common.showItem' as any) as Record<string, boolean>) ?? {})
      }
      for (const key of Object.keys(showItem)) showItem[key] = true
      configManager.setConfig('setup.common.showItem' as any, showItem as any)
      configManager.setConfig('setup.common.showItemAllOnMigrated' as any, true as any)
      log('module visibility migrated to all-visible')
    }
  } catch (error) {
    console.error('[servbase] showItem migration failed', error)
  }

  const languageRepository = {
    async load(locale: string) {
      const normalized = normalizeLocale(locale)
      return JSON.parse(readFileSync(join(langDir, `${normalized}.json`), 'utf8'))
    },
    retain() {},
    async listCustom() {
      return []
    },
    async initializeCustomTemplate() {
      return ''
    },
    invalidate() {}
  }

  languageCoordinator = new LanguageCoordinator({
    repository: languageRepository,
    runtime: { apply() {} },
    persist: (locale) => {
      configManager.setConfig('setup.lang', locale)
    },
    publish: async (message) => {
      await forkManager?.broadcastLanguage(message)
    },
    refreshNativeUi: () => {},
    setServerLocale: (locale) => {
      ;(globalThis as any).Server.Local = locale
    },
    onError: (error) => console.error('[servbase][language]', error)
  })

  await languageCoordinator.initialize(configManager.getConfig('setup.lang') ?? 'zh')
  ;(globalThis as any).Server.Plugins = (globalThis as any).Server.Plugins ?? {}

  if (process.platform === 'win32') {
    windowsPrivilege = new WindowsPrivilegeCoordinator({
      read: () => ({
        method: configManager.getConfig('setup.windowsElevationMethod'),
        choiceVersion: configManager.getConfig('setup.windowsElevationChoiceVersion')
      }),
      save: (method, version) => configManager.setWindowsElevationChoice(method, version),
      elevated: isWindowsProcessElevated,
      onNotificationError: (error) => console.error('[servbase][privilege]', error),
      publish: (snapshot) => {
        applyWindowsPrivilegeSnapshot(snapshot)
        forkManager?.broadcastWindowsPrivilege(snapshot)
        relay(
          'APP-Windows-Elevation-Method-Changed',
          'APP-Windows-Elevation-Method-Changed',
          snapshot
        )
      },
      dismiss: (id) =>
        relay('APP-Windows-Privilege-Choice-Closed', 'APP-Windows-Privilege-Choice-Closed', id),
      prompt: (choice) => {
        relay('APP-Windows-Privilege-Choice', 'APP-Windows-Privilege-Choice', choice)
        return true
      }
    })
    setWindowsPrivilegeProvider({
      resolve: (request) => windowsPrivilege!.resolve(request),
      acquire: () => windowsPrivilege!.acquire(privilegeOwner),
      release: (lease) => windowsPrivilege!.release(lease, privilegeOwner)
    })
  }

  forkManager = new ForkManager(forkPath)
  forkManager.setLanguageSnapshotProvider(() => languageCoordinator!.snapshot())
  if (windowsPrivilege) {
    forkManager.windowsPrivilegeBridge = new WindowsPrivilegeBridge(
      windowsPrivilege,
      async () => {
        throw new Error('Windows helper installation is not available in ServBase dev builds')
      }
    )
  }
  ServiceProcessManager.forkManager = forkManager
  ServiceVersionManager.setForkManager(forkManager)
  ServiceProcessManager.onStatusChange((status) => {
    push('APP-MCP-Notify', {
      type: 'service-status-changed',
      ...status
    })
  })

  AppNodeFnManager.configManager = configManager
  ;(AppNodeFnManager as any).mainWindow = fakeWindow

  const syncPlugins = async () => {
    await pluginManager!.refresh()
    ;(globalThis as any).Server.Plugins = pluginManager!.getForkSnapshot()
    forkManager?.broadcastServer(serverManager.getGlobalServer())
  }

  pluginManager = new PluginManager({
    licenseCheck: async () => true,
    stopPluginServices: (moduleId) =>
      ServiceProcessManager.runLifecycle(moduleId, 'stop', async () => {
        const registered = [...(ServiceProcessManager.servicePID[moduleId] ?? [])].filter(
          ({ pid }) => !!pid
        )
        if (!registered.length) {
          await forkManager?.closePluginWorker(moduleId)
          return { stopped: true as const }
        }
        const results = await ServiceProcessManager.stopRegisteredInstances([moduleId])
        const failures = results
          .filter(({ status }) => status === 'failed')
          .map(({ pid, error }) => `PID=${pid}: ${error}`)
        if (
          failures.length ||
          ServiceProcessManager.servicePID[moduleId]?.some(({ pid }) => !!pid)
        ) {
          throw new Error(
            `Service or companion ${moduleId} is still running: ${failures.join('\n')}`
          )
        }
        await forkManager!.closePluginWorker(moduleId)
        return { stopped: true as const }
      }),
    recoverPluginRuntime: (moduleId) =>
      forkManager?.reopenPluginWorker(moduleId) ?? Promise.resolve()
  })
  await pluginManager.refresh().catch((error) => {
    console.warn('[servbase][plugins] unable to load installed plugins', error)
  })
  ;(globalThis as any).Server.Plugins = pluginManager.getForkSnapshot()

  ipcHandler = new IPCHandler({
    configManager,
    windowManager,
    trayManager,
    forkManager,
    serverManager,
    languageCoordinator,
    mainWindow: fakeWindow,
    trayWindow: undefined,
    appNodeFnManager: AppNodeFnManager,
    pluginManager,
    onPluginsChanged: () => {
      void syncPlugins().catch((error) => {
        console.warn('[servbase][plugins] sync failed', error)
      })
    },
    retryDataDirectory: async () => true,
    windowsPrivilege
  } as any)
  ipcHandler.init()

  if (windowsPrivilege) {
    const snapshot = await windowsPrivilege.snapshot()
    applyWindowsPrivilegeSnapshot(snapshot)
    relay('APP-Windows-Elevation-Method-Changed', 'APP-Windows-Elevation-Method-Changed', snapshot)
  }

  let shuttingDown = false
  const shutdown = async () => {
    if (shuttingDown) return
    shuttingDown = true
    log('shutdown requested: stopping services')
    try {
      await stopAllProjects()
      log('shutdown: projects stopped')
    } catch (error) {
      console.error('[servbase] stop projects on shutdown failed', error)
    }
    try {
      await Promise.race([
        serverManager.stopServer(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 12000))
      ])
      log('shutdown: services stopped')
    } catch (error) {
      console.error('[servbase] stop services on shutdown failed', error)
    }
    try {
      // 退出清理不能触发 UAC：非交互上下文只允许已选定的 helper；
      // UAC 模式会直接跳过，托管 hosts 块留待下次启动/交互操作时处理。
      await Promise.race([
        withWindowsPrivilegeInteraction(false, () => serverManager.cleanHosts()),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 15000))
      ])
      log('shutdown: hosts cleaned')
    } catch (error) {
      log('shutdown: hosts cleanup skipped (no non-interactive authorization)')
    }
    try {
      nodePtyRuntime.peek()?.exitAllPty()
    } catch {
      /* ignore */
    }
    try {
      forkManager?.destroy?.()
    } catch {
      /* ignore */
    }
    process.exit(0)
  }

  const rl = createInterface({ input: process.stdin })
  rl.on('line', (line) => {
    if (!line.trim()) return
    let message: any
    try {
      message = JSON.parse(line)
    } catch {
      log(`invalid stdin json: ${line.slice(0, 200)}`)
      return
    }
    if (message?.t === 'webview-ready') {
      log('sending APP-Ready-To-Show')
      push('APP-Ready-To-Show', serverManager.getGlobalServer())
      return
    }
    if (message?.t === 'shutdown') {
      void shutdown()
      return
    }
    if (message?.t !== 'cmd') return
    const key = typeof message.key === 'string' ? message.key : `auto-${++sequence}`
    const args = Array.isArray(message.args) ? message.args : []
    const command = String(message.command ?? '')
    if (command === 'servbase:llm-chat') {
      const payload = (args[0] ?? {}) as any
      void (async () => {
        try {
          const base = String(payload?.baseUrl ?? '').replace(/\/+$/, '')
          if (!/^https?:\/\//i.test(base)) throw new Error('Base URL 必须以 http(s):// 开头')
          const model = String(payload?.model ?? '').trim()
          if (!model) throw new Error('缺少模型名称')
          const messages = Array.isArray(payload?.messages) ? payload.messages : []
          const tools = Array.isArray(payload?.tools) && payload.tools.length ? payload.tools : undefined
          const controller = new AbortController()
          const timer = setTimeout(() => controller.abort(), 120000)
          let resp: Response
          try {
            resp = await fetch(`${base}/chat/completions`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(payload?.apiKey
                  ? { Authorization: `Bearer ${String(payload.apiKey)}` }
                  : {})
              },
              body: JSON.stringify({
                model,
                messages,
                temperature:
                  typeof payload?.temperature === 'number' ? payload.temperature : 0.7,
                stream: false,
                ...(tools ? { tools, tool_choice: 'auto' } : {})
              }),
              signal: controller.signal
            })
          } finally {
            clearTimeout(timer)
          }
          const text = await resp.text()
          let json: any
          try {
            json = JSON.parse(text)
          } catch {
            json = undefined
          }
          if (!resp.ok) {
            throw new Error(
              json?.error?.message || `HTTP ${resp.status}: ${String(text).slice(0, 300)}`
            )
          }
          const message = json?.choices?.[0]?.message
          const content = typeof message?.content === 'string' ? message.content : ''
          const toolCalls = Array.isArray(message?.tool_calls) ? message.tool_calls : []
          if (!content && toolCalls.length === 0) throw new Error('模型返回为空')
          relay(command, key, {
            code: 0,
            data: { content, tool_calls: toolCalls, model: json?.model || model }
          })
        } catch (error) {
          relay(command, key, {
            code: 1,
            msg: `${(error as Error)?.message ?? error}`
          })
        }
      })()
      return
    }
    if (command === 'servbase:ollama-chat') {
      const payload = (args[0] ?? {}) as any
      void (async () => {
        try {
          const base = String(payload?.baseUrl ?? '').replace(/\/+$/, '')
          if (!/^https?:\/\//i.test(base)) throw new Error('Ollama 地址必须以 http(s):// 开头')
          const model = String(payload?.model ?? '').trim()
          if (!model) throw new Error('缺少模型名称')
          const messages = Array.isArray(payload?.messages) ? payload.messages : []
          const tools = Array.isArray(payload?.tools) && payload.tools.length ? payload.tools : undefined
          const controller = new AbortController()
          const timer = setTimeout(() => controller.abort(), 180000)
          let resp: Response
          try {
            resp = await fetch(`${base}/api/chat`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                model,
                messages,
                stream: false,
                options: {
                  temperature:
                    typeof payload?.temperature === 'number' ? payload.temperature : 0.7
                },
                ...(tools ? { tools } : {})
              }),
              signal: controller.signal
            })
          } finally {
            clearTimeout(timer)
          }
          const text = await resp.text()
          let json: any
          try {
            json = JSON.parse(text)
          } catch {
            json = undefined
          }
          if (!resp.ok) {
            throw new Error(
              json?.error?.message || json?.error || `HTTP ${resp.status}: ${String(text).slice(0, 300)}`
            )
          }
          const message = json?.message ?? {}
          const toolCalls = Array.isArray(message?.tool_calls) ? message.tool_calls : []
          relay(command, key, {
            code: 0,
            data: {
              content: typeof message?.content === 'string' ? message.content : '',
              tool_calls: toolCalls,
              model: json?.model || model
            }
          })
        } catch (error) {
          relay(command, key, {
            code: 1,
            msg: `${(error as Error)?.message ?? error}`
          })
        }
      })()
      return
    }
    if (command === 'servbase:project-start') {
      const payload = (args[0] ?? {}) as any
      void startProject({
        path: String(payload?.path ?? ''),
        script: payload?.script ? String(payload.script) : undefined,
        port: Number(payload?.port) || undefined
      })
        .then((data) => relay(command, key, { code: 0, data }))
        .catch((error) => relay(command, key, { code: 1, msg: `${error?.message ?? error}` }))
      return
    }
    if (command === 'servbase:project-stop') {
      const path = String(args[0] ?? '')
      void stopProject(path)
        .then((data) => relay(command, key, { code: 0, data }))
        .catch((error) => relay(command, key, { code: 1, msg: `${error?.message ?? error}` }))
      return
    }
    if (command === 'servbase:project-status') {
      relay(command, key, { code: 0, data: projectStatus() })
      return
    }
    if (command === 'servbase:http-probe') {
      void probeHttp(String(args[0] ?? ''))
        .then((data) => relay(command, key, { code: 0, data }))
        .catch((error) => relay(command, key, { code: 1, msg: `${error?.message ?? error}` }))
      return
    }
    if (command === 'servbase:crawl-site') {
      void crawlSite(String(args[0] ?? ''), Number(args[1]) || 25)
        .then((data) => relay(command, key, { code: 0, data }))
        .catch((error) => relay(command, key, { code: 1, msg: `${error?.message ?? error}` }))
      return
    }
    if (command === 'servbase:run-script') {
      const payload = (args[0] ?? {}) as any
      void runPackageScript({
        path: String(payload?.path ?? ''),
        script: String(payload?.script ?? ''),
        timeoutMs: Number(payload?.timeoutMs) || undefined
      })
        .then((data) => relay(command, key, { code: 0, data }))
        .catch((error) => relay(command, key, { code: 1, msg: `${error?.message ?? error}` }))
      return
    }
    if (command === 'servbase:service-status') {
      const flags = Array.isArray(args[0]) ? (args[0] as string[]) : undefined
      relay(command, key, { code: 0, data: ServiceProcessManager.getStatus(flags) })
      return
    }
    try {
      ipcMain.emit('command', null, command, key, ...args)
    } catch (error) {
      relay(command, key, { code: 1, msg: `${error}` })
    }
  })

  rl.on('close', () => {
    void shutdown()
  })

  log(`servbase sidecar v3 ready dataRoot=${dataRoot} fork=${existsSync(forkPath)}`)
}

void main().catch((error) => {
  console.error('[servbase] sidecar bootstrap failed', error)
  process.exit(1)
})
