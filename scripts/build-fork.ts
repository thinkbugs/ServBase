import { build } from 'esbuild'
import config from '../configs/esbuild.config.win'

await build(config.devFork)
