import { resolve } from 'node:path'
import { buildLanguageAssets } from './build-language-assets'

await buildLanguageAssets({
  sourceRoot: resolve('src/lang'),
  outputRoot: resolve('dist/electron/static/lang')
})
console.log('language assets rebuilt')
