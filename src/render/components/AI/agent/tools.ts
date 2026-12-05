import { AppStore } from '@/store/app'
import { BrewStore } from '@/store/brew'
import { fs } from '@/util/NodeFn'
import { join } from '@/util/path-browserify'
import IPC from '@/util/IPC'
import { handleHost } from '@/util/Host'
import { defaultHost } from '@/components/Host/siteSelection'
import { scanProject } from '@/components/AI/projectScan'
import type { AppHost } from '@/store/app'

export type AgentToolCall = {
  id: string
  type?: 'function'
  function: {
    name: string
    arguments: string | Record<string, any>
  }
}

export type AgentToolSchema = {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: Record<string, any>
  }
}

const MODULE_FLAGS = [
  'nginx',
  'apache',
  'caddy',
  'frankenphp',
  'php',
  'node',
  'python',
  'java',
  'go',
  'mysql',
  'mariadb',
  'postgresql',
  'mongodb',
  'redis',
  'memcached'
]

const WRITE_TOOLS = new Set([
  'start_service',
  'stop_service',
  'create_site',
  'delete_site',
  'repair_site',
  'start_project',
  'stop_project',
  'install_module',
  'create_database',
  'drop_database',
  'import_sql'
])

export const isWriteTool = (name: string) => WRITE_TOOLS.has(name)

export const AGENT_TOOLS: AgentToolSchema[] = [
  {
    type: 'function',
    function: {
      name: 'get_environment',
      description: '读取当前 ServBase 环境：站点、已安装模块、运行中的服务与数据目录。写操作前先调用。',
      parameters: { type: 'object', properties: {} }
    }
  },
  {
    type: 'function',
    function: {
      name: 'list_sites',
      description: '列出所有站点（域名、根目录、运行时、端口）。',
      parameters: { type: 'object', properties: {} }
    }
  },
  {
    type: 'function',
    function: {
      name: 'get_service_status',
      description: '查看服务模块的已安装版本与运行状态，可只查一个模块。',
      parameters: {
        type: 'object',
        properties: {
          module: { type: 'string', description: '模块标识，如 nginx、php、mysql；省略则返回常用模块' }
        }
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'scan_project',
      description: '扫描项目目录，识别框架、包管理器、端口和所需服务。',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string', description: '项目绝对路径' } },
        required: ['path']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'diagnose_site',
      description: '诊断站点访问异常（403/404/500/502），检查站点、Web 服务器与 PHP 运行状态。',
      parameters: {
        type: 'object',
        properties: {
          domain: { type: 'string', description: '站点域名，如 app.test' },
          code: { type: 'number', description: 'HTTP 状态码，可选' }
        },
        required: ['domain']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'read_logs',
      description: '读取模块最近的启动日志（错误优先）。',
      parameters: {
        type: 'object',
        properties: {
          module: { type: 'string', description: '模块标识，如 nginx、php、mysql' },
          lines: { type: 'number', description: '返回末尾行数，默认 120' }
        },
        required: ['module']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'start_service',
      description: '启动已安装的服务。写操作，需要用户确认。',
      parameters: {
        type: 'object',
        properties: {
          module: { type: 'string', description: '模块标识，如 nginx、php、mysql' },
          version: { type: 'string', description: '版本号，可选' }
        },
        required: ['module']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'stop_service',
      description: '停止正在运行的服务。写操作，需要用户确认。',
      parameters: {
        type: 'object',
        properties: {
          module: { type: 'string', description: '模块标识' },
          version: { type: 'string', description: '版本号，可选' }
        },
        required: ['module']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'create_site',
      description: '创建 PHP 站点并写入 hosts。写操作，需要用户确认。',
      parameters: {
        type: 'object',
        properties: {
          domain: { type: 'string', description: '站点域名，如 myshop.test' },
          root: { type: 'string', description: '站点根目录绝对路径' },
          phpVersion: { type: 'string', description: 'PHP 版本号，可选' },
          port: { type: 'number', description: '反向代理目标端口（Node/Python/Go 等项目）' },
          kind: { type: 'string', enum: ['php', 'proxy'], description: 'php 直接运行或 proxy 反向代理' }
        },
        required: ['domain', 'root']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'delete_site',
      description: '删除站点及其 hosts 记录与 vhost 配置。高危写操作，需要用户确认。',
      parameters: {
        type: 'object',
        properties: {
          domain: { type: 'string', description: '要删除的站点域名' }
        },
        required: ['domain']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'install_module',
      description: '下载并安装指定模块版本。写操作，需要用户确认，耗时可能较长。',
      parameters: {
        type: 'object',
        properties: {
          module: { type: 'string', description: '模块标识，如 php、node、mysql' },
          version: { type: 'string', description: '版本号，省略则选择最新可用版本' }
        },
        required: ['module']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'repair_site',
      description: '重新生成已有站点的 hosts 与 Web 服务器 vhost 配置。写操作，需要确认。',
      parameters: {
        type: 'object',
        properties: { domain: { type: 'string', description: '站点域名' } },
        required: ['domain']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'start_project',
      description: '在项目目录后台启动 package.json 的 dev/start 脚本，并等待端口就绪。写操作，需要确认。',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: '项目根目录绝对路径' },
          port: { type: 'number', description: '期望端口，用于 PORT 环境变量与就绪检测' },
          script: { type: 'string', enum: ['dev', 'start'], description: '运行 dev 或 start 脚本，默认优先 dev' }
        },
        required: ['path']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'stop_project',
      description: '停止由 start_project 启动的项目进程。写操作，需要确认。',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string', description: '项目根目录绝对路径' } },
        required: ['path']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'project_status',
      description: '查看当前由 ServBase 启动的项目进程、端口与日志路径。',
      parameters: { type: 'object', properties: {} }
    }
  },
  {
    type: 'function',
    function: {
      name: 'check_http',
      description: '请求一个 URL，返回状态码与页面标题/摘要，用于验证站点是否可访问。',
      parameters: {
        type: 'object',
        properties: { url: { type: 'string', description: '完整 URL，如 http://heccpa.test/' } },
        required: ['url']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'create_database',
      description: '在本地 MySQL / MariaDB 中创建数据库。写操作，需要用户确认。',
      parameters: {
        type: 'object',
        properties: {
          engine: { type: 'string', enum: ['mysql', 'mariadb'], description: '数据库引擎' },
          name: { type: 'string', description: '数据库名，仅字母数字下划线' }
        },
        required: ['engine', 'name']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'drop_database',
      description: '删除本地 MySQL / MariaDB 数据库。高危写操作，需要用户确认。',
      parameters: {
        type: 'object',
        properties: {
          engine: { type: 'string', enum: ['mysql', 'mariadb'], description: '数据库引擎' },
          name: { type: 'string', description: '数据库名' }
        },
        required: ['engine', 'name']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'import_sql',
      description: '把本地 SQL 文件导入到指定数据库。写操作，需要用户确认。',
      parameters: {
        type: 'object',
        properties: {
          engine: { type: 'string', enum: ['mysql', 'mariadb'], description: '数据库引擎' },
          database: { type: 'string', description: '目标数据库名' },
          file: { type: 'string', description: 'SQL 文件绝对路径' }
        },
        required: ['engine', 'database', 'file']
      }
    }
  }
]

const parseArgs = (call: AgentToolCall): Record<string, any> => {
  const raw = call.function?.arguments
  if (!raw) return {}
  if (typeof raw === 'object') return raw
  try {
    return JSON.parse(raw)
  } catch {
    return {}
  }
}

const appStore = () => AppStore()
const brewStore = () => BrewStore()

const ensureModule = async (flag: string) => {
  const module = brewStore().module(flag as any)
  if (!module.installedFetched) {
    await Promise.race([
      module.fetchInstalled().catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, 4000))
    ])
  }
  return module
}

const installedSummary = (flag: string, module: any) => {
  const versions = (module.installed ?? []).map((item: any) => ({
    version: item.version,
    running: !!(item.running || item.run || item.pid)
  }))
  return { module: flag, installed: versions.length > 0, versions }
}

const moduleState = async (flag: string) => {
  try {
    return installedSummary(flag, await ensureModule(flag))
  } catch {
    return { module: flag, versions: [] }
  }
}

const findInstalled = async (flag: string, version?: string) => {
  const module = await ensureModule(flag)
  const list = module.installed ?? []
  if (version) {
    const matched = list.find((item: any) => item.version === version)
    if (matched) return matched
  }
  const current = brewStore().currentVersion(flag as any)
  if (current?.version) {
    const matched = list.find((item: any) => item.version === current.version)
    if (matched) return matched
  }
  return list.find((item: any) => item.enable) ?? list[0]
}

const siteRows = () =>
  (appStore().hosts ?? []).map((host: AppHost) => ({
    domain: host.name,
    alias: host.alias,
    type: host.type ?? 'php',
    root: host.root,
    php: host.phpVersionFull ?? host.phpVersion ?? '',
    port: host.port?.nginx ?? host.projectPort ?? 80
  }))

const logTail = async (file: string, lines: number) => {
  const exists = await fs.existsSync(file)
  if (!exists) return ''
  const text = await fs.readFile(file).catch(() => '')
  if (!text) return ''
  return String(text)
    .split(/\r?\n/)
    .slice(-Math.max(10, lines))
    .join('\n')
}

export const describeToolCall = (call: AgentToolCall): string => {
  const name = call.function?.name ?? 'unknown'
  const args = parseArgs(call)
  switch (name) {
    case 'start_service':
      return `启动服务 ${args.module}${args.version ? ` ${args.version}` : ''}`
    case 'stop_service':
      return `停止服务 ${args.module}${args.version ? ` ${args.version}` : ''}`
    case 'create_site':
      return args.kind === 'proxy' || args.port
        ? `创建反向代理站点 ${args.domain} → 127.0.0.1:${args.port || 3000}`
        : `创建站点 ${args.domain}（根目录 ${args.root}）`
    case 'delete_site':
      return `删除站点 ${args.domain}（移除 hosts 与 vhost 配置）`
    case 'repair_site':
      return `修复站点 ${args.domain}（重新生成 hosts 与 vhost）`
    case 'start_project':
      return `启动项目 ${args.path}${args.port ? `（端口 ${args.port}）` : ''}`
    case 'stop_project':
      return `停止项目 ${args.path}`
    case 'install_module':
      return `安装 ${args.module}${args.version ? ` ${args.version}` : '最新版本'}（下载并解压）`
    case 'create_database':
      return `创建数据库 ${args.name}（${args.engine}）`
    case 'drop_database':
      return `删除数据库 ${args.name}（${args.engine}）`
    case 'import_sql':
      return `导入 ${args.file} 到数据库 ${args.database}（${args.engine}）`
    default:
      return name
  }
}

export const executeTool = async (
  call: AgentToolCall
): Promise<{ content: string; summary: string }> => {
  const name = call.function?.name ?? ''
  const args = parseArgs(call)
  try {
    switch (name) {
      case 'get_environment': {
        return {
          summary: '读取环境快照',
          content: JSON.stringify({
            dataDir: window.Server?.BaseDir ?? '',
            sites: siteRows(),
            services: await Promise.all(MODULE_FLAGS.map((flag) => moduleState(flag))),
            packageManagers: await Promise.all(['composer', 'node', 'python', 'java'].map((flag) => moduleState(flag)))
          })
        }
      }
      case 'list_sites':
        return { summary: '读取站点列表', content: JSON.stringify(siteRows()) }
      case 'get_service_status': {
        const flag = String(args.module ?? '').trim()
        const data = flag
          ? await moduleState(flag)
          : await Promise.all(MODULE_FLAGS.map((item) => moduleState(item)))
        return { summary: '读取服务状态', content: JSON.stringify(data) }
      }
      case 'scan_project': {
        const dir = String(args.path ?? '').trim()
        if (!dir) throw new Error('缺少项目路径')
        if (!(await fs.existsSync(dir))) throw new Error(`目录不存在：${dir}`)
        const scan = await scanProject(dir)
        return { summary: `扫描项目 ${scan.name}`, content: JSON.stringify(scan) }
      }
      case 'diagnose_site': {
        const domain = String(args.domain ?? '').trim()
        const host = (appStore().hosts ?? []).find((item: AppHost) => item.name === domain)
        if (!host) throw new Error(`站点不存在：${domain}`)
        const php = await findInstalled('php', host.phpVersionFull ?? undefined)
        const phpRunning = !!(php && (php.running || php.run || php.pid))
        const web = await Promise.all(
          ['nginx', 'apache', 'caddy', 'frankenphp'].map(async (flag) => {
            const state = (await moduleState(flag)) as any
            return { module: flag, running: state.versions.some((item: any) => item.running) }
          })
        )
        return {
          summary: `诊断站点 ${domain}`,
          content: JSON.stringify({
            domain,
            code: args.code ?? null,
            root: host.root,
            phpVersion: host.phpVersionFull ?? host.phpVersion,
            phpInstalled: !!php,
            phpRunning,
            web,
            vhostExists: await fs.existsSync(join(window.Server?.BaseDir ?? '', 'vhost/nginx', `${host.id}.conf`)),
            hint:
              Number(args.code) === 502 && php && !phpRunning
                ? 'PHP 未运行，通常是 502 的直接原因'
                : Number(args.code) === 502 && !web.some((item) => item.running)
                  ? 'Web 服务器未运行'
                  : ''
          })
        }
      }
      case 'repair_site': {
        const domain = String(args.domain ?? '').trim()
        const host = (appStore().hosts ?? []).find((item: AppHost) => item.name === domain)
        if (!host) throw new Error(`站点不存在：${domain}`)
        const next = { ...host }
        if (Array.isArray(next.reverseProxy) && next.reverseProxy.length > 0) {
          next.type = 'php'
        }
        const result = await handleHost(next as AppHost, 'edit', host, false)
        if (result !== true) throw new Error(String(result))
        return {
          summary: `修复站点 ${domain}`,
          content: JSON.stringify({ ok: true, domain })
        }
      }
      case 'start_project': {
        const path = String(args.path ?? '').trim()
        if (!path) throw new Error('缺少项目路径')
        const res: any = await new Promise((resolve) => {
          IPC.send('servbase:project-start', {
            path,
            port: Number(args.port) || undefined,
            script: args.script ? String(args.script) : undefined
          }).then((key: string, response: any) => {
            IPC.off(key)
            resolve(response)
          })
        })
        if (res?.code !== 0) throw new Error(res?.msg ?? '项目启动失败')
        const info = res.data
        return {
          summary: `启动项目 ${info.path}（${info.command}，端口 ${info.port}）`,
          content: JSON.stringify({ ok: true, ...info, child: undefined })
        }
      }
      case 'stop_project': {
        const path = String(args.path ?? '').trim()
        const res: any = await new Promise((resolve) => {
          IPC.send('servbase:project-stop', path).then((key: string, response: any) => {
            IPC.off(key)
            resolve(response)
          })
        })
        if (res?.code !== 0) throw new Error(res?.msg ?? '停止项目失败')
        return { summary: `停止项目 ${path}`, content: JSON.stringify({ ok: true, path }) }
      }
      case 'project_status': {
        const res: any = await new Promise((resolve) => {
          IPC.send('servbase:project-status').then((key: string, response: any) => {
            IPC.off(key)
            resolve(response)
          })
        })
        return {
          summary: '读取项目进程状态',
          content: JSON.stringify(res?.code === 0 ? res.data : { error: res?.msg })
        }
      }
      case 'check_http': {
        const url = String(args.url ?? '').trim()
        const res: any = await new Promise((resolve) => {
          IPC.send('servbase:http-probe', url).then((key: string, response: any) => {
            IPC.off(key)
            resolve(response)
          })
        })
        if (res?.code !== 0) throw new Error(res?.msg ?? 'HTTP 请求失败')
        const data = res.data
        return {
          summary: `HTTP ${data.status} ${url}`,
          content: JSON.stringify(data)
        }
      }
      case 'read_logs': {
        const flag = String(args.module ?? '').trim()
        if (!flag) throw new Error('缺少模块')
        await ensureModule(flag)
        const current = brewStore().currentVersion(flag as any)
        const version = current?.version ?? ''
        const base = window.Server?.BaseDir ?? ''
        const candidates = [
          join(base, flag, `${flag}-${version}-start-error.log`),
          join(base, flag, `${flag}-${version}-start-out.log`),
          join(base, flag, `${flag}.log`)
        ]
        const lines = Number(args.lines) > 0 ? Number(args.lines) : 120
        for (const file of candidates) {
          const text = await logTail(file, lines)
          if (text) {
            return { summary: `读取 ${flag} 日志`, content: JSON.stringify({ module: flag, file, text }) }
          }
        }
        throw new Error(`未找到 ${flag} 的启动日志（可能尚未启动）`)
      }
      case 'start_service': {
        const flag = String(args.module ?? '').trim()
        const item = await findInstalled(flag, args.version ? String(args.version) : undefined)
        if (!item) throw new Error(`${flag} 未安装，请先安装版本`)
        if (item.running || item.run || item.pid) {
          return { summary: `${flag} 已在运行`, content: JSON.stringify({ ok: true, alreadyRunning: true }) }
        }
        const result = await item.start(true)
        if (result !== true) throw new Error(String(result))
        return {
          summary: `启动 ${flag} ${item.version}`,
          content: JSON.stringify({ ok: true, module: flag, version: item.version })
        }
      }
      case 'stop_service': {
        const flag = String(args.module ?? '').trim()
        const item = await findInstalled(flag, args.version ? String(args.version) : undefined)
        if (!item) throw new Error(`${flag} 未安装`)
        if (!(item.running || item.run || item.pid)) {
          return { summary: `${flag} 未运行`, content: JSON.stringify({ ok: true, alreadyStopped: true }) }
        }
        const result = await item.stop(true)
        if (result !== true) throw new Error(String(result))
        return {
          summary: `停止 ${flag} ${item.version}`,
          content: JSON.stringify({ ok: true, module: flag, version: item.version })
        }
      }
      case 'create_site': {
        const domain = String(args.domain ?? '').trim()
        const root = String(args.root ?? '').trim()
        if (!/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/i.test(domain)) throw new Error('域名格式无效')
        if (!(await fs.existsSync(root))) throw new Error(`根目录不存在：${root}`)
        const php = await findInstalled('php', args.phpVersion ? String(args.phpVersion) : undefined)
        const host = defaultHost()
        host.projectName = domain
        host.name = domain
        host.alias = ''
        host.root = root
        const proxyPort = Number(args.port) || 0
        const isProxy = args.kind === 'proxy' || (!!proxyPort && !args.phpVersion)
        host.type = 'php'
        if (php) {
          host.phpVersion = php.num
          host.phpVersionFull = php.version
        }
        if (isProxy && proxyPort > 0) {
          host.reverseProxy = [{ path: '/', url: `http://127.0.0.1:${proxyPort}` }]
          host.nginx.rewrite = ''
        }
        const existing = (appStore().hosts ?? []).find((item: AppHost) => item.name === domain)
        let result: any
        if (existing) {
          const next = { ...existing, root, projectName: domain }
          if (isProxy && proxyPort > 0) {
            next.type = 'php'
            next.reverseProxy = [{ path: '/', url: `http://127.0.0.1:${proxyPort}` }]
            next.nginx = { ...(existing.nginx ?? {}), rewrite: '' }
          }
          result = await handleHost(next as AppHost, 'edit', existing, false)
        } else {
          result = await handleHost(host, 'add', undefined, false)
        }
        if (result !== true) throw new Error(String(result))
        return {
          summary: isProxy
            ? `创建反向代理站点 ${domain} → 127.0.0.1:${proxyPort}`
            : `创建站点 ${domain}`,
          content: JSON.stringify({
            ok: true,
            domain,
            root,
            php: php?.version ?? '',
            proxy: isProxy ? `http://127.0.0.1:${proxyPort}` : ''
          })
        }
      }
      case 'delete_site': {
        const domain = String(args.domain ?? '').trim()
        const host = (appStore().hosts ?? []).find((item: AppHost) => item.name === domain)
        if (!host) throw new Error(`站点不存在：${domain}`)
        const result = await handleHost(host, 'del', host, false)
        if (result !== true) throw new Error(String(result))
        return {
          summary: `删除站点 ${domain}`,
          content: JSON.stringify({ ok: true, domain })
        }
      }
      case 'install_module': {
        const flag = String(args.module ?? '').trim()
        const module = brewStore().module(flag as any)
        if (!module) throw new Error(`未知模块：${flag}`)
        if (!module.static?.length) {
          module.staticFetching = false
          module.fetchStatic()
          await new Promise((resolve) => setTimeout(resolve, 2500))
        }
        const list = module.static ?? []
        const wanted = args.version ? String(args.version) : ''
        const row =
          (wanted && list.find((item: any) => item.version === wanted)) ||
          list.find((item: any) => !item.installed)
        if (!row) throw new Error('没有可安装的版本')
        if (row.installed) {
          return { summary: `${flag} ${row.version} 已安装`, content: JSON.stringify({ ok: true, installed: true }) }
        }
        const result = await row.runCommand()
        await module.fetchInstalled().catch(() => undefined)
        if (result !== true) throw new Error('安装失败，请检查网络或代理')
        return {
          summary: `安装 ${flag} ${row.version}`,
          content: JSON.stringify({ ok: true, module: flag, version: row.version })
        }
      }
      case 'create_database':
      case 'drop_database':
      case 'import_sql': {
        const engine = String(args.engine ?? 'mysql')
        const flag = engine === 'mariadb' ? 'mariadb' : 'mysql'
        const item = await findInstalled(flag)
        if (!item) throw new Error(`${flag} 未安装`)
        const payload = JSON.parse(JSON.stringify(item))
        if (name === 'create_database' || name === 'drop_database') {
          const db = String(args.name ?? '').trim()
          if (!/^[A-Za-z0-9_]+$/.test(db)) throw new Error('数据库名只能包含字母、数字和下划线')
          const method = name === 'create_database' ? 'createDatabase' : 'dropDatabase'
          const res: any = await new Promise((resolve) => {
            IPC.send(`app-fork:${flag}`, method, payload, db).then(
              (key: string, response: any) => {
                IPC.off(key)
                resolve(response)
              }
            )
          })
          if (res?.code !== 0) throw new Error(res?.msg ?? '数据库操作失败')
          return {
            summary: name === 'create_database' ? `创建数据库 ${db}` : `删除数据库 ${db}`,
            content: JSON.stringify({ ok: true, engine, database: db })
          }
        }
        const database = String(args.database ?? '').trim()
        const file = String(args.file ?? '').trim()
        if (!database) throw new Error('缺少数据库名')
        if (!file || !(await fs.existsSync(file))) throw new Error(`SQL 文件不存在：${file}`)
        const res: any = await new Promise((resolve) => {
          IPC.send(`app-fork:${flag}`, 'importSql', payload, database, file).then(
            (key: string, response: any) => {
              IPC.off(key)
              resolve(response)
            }
          )
        })
        if (res?.code !== 0) throw new Error(res?.msg ?? '导入失败')
        return {
          summary: `导入 ${file} 到 ${database}`,
          content: JSON.stringify({ ok: true, engine, database, file })
        }
      }
      default:
        throw new Error(`未知工具：${name}`)
    }
  } catch (error: any) {
    return {
      summary: `${name} 执行失败`,
      content: JSON.stringify({ ok: false, error: `${error?.message ?? error}` })
    }
  }
}
