import { createServer } from 'vite'
import viteConfig from '../configs/vite.config'

const server = await createServer({
  ...viteConfig.serverConfig,
  configFile: false
})
await server.listen()
server.printUrls()
