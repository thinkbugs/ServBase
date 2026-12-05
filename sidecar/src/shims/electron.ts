import { execFile, fork, spawn } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { existsSync, mkdirSync, statSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const here = __dirname

export const dataRoot =
  process.env.SERVBASE_DATA_ROOT ??
  (process.platform === 'win32' && process.env.ProgramData
    ? join(process.env.ProgramData, 'ServBase')
    : join(process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'), 'ServBase'))

mkdirSync(dataRoot, { recursive: true })

const folder = (name: string) => join(homedir(), name)

const paths: Record<string, string> = {
  home: homedir(),
  appData: dataRoot,
  userData: dataRoot,
  sessionData: join(dataRoot, 'session'),
  temp: tmpdir(),
  exe: process.execPath,
  desktop: folder('Desktop'),
  documents: folder('Documents'),
  downloads: folder('Downloads'),
  music: folder('Music'),
  pictures: folder('Pictures'),
  videos: folder('Videos'),
  recent: dataRoot,
  logs: join(dataRoot, 'logs'),
  crashDumps: join(dataRoot, 'crashDumps'),
  module: here,
  assets: here,
  userCache: join(dataRoot, 'cache'),
  appDataHome: dataRoot
}

let appVersion = '0.1.0'
try {
  const pkg = JSON.parse(
    require('node:fs').readFileSync(resolve(here, '../../package.json'), 'utf8')
  )
  appVersion = pkg.version ?? appVersion
} catch {
  /* ignore */
}

export const app = {
  getPath(name: string): string {
    return paths[name] ?? dataRoot
  },
  getVersion: () => appVersion,
  getName: () => 'ServBase',
  getAppPath: () => dataRoot,
  isPackaged: false,
  on() {},
  once() {},
  whenReady: () => Promise.resolve(),
  quit() {},
  exit() {},
  setAppUserModelId() {},
  setLoginItemSettings() {},
  getLoginItemSettings: () => ({ openAtLogin: false }),
  requestSingleInstanceLock: () => true,
  releaseSingleInstanceLock() {},
  addRecentDocument() {},
  clearRecentDocuments() {},
  getLocale: () => 'zh-CN',
  getSystemLocale: () => 'zh-CN'
}

const toWindowsPath = (path: string) =>
  process.platform === 'win32' ? path.split('/').join('\\') : path

export const shell = {
  openExternal(url: string) {
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref()
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref()
    }
    return Promise.resolve()
  },
  openPath(path: string) {
    if (!path) return Promise.resolve('Empty path')
    const target = toWindowsPath(path)
    if (!existsSync(target)) return Promise.resolve(`Path not found: ${target}`)
    if (process.platform === 'win32') {
      spawn('explorer.exe', [target], { detached: true, stdio: 'ignore' }).unref()
    } else {
      spawn('xdg-open', [target], { detached: true, stdio: 'ignore' }).unref()
    }
    return Promise.resolve('')
  },
  showItemInFolder(path: string) {
    if (!path) return
    const target = toWindowsPath(path)
    if (process.platform === 'win32') {
      spawn('explorer.exe', [`/select,${target}`], { detached: true, stdio: 'ignore' }).unref()
    }
  }
}

const runPowerShell = (script: string) =>
  new Promise<{ canceled: boolean; filePaths: string[] }>((resolvePromise) => {
    if (process.platform !== 'win32') {
      resolvePromise({ canceled: true, filePaths: [] })
      return
    }
    execFile(
      'powershell.exe',
      ['-NoProfile', '-STA', '-Command', script],
      { windowsHide: true, encoding: 'utf8', maxBuffer: 1024 * 1024 },
      (error, stdout) => {
        const filePaths = String(stdout ?? '')
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean)
        resolvePromise({ canceled: !!error || filePaths.length === 0, filePaths })
      }
    )
  })

const psPrelude = [
  "$ErrorActionPreference='Stop'",
  '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8',
  'Add-Type -AssemblyName System.Windows.Forms',
  'Add-Type -AssemblyName System.Drawing'
].join('; ')

const psString = (value: string) => `'${value.split("'").join("''")}'`

export const dialog = {
  // AppNodeFn 兼容 Electron 方式传入 (parentWindow, options)；这里只关心 options。
  async showOpenDialog(parentOrOptions: any = {}, maybeOptions?: any) {
    const options = maybeOptions ?? parentOrOptions ?? {}
    const properties: string[] = Array.isArray(options?.properties) ? options.properties : []
    const title = String(options?.title ?? '选择目录')
    const defaultPath = toWindowsPath(String(options?.defaultPath ?? ''))
    const defaultExists = !!defaultPath && existsSync(defaultPath)
    const defaultIsDir = defaultExists && statSync(defaultPath).isDirectory()
    const initialDir = defaultExists ? (defaultIsDir ? defaultPath : dirname(defaultPath)) : ''
    const initialFile = defaultExists && !defaultIsDir ? defaultPath : ''
    if (process.platform === 'win32') {
      if (properties.includes('openDirectory')) {
        const script = [
          psPrelude,
          '$owner=New-Object System.Windows.Forms.Form',
          '$owner.ShowInTaskbar=$false',
          '$owner.FormBorderStyle=[System.Windows.Forms.FormBorderStyle]::None',
          '$owner.Opacity=0',
          '$owner.StartPosition=[System.Windows.Forms.FormStartPosition]::CenterScreen',
          `$owner.Text=${psString(title)}`,
          '$owner.Show()',
          '$f=New-Object System.Windows.Forms.FolderBrowserDialog',
          `$f.Description=${psString(title)}`,
          `$f.SelectedPath=${psString(initialDir)}`,
          '$f.ShowNewFolderButton=$true',
          'if($f.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK){[Console]::Out.WriteLine($f.SelectedPath)}',
          '$owner.Close()',
          '$owner.Dispose()'
        ].join('; ')
        return runPowerShell(script)
      }
      const multi = properties.includes('multiSelections')
      const filters = Array.isArray(options?.filters)
        ? options.filters
            .filter((item: any) => item && Array.isArray(item.extensions) && item.extensions.length)
            .map(
              (item: any) =>
                `${item.name ?? 'Files'}|${item.extensions.map((ext: string) => `*.${ext}`).join(';')}`
            )
            .join('|')
        : ''
      const script = [
        psPrelude,
        '$owner=New-Object System.Windows.Forms.Form',
        '$owner.TopMost=$true',
        '$f=New-Object System.Windows.Forms.OpenFileDialog',
        `$f.Title=${psString(title)}`,
        ...(filters ? [`$f.Filter=${psString(filters)}`] : []),
        ...(initialDir ? [`$f.InitialDirectory=${psString(initialDir)}`] : []),
        ...(initialFile ? [`$f.FileName=${psString(initialFile)}`] : []),
        '$f.CheckFileExists=$true',
        '$f.CheckPathExists=$true',
        `$f.Multiselect=${multi ? '$true' : '$false'}`,
        'if($f.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK){[Console]::Out.Write(($f.FileNames -join [Environment]::NewLine))}',
        '$owner.Dispose()'
      ].join('; ')
      return runPowerShell(script)
    }
    return { canceled: true, filePaths: [] as string[] }
  },
  showSaveDialog: () => Promise.resolve({ canceled: true, filePath: undefined }),
  showMessageBox: () => Promise.resolve({ response: 0, checkboxChecked: false })
}

let clipboardText = ''
export const clipboard = {
  readText: () => clipboardText,
  writeText: (text: string) => {
    clipboardText = text
  }
}

export const nativeTheme = {
  shouldUseDarkColors: false,
  themeSource: 'system',
  on() {},
  removeListener() {}
}

const ipcListeners = new Map<string, Set<(...args: any[]) => void>>()

export const ipcMain = {
  on(event: string, listener: (...args: any[]) => void) {
    let set = ipcListeners.get(event)
    if (!set) {
      set = new Set()
      ipcListeners.set(event, set)
    }
    set.add(listener)
  },
  once(event: string, listener: (...args: any[]) => void) {
    ipcMain.on(event, listener)
  },
  handle() {},
  removeAllListeners(event?: string) {
    if (event) ipcListeners.delete(event)
    else ipcListeners.clear()
  },
  removeHandler() {},
  emit(event: string, ...args: any[]) {
    for (const listener of ipcListeners.get(event) ?? []) {
      listener(...args)
    }
  }
}

export class BrowserWindow {
  static getAllWindows() {
    return []
  }
  static getFocusedWindow() {
    return null
  }
  webContents = { send() {}, on() {}, openDevTools() {}, closeDevTools() {} }
  isMinimized() {
    return false
  }
  isMaximized() {
    return false
  }
  restore() {}
  show() {}
  hide() {}
  focus() {}
  close() {}
  destroy() {}
  minimize() {}
  maximize() {}
  setBounds() {}
  getBounds() {
    return { x: 0, y: 0, width: 1200, height: 800 }
  }
  on() {}
}

class UtilityChild extends EventEmitter {
  readonly pid?: number
  constructor(public readonly process: any) {
    super()
    this.pid = process.pid
  }
  postMessage(message: any) {
    try {
      return this.process.send(message)
    } catch {
      return false
    }
  }
  kill() {
    try {
      this.process.kill()
    } catch {
      /* ignore */
    }
  }
}

export const utilityProcess = {
  fork(file: string, args: string[] = [], options: any = {}) {
    const child = fork(file, args, {
      stdio: ['ignore', 'pipe', 'inherit', 'ipc'],
      env: { ...process.env, ...(options.env ?? {}) },
      cwd: options.cwd
    })
    const wrapper = new UtilityChild(child)
    child.on('message', (message) => wrapper.emit('message', message))
    child.on('exit', (code) => wrapper.emit('exit', code))
    child.on('error', (error) => wrapper.emit('error', 'FatalError', '', `${error}`))
    setImmediate(() => wrapper.emit('spawn'))
    return wrapper
  }
}

export const Menu = {
  buildFromTemplate: () => ({ popup() {}, closePopup() {} }),
  setApplicationMenu() {},
  getApplicationMenu: () => null
}

export const desktopCapturer = {
  getSources: async () => [] as unknown[]
}

export const globalShortcut = {
  register: () => true,
  unregister: () => {},
  unregisterAll: () => {},
  isRegistered: () => false
}

export const nativeImage = {
  createFromDataURL: () => ({ isEmpty: () => true, toPNG: () => Buffer.alloc(0) }),
  createFromPath: () => ({ isEmpty: () => true }),
  createEmpty: () => ({ isEmpty: () => true })
}

export const screen = {
  getPrimaryDisplay: () => ({ bounds: { x: 0, y: 0, width: 1920, height: 1080 } }),
  getAllDisplays: () => [{ bounds: { x: 0, y: 0, width: 1920, height: 1080 } }]
}

export default {
  app,
  shell,
  dialog,
  clipboard,
  nativeTheme,
  ipcMain,
  BrowserWindow,
  utilityProcess,
  Menu,
  screen
}
