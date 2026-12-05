import { spawn, execFile, type ChildProcess } from 'node:child_process'
import { createWriteStream, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { createConnection } from 'node:net'
import { dirname, join, resolve } from 'node:path'

export type ProjectStartPayload = {
  path: string
  script?: string
  port?: number
}

type ProjectEntry = {
  id: string
  path: string
  pid: number
  port: number
  command: string
  script: string
  packageManager: string
  logFile: string
  startedAt: number
  child: ChildProcess
  log: ReturnType<typeof createWriteStream>
  tail: string[]
  status: 'starting' | 'running' | 'exited'
  exitCode?: number | null
}

const projects = new Map<string, ProjectEntry>()

const keyOf = (path: string) => resolve(path).toLowerCase()

const detectPackageManager = (root: string) => {
  if (existsSync(join(root, 'pnpm-lock.yaml'))) return 'pnpm'
  if (existsSync(join(root, 'yarn.lock'))) return 'yarn'
  if (existsSync(join(root, 'bun.lockb')) || existsSync(join(root, 'bun.lock'))) return 'bun'
  if (existsSync(join(root, 'package-lock.json'))) return 'npm'
  return 'npm'
}

const detectPort = (scripts: Record<string, string>, fallback: number) => {
  for (const value of Object.values(scripts)) {
    const flag = String(value).match(/--port(?:=|\s+)(\d{2,5})/)
    if (flag) return Number(flag[1])
    const env = String(value).match(/(?:PORT|DEPLOY_RUN_PORT)=(\d{2,5})/)
    if (env) return Number(env[1])
  }
  return fallback
}

const waitForPort = (port: number, entry: ProjectEntry, timeoutMs: number) =>
  new Promise<void>((resolvePromise, reject) => {
    const startedAt = Date.now()
    const probe = () => {
      if (entry.status === 'exited') {
        reject(new Error(`项目进程已退出（code ${entry.exitCode ?? 'unknown'}）：\n${entry.tail.join('\n')}`))
        return
      }
      const socket = createConnection({ host: '127.0.0.1', port })
      socket.once('connect', () => {
        socket.destroy()
        resolvePromise()
      })
      socket.once('error', () => {
        socket.destroy()
        if (Date.now() - startedAt > timeoutMs) {
          reject(new Error(`等待端口 ${port} 超时：\n${entry.tail.join('\n')}`))
          return
        }
        setTimeout(probe, 500)
      })
    }
    probe()
  })

const killListeningPort = async (port: number) => {
  if (!port) return
  if (process.platform !== 'win32') return
  const pids = await new Promise<number[]>((resolvePromise) => {
    execFile(
      'netstat',
      ['-ano'],
      { windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
      (error, stdout) => {
        if (error || !stdout) {
          resolvePromise([])
          return
        }
        const found = new Set<number>()
        for (const line of stdout.split(/\r?\n/)) {
          if (!line.includes('LISTENING')) continue
          const parts = line.trim().split(/ +/)
          if (parts.length < 5) continue
          const local = parts[1]
          if (!local || !local.endsWith(':' + port)) continue
          const pid = Number(parts[parts.length - 1])
          if (pid > 0) found.add(pid)
        }
        resolvePromise([...found])
      }
    )
  })
  for (const pid of pids) {
    await new Promise<void>((resolvePromise) => {
      execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () =>
        resolvePromise()
      )
    })
  }
}

const stopEntry = async (entry: ProjectEntry) => {
  if (entry.status === 'exited') {
    await killListeningPort(entry.port)
    projects.delete(keyOf(entry.path))
    return true
  }
  await killListeningPort(entry.port)
  await new Promise<void>((resolvePromise) => {
    if (process.platform === 'win32') {
      execFile('taskkill', ['/PID', String(entry.pid), '/T', '/F'], { windowsHide: true }, () => resolvePromise())
    } else {
      try {
        process.kill(-entry.pid, 'SIGTERM')
      } catch {
        try {
          process.kill(entry.pid, 'SIGTERM')
        } catch {
          /* ignore */
        }
      }
      setTimeout(resolvePromise, 800)
    }
  })
  entry.log.end()
  projects.delete(keyOf(entry.path))
  return true
}

export const startProject = async (payload: ProjectStartPayload) => {
  const root = resolve(payload.path || '')
  if (!root || !existsSync(root)) throw new Error(`项目目录不存在：${root}`)
  const pkgFile = join(root, 'package.json')
  if (!existsSync(pkgFile)) throw new Error(`未找到 package.json：${root}`)
  const existing = projects.get(keyOf(root))
  if (existing && existing.status !== 'exited') return publicInfo(existing)

  const pkg = JSON.parse(readFileSync(pkgFile, 'utf8'))
  const scripts: Record<string, string> = pkg?.scripts ?? {}
  const available = ['dev', 'start'].filter((name) => typeof scripts[name] === 'string')
  const script =
    (payload.script && typeof scripts[payload.script] === 'string' ? payload.script : '') ||
    (scripts.dev ? 'dev' : scripts.start ? 'start' : '')
  if (!script) {
    throw new Error(`package.json 中没有可运行的 dev/start 脚本（可用：${available.join('、') || '无'}）`)
  }
  const packageManager = detectPackageManager(root)
  const port = Number(payload.port) > 0 ? Number(payload.port) : detectPort(scripts, 3000)
  const command = `${packageManager} run ${script}`
  const safeName = root.replace(/[\\/:*?"<>|]/g, '_').slice(-80)
  const dataRoot = global.Server?.BaseDir ? dirname(global.Server.BaseDir) : root
  const logFile = join(dataRoot, 'projects', `${safeName}.log`)
  mkdirSync(dirname(logFile), { recursive: true })
  const log = createWriteStream(logFile, { flags: 'w' })
  log.write(`# ${new Date().toISOString()} ${command}\n# cwd: ${root}\n# port: ${port}\n\n`)

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PORT: String(port),
    DEPLOY_RUN_PORT: String(port),
    BROWSER: 'none',
    NODE_OPTIONS: [process.env.NODE_OPTIONS, '--max-old-space-size=4096'].filter(Boolean).join(' ')
  }
  const child = spawn(command, {
    cwd: root,
    env,
    shell: true,
    windowsHide: true,
    detached: process.platform !== 'win32',
    stdio: ['ignore', 'pipe', 'pipe']
  })
  const tail: string[] = []
  const write = (chunk: Buffer) => {
    const text = chunk.toString()
    log.write(text)
    for (const line of text.split(/\r?\n/)) {
      if (!line.trim()) continue
      tail.push(line)
      if (tail.length > 80) tail.shift()
    }
  }
  child.stdout?.on('data', write)
  child.stderr?.on('data', write)
  if (!child.pid) throw new Error('无法启动项目进程')
  const entry: ProjectEntry = {
    id: `${child.pid}`,
    path: root,
    pid: child.pid,
    port,
    command,
    script,
    packageManager,
    logFile,
    startedAt: Date.now(),
    child,
    log,
    tail,
    status: 'starting'
  }
  projects.set(keyOf(root), entry)
  child.once('exit', (code) => {
    entry.status = 'exited'
    entry.exitCode = code
    log.write(`\n# exited at ${new Date().toISOString()} code=${code}\n`)
    log.end()
  })
  try {
    await waitForPort(port, entry, 90000)
    entry.status = 'running'
    return publicInfo(entry)
  } catch (error) {
    await stopEntry(entry)
    throw error
  }
}

const publicInfo = (entry: ProjectEntry) => ({
  id: entry.id,
  path: entry.path,
  pid: entry.pid,
  port: entry.port,
  command: entry.command,
  script: entry.script,
  packageManager: entry.packageManager,
  logFile: entry.logFile,
  startedAt: entry.startedAt,
  status: entry.status
})

export const stopProject = async (path: string) => {
  const entry = projects.get(keyOf(path))
  if (!entry) return { stopped: true, alreadyStopped: true }
  await stopEntry(entry)
  return { stopped: true }
}

export const projectStatus = () =>
  [...projects.values()]
    .filter((entry) => entry.status !== 'exited')
    .map((entry) => publicInfo(entry))

export const stopAllProjects = async () => {
  for (const entry of [...projects.values()]) {
    await stopEntry(entry)
  }
}

export const probeHttp = async (url: string) => {
  if (!/^https?:\/\//i.test(url)) throw new Error('URL 必须以 http(s):// 开头')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 30000)
  try {
    const response = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': 'ServBase/6.1' }
    })
    const text = await response.text()
    const title = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? ''
    return {
      status: response.status,
      ok: response.ok,
      contentType: response.headers.get('content-type') ?? '',
      title,
      snippet: text.slice(0, 500)
    }
  } finally {
    clearTimeout(timer)
  }
}

const crawlLinkFilter = (href: string, origin: string) => {
  try {
    const target = new URL(href, origin)
    if (!/^https?:$/.test(target.protocol)) return ''
    if (target.origin !== origin) return ''
    if (target.hash) target.hash = ''
    if (/\/(_next|static|assets|images)\//.test(target.pathname)) return ''
    if (/\.(js|css|png|jpe?g|gif|webp|svg|ico|woff2?|ttf|map|pdf)(\?|$)/i.test(target.pathname)) return ''
    return target.href
  } catch {
    return ''
  }
}

export const crawlSite = async (url: string, limit = 25) => {
  if (!/^https?:\/\//i.test(url)) throw new Error('URL 必须以 http(s):// 开头')
  const origin = new URL(url).origin
  const max = Math.min(Math.max(Number(limit) || 25, 1), 100)
  const queue: string[] = [new URL(url).href]
  const seen = new Set<string>(queue)
  const results: Array<{
    url: string
    status: number
    ok: boolean
    title: string
    error?: string
  }> = []

  const probePage = async (target: string) => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 20000)
    try {
      const response = await fetch(target, {
        redirect: 'follow',
        signal: controller.signal,
        headers: { 'User-Agent': 'ServBase/6.2' }
      })
      const text = (await response.text()).slice(0, 400000)
      const title = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? ''
      return { url: target, status: response.status, ok: response.ok, title, text }
    } finally {
      clearTimeout(timer)
    }
  }

  const root = await probePage(queue[0])
  results.push({ url: root.url, status: root.status, ok: root.ok, title: root.title })
  const links = [...root.text.matchAll(/href=["']([^"']+)["']/g)]
    .map((match) => crawlLinkFilter(match[1], origin))
    .filter(Boolean)
  for (const link of links) {
    if (seen.size >= max) break
    if (seen.has(link)) continue
    seen.add(link)
    queue.push(link)
  }

  const pending = queue.slice(1)
  const workers = Array.from({ length: Math.min(4, pending.length) }, async () => {
    while (pending.length > 0) {
      const target = pending.shift()
      if (!target) break
      try {
        const page = await probePage(target)
        results.push({ url: page.url, status: page.status, ok: page.ok, title: page.title })
      } catch (error: any) {
        results.push({ url: target, status: 0, ok: false, title: '', error: `${error?.message ?? error}` })
      }
    }
  })
  await Promise.all(workers)

  return {
    base: url,
    checked: results.length,
    results,
    failures: results.filter((item) => !item.ok || item.status >= 400)
  }
}

export const runPackageScript = async (payload: {
  path: string
  script: string
  timeoutMs?: number
}) => {
  const root = resolve(payload.path || '')
  if (!root || !existsSync(root)) throw new Error(`项目目录不存在：${root}`)
  const pkgFile = join(root, 'package.json')
  if (!existsSync(pkgFile)) throw new Error(`未找到 package.json：${root}`)
  const pkg = JSON.parse(readFileSync(pkgFile, 'utf8'))
  const script = String(payload.script ?? '').trim()
  const scripts: Record<string, string> = pkg?.scripts ?? {}
  if (!script || typeof scripts[script] !== 'string') {
    throw new Error(`package.json 中没有脚本：${script || '(空)'}`)
  }
  const packageManager = detectPackageManager(root)
  const command = `${packageManager} run ${script}`
  const timeoutMs = Math.min(Math.max(Number(payload.timeoutMs) || 300000, 5000), 900000)
  const startedAt = Date.now()
  const child = spawn(command, {
    cwd: root,
    env: { ...process.env, BROWSER: 'none' },
    shell: true,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe']
  })

  let output = ''
  const append = (chunk: Buffer) => {
    output += chunk.toString()
    if (output.length > 300000) output = output.slice(-200000)
  }
  child.stdout?.on('data', append)
  child.stderr?.on('data', append)

  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    try {
      if (process.platform === 'win32' && child.pid) {
        execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, () =>
          undefined
        )
      } else {
        child.kill('SIGTERM')
      }
    } catch {
      /* ignore */
    }
  }, timeoutMs)

  return await new Promise<{
    ok: boolean
    code: number | null
    timedOut: boolean
    durationMs: number
    script: string
    command: string
    output: string
  }>((resolvePromise, reject) => {
    child.once('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
    child.once('close', (code) => {
      clearTimeout(timer)
      resolvePromise({
        ok: code === 0 && !timedOut,
        code,
        timedOut,
        durationMs: Date.now() - startedAt,
        script,
        command,
        output: output.slice(-12000)
      })
    })
  })
}
