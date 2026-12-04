import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'

const root = resolve('.')
const resources = join(root, 'src-tauri/resources')
const runtimeDir = join(resources, 'runtime')
const appDir = join(resources, 'app')
const helperDir = join(resources, 'helper')

const run = (command, args) => {
  console.log(`> ${command} ${args.join(' ')}`)
  execFileSync(command, args, { cwd: root, stdio: 'inherit' })
}

run(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'scripts/build-lang.ts'])
run(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'scripts/build-fork.ts'])
run(process.execPath, ['scripts/build-sidecar.mjs'])
run(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'scripts/build-render.ts'])

rmSync(resources, { recursive: true, force: true })
mkdirSync(runtimeDir, { recursive: true })
mkdirSync(join(appDir, 'dist/electron'), { recursive: true })
mkdirSync(helperDir, { recursive: true })

cpSync(join(root, 'sidecar/dist/sidecar.cjs'), join(appDir, 'sidecar.cjs'))
cpSync(process.execPath, join(runtimeDir, 'node.exe'))
const tauriConfig = JSON.parse(readFileSync(join(root, 'src-tauri/tauri.conf.json'), 'utf8'))
const appPackage = {
  name: 'servbase-sidecar',
  productName: 'ServBase',
  version: tauriConfig.version ?? '0.1.0',
  private: true
}
writeFileSync(join(appDir, 'package.json'), `${JSON.stringify(appPackage, null, 2)}\n`)

cpSync(join(root, 'dist/electron/fork.mjs'), join(appDir, 'dist/electron/fork.mjs'))
cpSync(join(root, 'dist/electron/fork-chunks'), join(appDir, 'dist/electron/fork-chunks'), {
  recursive: true
})
cpSync(join(root, 'dist/electron/static'), join(appDir, 'dist/electron/static'), {
  recursive: true
})

const helper = join(root, 'src/helper-go/dist/flyenv-helper-windows-amd64-v1.exe')
if (!existsSync(helper)) throw new Error(`helper binary missing: ${helper}`)
cpSync(helper, join(helperDir, 'flyenv-helper.exe'))
cpSync(helper, join(helperDir, 'flyenv-helper-backup.exe'))

const productionModules = execFileSync(
  'npm',
  ['ls', '--omit=dev', '--parseable', '--all'],
  { cwd: root, encoding: 'utf8', shell: true, maxBuffer: 64 * 1024 * 1024 }
)
  .split(/\r?\n/)
  .filter(Boolean)
const modulesRoot = join(root, 'node_modules')
const nodeModulesTarget = join(appDir, 'node_modules')
let copied = 0
for (const modulePath of productionModules) {
  const rel = relative(modulesRoot, modulePath)
  if (!rel || rel.startsWith('..')) continue
  const target = join(nodeModulesTarget, rel)
  mkdirSync(dirname(target), { recursive: true })
  cpSync(modulePath, target, { recursive: true, dereference: true })
  copied += 1
}
console.log(`bundled ${copied} production packages`)
console.log(`tauri resources ready: ${resources}`)
