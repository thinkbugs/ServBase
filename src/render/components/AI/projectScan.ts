import { fs } from '@/util/NodeFn'
import { join } from '@/util/path-browserify'

export type ProjectServiceNeed = {
  module: string
  label: string
  reason: string
  runtime?: boolean
  external?: boolean
}

export type ProjectScanResult = {
  path: string
  name: string
  framework: string
  language: string
  packageManager?: string
  engine?: string
  port?: number
  services: ProjectServiceNeed[]
  evidence: string[]
  notes: string[]
}

const SERVICE_LABELS: Record<string, string> = {
  nginx: 'Nginx',
  apache: 'Apache',
  caddy: 'Caddy',
  php: 'PHP',
  node: 'Node.js',
  python: 'Python',
  java: 'Java',
  go: 'Go',
  ruby: 'Ruby',
  rust: 'Rust',
  dotnet: '.NET',
  mysql: 'MySQL',
  mariadb: 'MariaDB',
  postgresql: 'PostgreSQL',
  mongodb: 'MongoDB',
  redis: 'Redis',
  memcached: 'Memcached',
  rustfs: '对象存储（RustFS）'
}

export const extractProjectPath = (text: string): string | null => {
  const quoted = text.match(/["'`]([A-Za-z]:[\\/][^"'`]+)["'`]/)
  if (quoted?.[1]) return quoted[1].trim()
  const bare = text.match(/[A-Za-z]:[\\/][^\s"'`，。；;、]+/)
  if (bare?.[0]) return bare[0].trim().replace(/[.,，。;；、]+$/, '')
  return null
}

const readText = async (dir: string, file: string) => {
  try {
    return await fs.readFile(join(dir, file))
  } catch {
    return ''
  }
}

const parseJSON = (text: string) => {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

const detectPort = (texts: string[], fallback?: number) => {
  for (const text of texts) {
    const port = text.match(/(?:PORT|DEPLOY_RUN_PORT|APP_PORT|SERVER_PORT)\s*[=:]\s*["']?(\d{2,5})/i)
    if (port) return Number(port[1])
    const flag = text.match(/--port[=\s]+(\d{2,5})/)
    if (flag) return Number(flag[1])
  }
  return fallback
}

const pushNeed = (
  list: ProjectServiceNeed[],
  module: string,
  reason: string,
  extra: Partial<ProjectServiceNeed> = {}
) => {
  if (list.some((item) => item.module === module)) return
  list.push({ module, label: SERVICE_LABELS[module] ?? module, reason, ...extra })
}

export async function scanProject(dir: string): Promise<ProjectScanResult> {
  const entries = (await fs.readdir(dir, false).catch(() => [])) as string[]
  const lower = entries.map((name) => name.toLowerCase())
  const has = (name: string) => lower.includes(name.toLowerCase())
  const evidence: string[] = []
  const notes: string[] = []
  const services: ProjectServiceNeed[] = []

  const pkgText = has('package.json') ? await readText(dir, 'package.json') : ''
  const pkg = parseJSON(pkgText)
  const deps: Record<string, string> = {
    ...(pkg?.dependencies ?? {}),
    ...(pkg?.devDependencies ?? {})
  }
  const dep = (name: string) => Object.prototype.hasOwnProperty.call(deps, name)

  const composerText = has('composer.json') ? await readText(dir, 'composer.json') : ''
  const composer = parseJSON(composerText)
  const phpDeps: Record<string, string> = {
    ...(composer?.require ?? {}),
    ...(composer?.['require-dev'] ?? {})
  }
  const phpDep = (name: string) => Object.prototype.hasOwnProperty.call(phpDeps, name)

  const pythonText = [
    has('requirements.txt') ? await readText(dir, 'requirements.txt') : '',
    has('pyproject.toml') ? await readText(dir, 'pyproject.toml') : ''
  ].join('\n')
  const goModText = has('go.mod') ? await readText(dir, 'go.mod') : ''
  const cargoText = has('Cargo.toml') ? await readText(dir, 'Cargo.toml') : ''
  const gradleText = [
    has('build.gradle') ? await readText(dir, 'build.gradle') : '',
    has('build.gradle.kts') ? await readText(dir, 'build.gradle.kts') : '',
    has('pom.xml') ? await readText(dir, 'pom.xml') : ''
  ].join('\n')
  const envText =
    (has('.env') ? await readText(dir, '.env') : '') +
    '\n' +
    (has('.env.local') ? await readText(dir, '.env.local') : '')
  const scriptText = (
    await Promise.all(['scripts/start.sh', 'scripts/dev.sh', 'scripts/build.sh'].map((f) => readText(dir, f)))
  ).join('\n')

  let language = ''
  let framework = ''

  if (has('package.json')) {
    language = 'Node.js'
    if (dep('next')) framework = 'Next.js'
    else if (dep('nuxt')) framework = 'Nuxt'
    else if (dep('@nestjs/core')) framework = 'NestJS'
    else if (dep('vue')) framework = 'Vue'
    else if (dep('react')) framework = 'React'
    else if (dep('express') || dep('koa') || dep('fastify')) framework = 'Node.js API'
    else framework = 'Node.js'
    evidence.push('package.json')
  } else if (has('composer.json') || has('artisan')) {
    language = 'PHP'
    if (has('artisan') || phpDep('laravel/framework')) framework = 'Laravel'
    else if (has('wp-config.php') || has('wp-content')) framework = 'WordPress'
    else framework = 'PHP'
    evidence.push(has('composer.json') ? 'composer.json' : 'artisan')
  } else if (has('manage.py') || has('requirements.txt') || has('pyproject.toml')) {
    language = 'Python'
    if (has('manage.py')) framework = 'Django'
    else if (pythonText.includes('fastapi')) framework = 'FastAPI'
    else if (pythonText.includes('flask')) framework = 'Flask'
    else framework = 'Python'
    evidence.push(has('manage.py') ? 'manage.py' : 'requirements.txt')
  } else if (has('pom.xml') || has('build.gradle') || has('build.gradle.kts')) {
    language = 'Java'
    framework = gradleText.includes('spring-boot') ? 'Spring Boot' : 'Java'
    evidence.push(has('pom.xml') ? 'pom.xml' : 'build.gradle')
  } else if (has('go.mod')) {
    language = 'Go'
    framework = 'Go'
    evidence.push('go.mod')
  } else if (has('Gemfile')) {
    language = 'Ruby'
    framework = 'Ruby'
    evidence.push('Gemfile')
  } else if (has('Cargo.toml')) {
    language = 'Rust'
    framework = 'Rust'
    evidence.push('Cargo.toml')
  } else if (lower.some((name) => name.endsWith('.csproj') || name.endsWith('.sln'))) {
    language = '.NET'
    framework = '.NET'
    evidence.push('.csproj')
  } else if (has('index.html') || has('dist') || has('build')) {
    language = 'Static'
    framework = '静态站点'
    evidence.push(has('dist') ? 'dist/' : has('build') ? 'build/' : 'index.html')
  }

  const runtimeModule =
    language === 'Node.js'
      ? 'node'
      : language === 'PHP'
        ? 'php'
        : language === 'Python'
          ? 'python'
          : language === 'Java'
            ? 'java'
            : language === 'Go'
              ? 'go'
              : language === 'Ruby'
                ? 'ruby'
                : language === 'Rust'
                  ? 'rust'
                  : language === '.NET'
                    ? 'dotnet'
                    : ''
  if (runtimeModule) {
    pushNeed(services, runtimeModule, `${framework} 运行环境`, { runtime: true })
  }

  if (language !== 'PHP' && language !== 'Static') {
    pushNeed(services, 'nginx', '反向代理到本地端口，统一域名访问')
  } else {
    pushNeed(services, 'nginx', '站点与域名托管')
  }

  if (language === 'Node.js') {
    if (dep('pg') || dep('postgres') || dep('@prisma/client')) {
      pushNeed(services, 'postgresql', '依赖 pg / Prisma 数据访问')
    }
    if (dep('mysql2') || dep('mysql')) pushNeed(services, 'mysql', '工程依赖 MySQL 客户端')
    if (dep('mariadb')) pushNeed(services, 'mariadb', '工程依赖 MariaDB 客户端')
    if (dep('mongoose') || dep('mongodb')) pushNeed(services, 'mongodb', '工程依赖 MongoDB')
    if (dep('ioredis') || dep('redis') || dep('bullmq')) pushNeed(services, 'redis', '缓存 / 队列依赖 Redis')
    if (dep('@aws-sdk/client-s3') || dep('minio')) {
      pushNeed(services, 'rustfs', 'S3 兼容对象存储（可接云端或本地 RustFS）', { external: true })
      notes.push('检测到 S3 兼容存储依赖，可使用云端对象存储，或安装 RustFS 本地服务。')
    }
    if (dep('@supabase/supabase-js')) notes.push('检测到 Supabase，数据库可能是远程实例，本地 PostgreSQL 仅用于开发。')
  }
  if (language === 'PHP') {
    if (envText.match(/DB_CONNECTION\s*=\s*mysql/i)) pushNeed(services, 'mysql', '.env 使用 MySQL')
    if (envText.match(/DB_CONNECTION\s*=\s*pgsql/i)) pushNeed(services, 'postgresql', '.env 使用 PostgreSQL')
    if (phpDep('predis/predis') || envText.match(/REDIS_HOST/i)) pushNeed(services, 'redis', '缓存 / 队列依赖 Redis')
  }
  if (language === 'Python') {
    if (pythonText.match(/psycopg|asyncpg/i)) pushNeed(services, 'postgresql', 'Python 驱动连接 PostgreSQL')
    if (pythonText.match(/mysqlclient|pymysql/i)) pushNeed(services, 'mysql', 'Python 驱动连接 MySQL')
    if (pythonText.match(/redis|celery/i)) pushNeed(services, 'redis', '缓存 / 任务队列依赖 Redis')
  }
  if (language === 'Java') {
    if (gradleText.match(/mysql-connector/i)) pushNeed(services, 'mysql', 'JDBC 连接 MySQL')
    if (gradleText.match(/postgresql/i)) pushNeed(services, 'postgresql', 'JDBC 连接 PostgreSQL')
    if (gradleText.match(/spring-boot-starter-data-redis/i)) pushNeed(services, 'redis', 'Spring Data Redis')
  }
  if (language === 'Go') {
    if (goModText.match(/go-sql-driver\/mysql/i)) pushNeed(services, 'mysql', 'Go MySQL 驱动')
    if (goModText.match(/jackc\/pgx|lib\/pq/i)) pushNeed(services, 'postgresql', 'Go PostgreSQL 驱动')
    if (goModText.match(/go-redis/i)) pushNeed(services, 'redis', 'Go Redis 客户端')
  }
  if (language === 'Rust') {
    if (cargoText.match(/sqlx|tokio-postgres|diesel/i)) notes.push('Rust 工程可能使用数据库，请检查连接配置。')
  }

  const packageManager = has('pnpm-lock.yaml')
    ? 'pnpm'
    : has('yarn.lock')
      ? 'yarn'
      : has('bun.lockb') || has('bun.lock')
        ? 'bun'
        : has('package-lock.json')
          ? 'npm'
          : undefined
  if (packageManager) evidence.push(`${packageManager} lock`)

  const engine = String(pkg?.engines?.node ?? (has('.nvmrc') ? await readText(dir, '.nvmrc') : '')).trim()
  if (engine) evidence.push(`Node ${engine}`)

  const defaultPort =
    language === 'Node.js'
      ? framework === 'Next.js'
        ? 3000
        : 3000
      : framework === 'Laravel'
        ? 8000
        : framework === 'Django' || framework === 'FastAPI' || framework === 'Flask'
          ? 8000
          : language === 'Java'
            ? 8080
            : language === 'Go'
              ? 8080
              : undefined
  const port = detectPort([scriptText, envText, pkgText], defaultPort)

  return {
    path: dir,
    name: pkg?.name || dir.split(/[\\/]/).filter(Boolean).pop() || dir,
    framework,
    language,
    packageManager,
    engine,
    port,
    services,
    evidence,
    notes
  }
}
