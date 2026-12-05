import { fs } from '@/util/NodeFn'
import { join } from '@/util/path-browserify'
import IPC from '@/util/IPC'

export const callIPC = (command: string, ...args: any[]) =>
  new Promise<any>((resolve) => {
    IPC.send(command, ...args).then((key: string, response: any) => {
      IPC.off(key)
      resolve(response)
    })
  })

export const maskUrl = (value: string) =>
  String(value).replace(/(:\/\/)([^:/@]+):([^@]+)@/g, '$1$2:***@')

export const assertSafePath = (path: string) => {
  const normalized = path.replace(/\//g, '\\').toLowerCase()
  const baseDir = String(window.Server?.BaseDir ?? '')
    .replace(/\//g, '\\')
    .toLowerCase()
  if (baseDir && normalized.startsWith(baseDir)) return
  if (/^[a-z]:\\windows(\\|$)/.test(normalized)) throw new Error('禁止修改 Windows 系统目录')
  if (/^[a-z]:\\program files( \(x86\))?(\\|$)/.test(normalized)) {
    throw new Error('禁止修改 Program Files')
  }
  if (/^[a-z]:\\programdata(\\|$)/.test(normalized) && !normalized.startsWith(baseDir)) {
    throw new Error('禁止修改系统 ProgramData 目录')
  }
}

export const TEXT_FILE_PATTERN =
  /\.(ts|tsx|js|jsx|mjs|cjs|json|md|mdx|sql|css|scss|html|yml|yaml|txt|toml|vue|php|py|go|rs|sh|conf|ini|env|local)$/i

export const probeHttp = async (url: string) => {
  const res = await callIPC('servbase:http-probe', url)
  if (res?.code !== 0) return { url, error: res?.msg ?? '请求失败' }
  return { url, ...res.data }
}

export const projectStatusList = async () => {
  const res = await callIPC('servbase:project-status')
  return res?.code === 0 ? (res.data as any[]) : []
}

export const collectProjectAudit = async (dir: string, maxFiles: number) => {
  const notes: string[] = []
  const pkgText = await fs.readFile(join(dir, 'package.json')).catch(() => '')
  let pkg: any = {}
  try {
    pkg = pkgText ? JSON.parse(pkgText) : {}
  } catch {
    notes.push('package.json 解析失败')
  }
  const scripts: Record<string, string> = pkg?.scripts ?? {}
  const envFiles: string[] = []
  const envKeys: string[] = []
  const engines = new Set<string>()
  for (const name of ['.env', '.env.local', '.env.development', '.env.production']) {
    if (!(await fs.existsSync(join(dir, name)))) continue
    envFiles.push(name)
    const text = await fs.readFile(join(dir, name)).catch(() => '')
    for (const line of String(text).split(/\r?\n/)) {
      const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line)
      if (!match) continue
      if (!envKeys.includes(match[1])) envKeys.push(match[1])
      if (/^(DATABASE_URL|DB_URL|POSTGRES_URL)$/i.test(match[1])) {
        const value = line.split('=').slice(1).join('=')
        if (/postgres(ql)?:\/\//i.test(value)) engines.add('postgresql')
        else if (/mysql:\/\//i.test(value)) engines.add('mysql')
      }
    }
  }
  let nextConfigFile = ''
  let nextConfig = ''
  for (const name of ['next.config.ts', 'next.config.mjs', 'next.config.js']) {
    if (!(await fs.existsSync(join(dir, name)))) continue
    nextConfigFile = name
    nextConfig = String(await fs.readFile(join(dir, name)).catch(() => ''))
    break
  }
  const apiDirs = [join(dir, 'src/app/api'), join(dir, 'app/api'), join(dir, 'pages/api')]
  const routeFiles: string[] = []
  for (const apiDir of apiDirs) {
    if (!(await fs.existsSync(apiDir))) continue
    const files = await fs.readdir(apiDir, true).catch(() => [])
    for (const file of files) {
      if (routeFiles.length >= maxFiles) break
      if (/\.(ts|tsx|js|jsx)$/.test(file)) routeFiles.push(file)
    }
  }
  const unguardedMutations: Array<{ file: string; methods: string[] }> = []
  let mockFiles = 0
  let authGuardedFiles = 0
  for (const file of routeFiles) {
    const text = String(await fs.readFile(file).catch(() => ''))
    if (/Mock\s*数据|mock data|示例数据/i.test(text)) mockFiles += 1
    const methods: string[] = []
    const re = /export\s+async\s+function\s+(POST|PUT|PATCH|DELETE)\s*\(/g
    let match: RegExpExecArray | null
    while ((match = re.exec(text))) methods.push(match[1])
    if (!methods.length) continue
    const guarded =
      /getAdminSession|getMemberSession|admin_session|member_session|requireAuth|assertAdmin|authorize/i.test(
        text
      )
    if (guarded) authGuardedFiles += 1
    else unguardedMutations.push({ file: file.replace(dir, '').replace(/\\/g, '/'), methods })
  }
  const devHeap = Object.entries(scripts)
    .filter(([, value]) => String(value).includes('max-old-space-size'))
    .map(([key, value]) => ({ script: key, value }))
  const allowedDevOrigins = /allowedDevOrigins\s*:/.test(nextConfig)
  return {
    dir,
    package: { name: pkg?.name ?? '', scripts },
    env: { files: envFiles, keys: envKeys, engines: [...engines] },
    next: { configFile: nextConfigFile, allowedDevOrigins },
    api: { scanned: routeFiles.length, authGuardedFiles, unguardedMutations },
    mockFiles,
    devHeap,
    notes
  }
}
