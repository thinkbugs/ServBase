import { build } from 'esbuild'
import { resolve } from 'node:path'

await build({
  entryPoints: [resolve('sidecar/src/index.ts')],
  outfile: resolve('sidecar/dist/sidecar.cjs'),
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  bundle: true,
  sourcemap: true,
  logLevel: 'info',
  alias: {
    electron: resolve('sidecar/src/shims/electron.ts'),
    '@shared': resolve('src/shared'),
    '@lang': resolve('src/lang'),
    '@/util/markdown/markdown': resolve('sidecar/src/shims/markdown.ts')
  },
  external: [
    'sharp',
    'node-pty',
    '@xpf0000/node-window-manager',
    '7zip-min-electron',
    '7zip-bin'
  ]
})
