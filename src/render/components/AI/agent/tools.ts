import { AppStore } from '@/store/app'
import { BrewStore } from '@/store/brew'
import { fs } from '@/util/NodeFn'
import { join } from '@/util/path-browserify'
import IPC from '@/util/IPC'
import { handleHost } from '@/util/Host'
import { defaultHost } from '@/components/Host/siteSelection'
import { scanProject } from '@/components/AI/projectScan'
import { getSkill, SKILLS } from './skills'
import { assistantConfig, skillEnabled } from '@/components/AI/assistantConfig'
import {
  assertSafePath,
  callIPC,
  collectProjectAudit,
  maskUrl,
  probeHttp,
  projectStatusList,
  TEXT_FILE_PATTERN
} from './audit'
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
  'apply_patch',
  'run_package_script',
  'import_remote_schema',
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
          engine: { type: 'string', enum: ['mysql', 'mariadb', 'postgresql'], description: '数据库引擎' },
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
          engine: { type: 'string', enum: ['mysql', 'mariadb', 'postgresql'], description: '数据库引擎' },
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
          engine: { type: 'string', enum: ['mysql', 'mariadb', 'postgresql'], description: '数据库引擎' },
          database: { type: 'string', description: '目标数据库名' },
          file: { type: 'string', description: 'SQL 文件绝对路径' }
        },
        required: ['engine', 'database', 'file']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'list_skills',
      description: '列出 ServBase 内置方法论技能（站点诊断、Web 项目、PostgreSQL 迁移、安全审计、浏览器 QA、代码修改、Windows 工具链等）。复杂任务开始前先调用。',
      parameters: { type: 'object', properties: {} }
    }
  },
  {
    type: 'function',
    function: {
      name: 'load_skill',
      description: '读取一个内置技能的完整方法论，按技能 id 加载。复杂任务开始前至少加载 1 个相关技能。',
      parameters: {
        type: 'object',
        properties: { name: { type: 'string', description: '技能 id，如 site-full-chain、postgres-migration' } },
        required: ['name']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'audit_site',
      description: '站点全链路审计：站点配置、hosts、vhost 内容、反向代理目标、项目进程、Web/PHP 服务、HTTP 结果。只读。',
      parameters: {
        type: 'object',
        properties: { domain: { type: 'string', description: '站点域名，如 app.test' } },
        required: ['domain']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'audit_project',
      description: '项目审计：框架/包管理器/端口/env 键、Next 配置、dev 内存设置、API 写接口鉴权缺口、mock 数据标记。只读。',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: '项目根目录绝对路径' },
          maxFiles: { type: 'number', description: '最多扫描的 API 文件数，默认 200' }
        },
        required: ['path']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'read_file',
      description: '读取项目文本文件（最多 200KB）。修改前必须先读。',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: '文件绝对路径' },
          maxBytes: { type: 'number', description: '最大读取字节数，默认 120000' }
        },
        required: ['path']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'apply_patch',
      description: '精确替换文件中的一段文本（oldText 必须唯一），写入源文件。写操作，需要确认。',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: '文件绝对路径' },
          oldText: { type: 'string', description: '要替换的原文，必须与文件内容完全一致且唯一' },
          newText: { type: 'string', description: '替换后的文本' },
          replaceAll: { type: 'boolean', description: '是否替换全部匹配，默认 false' }
        },
        required: ['path', 'oldText', 'newText']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'run_package_script',
      description: '在项目目录运行 package.json 中的脚本（如 test、lint、ts-check、build），返回退出码与输出尾部。写操作，需要确认。',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: '项目根目录绝对路径' },
          script: { type: 'string', description: 'package.json scripts 中的键名' },
          timeoutMs: { type: 'number', description: '超时毫秒，默认 300000，最大 900000' }
        },
        required: ['path', 'script']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'crawl_site',
      description: '抓取站点首页并探测同源内部链接的状态码与 title（HTTP 层巡检），发现 4xx/5xx 与死链。只读。',
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string', description: '站点入口 URL，如 http://app.test/' },
          limit: { type: 'number', description: '最多探测页面数，默认 25，最大 100' }
        },
        required: ['url']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'list_databases',
      description: '列出本地数据库（MySQL/MariaDB/PostgreSQL）。只读。',
      parameters: {
        type: 'object',
        properties: {
          engine: { type: 'string', enum: ['mysql', 'mariadb', 'postgresql'], description: '数据库引擎' }
        },
        required: ['engine']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'import_remote_schema',
      description: '从远程 PostgreSQL 导出表结构并导入本地同名数据库（默认只导 public schema）。写操作，需要确认，耗时可能较长。',
      parameters: {
        type: 'object',
        properties: {
          remoteUrl: { type: 'string', description: '远程 PostgreSQL 连接串（含 sslmode）' },
          database: { type: 'string', description: '本地目标数据库名，不存在会自动创建' },
          schema: { type: 'string', description: '要导出的 schema，默认 public' }
        },
        required: ['remoteUrl', 'database']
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
    case 'apply_patch':
      return `修改文件 ${args.path}（${args.replaceAll ? '全部匹配' : '首次匹配'}）：${String(args.oldText ?? '')
        .replace(/\s+/g, ' ')
        .slice(0, 60)} → ${String(args.newText ?? '')
        .replace(/\s+/g, ' ')
        .slice(0, 60)}`
    case 'run_package_script':
      return `运行 ${args.script}（${args.path}）`
    case 'import_remote_schema':
      return `导入远程 PostgreSQL 表结构到本地库 ${args.database}（${args.schema || 'public'}）`
    case 'list_skills':
      return '读取内置技能索引'
    case 'load_skill':
      return `加载技能 ${args.name}`
    case 'audit_site':
      return `审计站点 ${args.domain}`
    case 'audit_project':
      return `审计项目 ${args.path}`
    case 'read_file':
      return `读取 ${args.path}`
    case 'crawl_site':
      return `巡检站点 ${args.url}`
    case 'list_databases':
      return `列出数据库（${args.engine}）`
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
        const nextProxy = (next as any).reverseProxy
        if (Array.isArray(nextProxy) && nextProxy.length > 0) {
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
          Object.assign(host, { reverseProxy: [{ path: '/', url: `http://127.0.0.1:${proxyPort}` }] })
          host.nginx.rewrite = ''
        }
        const existing = (appStore().hosts ?? []).find((item: AppHost) => item.name === domain)
        let result: any
        if (existing) {
          const next = { ...existing, root, projectName: domain }
          if (isProxy && proxyPort > 0) {
            next.type = 'php'
            Object.assign(next, { reverseProxy: [{ path: '/', url: `http://127.0.0.1:${proxyPort}` }] })
            next.nginx = { ...(existing.nginx ?? {}), rewrite: '' }
          }
          result = await handleHost(next as any, 'edit', existing as any, false)
        } else {
          result = await handleHost(host as any, 'add', undefined, false)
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
        const flag =
          engine === 'postgresql' ? 'postgresql' : engine === 'mariadb' ? 'mariadb' : 'mysql'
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
      case 'list_skills': {
        const enabled = SKILLS.filter((item) => assistantConfig.enabledSkills.includes(item.id))
        return {
          summary: '读取技能索引',
          content: JSON.stringify({
            skills: enabled.map((item) => ({
              id: item.id,
              title: item.title,
              when: item.when
            })),
            disabled: SKILLS.length - enabled.length
          })
        }
      }
      case 'load_skill': {
        const skill = getSkill(String(args.name ?? ''))
        if (!skill) {
          const enabled = SKILLS.filter((item) => assistantConfig.enabledSkills.includes(item.id))
          throw new Error(
            `未知技能：${args.name}；可用：${enabled.map((item) => item.id).join(', ') || '无（请到设置中启用）'}`
          )
        }
        if (!skillEnabled(skill.id)) {
          throw new Error(`技能已在设置中禁用：${skill.id}。如需使用，请到 设置 → AI助手 启用。`)
        }
        return { summary: `加载技能 ${skill.title}`, content: JSON.stringify(skill) }
      }
      case 'audit_site': {
        const domain = String(args.domain ?? '').trim()
        const host = (appStore().hosts ?? []).find((item: AppHost) => item.name === domain)
        if (!host) throw new Error(`站点不存在：${domain}`)
        const base = String(window.Server?.BaseDir ?? '')
        const candidates = [
          join(base, 'server/vhost/nginx', `${host.id}.conf`),
          join(base, 'vhost/nginx', `${host.id}.conf`)
        ]
        let vhostFile = ''
        let vhostText = ''
        for (const file of candidates) {
          if (await fs.existsSync(file)) {
            vhostFile = file
            vhostText = String(await fs.readFile(file).catch(() => ''))
            break
          }
        }
        const proxyPass = /proxy_pass\s+([^;]+);/.exec(vhostText)?.[1]?.trim() ?? ''
        const serverName = /server_name\s+([^;]+);/.exec(vhostText)?.[1]?.trim() ?? ''
        const rootLine = /^\s*root\s+([^;]+);/m.exec(vhostText)?.[1]?.trim() ?? ''
        const reverseProxy = Array.isArray((host as any).reverseProxy)
          ? (host as any).reverseProxy
          : []
        const target = reverseProxy[0]?.url ?? proxyPass
        const targetPort = Number(/:(\d+)/.exec(target)?.[1] ?? 0)
        const services = await Promise.all(
          ['nginx', 'apache', 'caddy', 'php'].map((flag) => moduleState(flag))
        )
        const projects = await projectStatusList()
        const rootLower = String(host.root ?? '')
          .replace(/\//g, '\\')
          .toLowerCase()
        const project =
          projects.find(
            (item: any) =>
              String(item.path ?? '')
                .replace(/\//g, '\\')
                .toLowerCase() === rootLower
          ) ??
          projects.find((item: any) => targetPort > 0 && Number(item.port) === targetPort) ??
          null
        const http = await probeHttp(`http://${domain}/`)
        const hostsText = String(
          await fs.readFile('C:/Windows/System32/drivers/etc/hosts').catch(() => '')
        )
        const hostsHas = new RegExp(
          `(^|\\s)${domain.replace(/\./g, '\\.')}(\\s|$)`,
          'm'
        ).test(hostsText)
        const webRunning = services
          .filter((item) => ['nginx', 'apache', 'caddy'].includes(item.module))
          .some((item) => item.versions.some((row: any) => row.running))
        const hints: string[] = []
        if (!vhostText) hints.push('vhost 文件缺失：调用 repair_site(domain) 重新生成')
        if (!hostsHas) hints.push('hosts 缺少该域名：repair_site 会同步写入')
        if (target && !project) {
          hints.push('反向代理目标没有 ServBase 项目进程：先 start_project，或确认外部进程已监听该端口')
        }
        if (Number(http.status) === 502 && !webRunning) hints.push('Web 服务器未运行，502 的直接原因')
        if (Number(http.status) === 502 && target) hints.push('检查代理目标端口是否有进程监听')
        if (
          target &&
          vhostText &&
          !/Connection\s+(?:"?upgrade"?|\$connection_upgrade)/i.test(vhostText)
        ) {
          hints.push('vhost 可能未转发 WebSocket（HMR）：需要 Upgrade 与 Connection 两个头')
        }
        return {
          summary: `审计站点 ${domain}`,
          content: JSON.stringify({
            domain,
            root: host.root,
            type: host.type,
            reverseProxy,
            vhost: { file: vhostFile, serverName, proxyPass, root: rootLine },
            hosts: { hasDomain: hostsHas },
            services,
            project,
            http,
            hints
          })
        }
      }
      case 'audit_project': {
        const dir = String(args.path ?? '').trim()
        if (!dir) throw new Error('缺少项目路径')
        if (!(await fs.existsSync(dir))) throw new Error(`目录不存在：${dir}`)
        const maxFiles = Math.min(Math.max(Number(args.maxFiles) || 200, 1), 500)
        const scan = await scanProject(dir)
        const audit = await collectProjectAudit(dir, maxFiles)
        const hints: string[] = []
        if (audit.next.configFile && !audit.next.allowedDevOrigins) {
          hints.push('Next 使用自定义域名开发时，检查 allowedDevOrigins，否则 /_next 资源会被拦截')
        }
        if (audit.devHeap.length === 0) {
          hints.push('dev 脚本未设置 --max-old-space-size，大项目可能 OOM（建议 8192）')
        }
        if (audit.api.unguardedMutations.length > 0) {
          hints.push(`发现 ${audit.api.unguardedMutations.length} 个写接口缺少会话校验，需在入口加 guard 并做匿名 401 验证`)
        }
        if (audit.mockFiles > 0) {
          hints.push(`发现 ${audit.mockFiles} 个文件含 mock/示例数据标记，交付前确认是否会被当成真实数据`)
        }
        return {
          summary: `审计项目 ${scan.name}`,
          content: JSON.stringify({ scan, audit, hints })
        }
      }
      case 'read_file': {
        const file = String(args.path ?? '').trim()
        if (!file) throw new Error('缺少文件路径')
        if (!(await fs.existsSync(file))) throw new Error(`文件不存在：${file}`)
        const maxBytes = Math.min(Math.max(Number(args.maxBytes) || 120000, 1000), 400000)
        let text = String(await fs.readFile(file).catch(() => ''))
        if (/(^|[\\/])\.env(\.|$)/.test(file)) {
          text = text
            .split(/\r?\n/)
            .map((line) => {
              const index = line.indexOf('=')
              return index > 0 ? `${line.slice(0, index)}=*** (值已隐藏)` : line
            })
            .join('\n')
        }
        return {
          summary: `读取 ${file}`,
          content: JSON.stringify({
            path: file,
            size: text.length,
            truncated: text.length > maxBytes,
            content: text.slice(0, maxBytes)
          })
        }
      }
      case 'apply_patch': {
        const file = String(args.path ?? '').trim()
        if (!file) throw new Error('缺少文件路径')
        assertSafePath(file)
        if (!TEXT_FILE_PATTERN.test(file)) throw new Error('只允许修改文本/源码文件')
        const content = await fs.readFileStrict(file)
        const oldText = String(args.oldText ?? '')
        if (!oldText) throw new Error('oldText 不能为空')
        const count = content.split(oldText).length - 1
        if (count === 0) throw new Error('oldText 未找到，请先 read_file 核对原文')
        if (count > 1 && !args.replaceAll) {
          throw new Error(`oldText 出现 ${count} 次，请扩大上下文或设置 replaceAll=true`)
        }
        const next = args.replaceAll
          ? content.split(oldText).join(String(args.newText ?? ''))
          : content.replace(oldText, String(args.newText ?? ''))
        await fs.writeFile(file, next)
        return {
          summary: `修改 ${file}（${args.replaceAll ? count : 1} 处）`,
          content: JSON.stringify({
            ok: true,
            path: file,
            replacements: args.replaceAll ? count : 1,
            bytesBefore: content.length,
            bytesAfter: next.length
          })
        }
      }
      case 'run_package_script': {
        const res = await callIPC('servbase:run-script', {
          path: String(args.path ?? ''),
          script: String(args.script ?? ''),
          timeoutMs: Number(args.timeoutMs) || undefined
        })
        if (res?.code !== 0) throw new Error(res?.msg ?? '脚本执行失败')
        const data = res.data
        return {
          summary: `运行 ${args.script}（exit ${data?.code ?? '?'}）`,
          content: JSON.stringify(data)
        }
      }
      case 'crawl_site': {
        const res = await callIPC(
          'servbase:crawl-site',
          String(args.url ?? ''),
          Number(args.limit) || 25
        )
        if (res?.code !== 0) throw new Error(res?.msg ?? '站点巡检失败')
        const data = res.data
        return {
          summary: `巡检 ${data?.checked ?? 0} 个页面，失败 ${data?.failures?.length ?? 0} 个`,
          content: JSON.stringify(data)
        }
      }
      case 'list_databases': {
        const engine = String(args.engine ?? 'postgresql')
        const flag =
          engine === 'postgresql' ? 'postgresql' : engine === 'mariadb' ? 'mariadb' : 'mysql'
        const item = await findInstalled(flag)
        if (!item) throw new Error(`${flag} 未安装`)
        const payload = JSON.parse(JSON.stringify(item))
        const res = await callIPC(`app-fork:${flag}`, 'listDatabases', payload)
        if (res?.code !== 0) throw new Error(res?.msg ?? '查询数据库失败')
        return {
          summary: `列出 ${engine} 数据库`,
          content: JSON.stringify(res.data)
        }
      }
      case 'import_remote_schema': {
        const remoteUrl = String(args.remoteUrl ?? '').trim()
        if (!/^postgres(ql)?:\/\//i.test(remoteUrl)) {
          throw new Error('remoteUrl 必须是 PostgreSQL 连接串')
        }
        const database = String(args.database ?? '').trim()
        if (!/^[A-Za-z0-9_]+$/.test(database)) throw new Error('数据库名只能包含字母、数字和下划线')
        const item = await findInstalled('postgresql')
        if (!item) throw new Error('PostgreSQL 未安装')
        const payload = JSON.parse(JSON.stringify(item))
        const res = await callIPC(
          'app-fork:postgresql',
          'importRemoteSchema',
          payload,
          remoteUrl,
          database,
          String(args.schema ?? 'public') || 'public'
        )
        if (res?.code !== 0) throw new Error(res?.msg ?? '远程 schema 导入失败')
        return {
          summary: `导入远程 schema 到 ${database}（${args.schema || 'public'}）`,
          content: JSON.stringify({ ...res.data, remote: maskUrl(remoteUrl) })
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
