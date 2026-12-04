import { build as viteBuild } from 'vite'
import viteConfig from '../configs/vite.config'

await viteBuild(viteConfig.buildConfig)
