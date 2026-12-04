import { join } from 'node:path'

const root = join(__dirname, '../..')

const dataRoot =
  process.env.SERVBASE_DATA_ROOT ??
  (process.platform === 'win32' && process.env.ProgramData
    ? join(process.env.ProgramData, 'ServBase')
    : join(process.env.APPDATA ?? join(process.env.USERPROFILE ?? '', 'AppData', 'Roaming'), 'ServBase'))

process.env.FLYENV_DATA_ROOT = process.env.FLYENV_DATA_ROOT ?? dataRoot
;(globalThis as any).__static =
  process.env.SERVBASE_STATIC ?? join(root, 'dist/electron/static')
;(globalThis as any).Server = {}
