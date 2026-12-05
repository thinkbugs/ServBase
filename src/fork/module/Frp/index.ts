import { join } from 'path'
import { existsSync } from 'fs'
import axios from 'axios'
import { Base } from '../Base'
import type { OnlineVersionItem, SoftInstalled } from '@shared/app'
import { ForkPromise } from '@shared/ForkPromise'
import { I18nT } from '@lang/runtime'
import {
  AppLog,
  brewInfoJson,
  mkdirp,
  moveChildDirToParent,
  remove,
  versionBinVersion,
  versionFilterSame,
  versionFixed,
  versionLocalFetch,
  versionSort,
  writeFile,
  zipUnpack
} from '../../Fn'
import TaskQueue from '../../TaskQueue'
import { serviceStartSpawn } from '../../util/ServiceStart'
import { isWindows } from '@shared/utils'

const FALLBACK_VERSIONS = ['0.72.0', '0.71.1', '0.71.0', '0.70.0']

class Frp extends Base {
  constructor() {
    super()
    this.type = 'frp'
  }

  init() {
    this.pidPath = join(global.Server.BaseDir!, 'frp/frp.pid')
  }

  initConfig(): ForkPromise<string> {
    return new ForkPromise(async (resolve, reject, on) => {
      const baseDir = join(global.Server.BaseDir!, 'frp')
      await mkdirp(baseDir)
      const configFile = join(baseDir, 'frpc.toml')
      if (!existsSync(configFile)) {
        on({
          'APP-On-Log': AppLog('info', I18nT('appLog.confInit'))
        })
        const content = `# FRP 客户端配置：将 serverAddr / serverPort / auth.token 改为你的服务端配置
serverAddr = "127.0.0.1"
serverPort = 7000

auth.method = "token"
auth.token = ""

# 将本地 3000 端口映射到服务端的 6000 端口
[[proxies]]
name = "servbase-web"
type = "tcp"
localIP = "127.0.0.1"
localPort = 3000
remotePort = 6000
`
        await writeFile(configFile, content)
        await writeFile(`${configFile}.default`, content)
        on({
          'APP-On-Log': AppLog('info', I18nT('appLog.confInitSuccess', { file: configFile }))
        })
      }
      resolve(configFile)
    })
  }

  _startServer(version: SoftInstalled) {
    return new ForkPromise(async (resolve, reject, on) => {
      on({
        'APP-On-Log': AppLog(
          'info',
          I18nT('appLog.startServiceBegin', { service: `frp-${version.version}` })
        )
      })
      const baseDir = join(global.Server.BaseDir!, 'frp')
      const configFile = await this.initConfig().on(on)
      try {
        const res = await serviceStartSpawn({
          version,
          pidPath: this.pidPath,
          baseDir,
          bin: version.bin,
          execArgs: ['-c', configFile],
          on
        })
        resolve(res)
      } catch (e: any) {
        reject(e)
      }
    })
  }

  fetchAllOnlineVersion() {
    return new ForkPromise(async (resolve) => {
      const build = (list: Array<{ version: string; url: string }>) => {
        const all: OnlineVersionItem[] = list.map(({ version, url }) => {
          const appDir = join(global.Server.AppDir!, 'frp', version)
          const bin = join(appDir, 'frpc.exe')
          const zip = join(global.Server.Cache!, `frp-${version}.zip`)
          return {
            url,
            version,
            mVersion: version,
            versionSort: version,
            appDir,
            bin,
            zip,
            downloaded: existsSync(zip),
            installed: existsSync(bin),
            name: `frp-${version}`
          } as OnlineVersionItem
        })
        resolve(all)
      }
      try {
        const res = await axios({
          url: 'https://api.github.com/repos/fatedier/frp/releases?per_page=20',
          method: 'get',
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': 'ServBase'
          },
          timeout: 30000,
          proxy: this.getAxiosProxy()
        })
        const releases: any[] = Array.isArray(res.data) ? res.data : []
        const list = releases
          .map((release) => {
            const version = String(release?.tag_name ?? '').replace(/^v/i, '')
            const asset = (release?.assets ?? []).find((item: any) =>
              /windows_amd64\.zip$/i.test(String(item?.name ?? ''))
            )
            return asset?.browser_download_url
              ? { version, url: `https://ghfast.top/${asset.browser_download_url}` }
              : null
          })
          .filter(Boolean) as Array<{ version: string; url: string }>
        if (list.length) {
          build(list)
          return
        }
        throw new Error('empty release list')
      } catch {
        build(
          FALLBACK_VERSIONS.map((version) => ({
            version,
            url: `https://ghfast.top/https://github.com/fatedier/frp/releases/download/v${version}/frp_${version}_windows_amd64.zip`
          }))
        )
      }
    })
  }

  allInstalledVersions(setup: any) {
    return new ForkPromise((resolve) => {
      if (!isWindows()) {
        resolve([])
        return
      }
      versionLocalFetch(setup?.frp?.dirs ?? [], 'frpc.exe')
        .then(async (versions) => {
          const list = versionFilterSame(versions)
          const all = list.map((item) => {
            const command = `"${item.bin}" -v`
            const reg = /(\d+(\.\d+){1,4})/g
            return TaskQueue.run(versionBinVersion, item.bin, command, reg)
          })
          return Promise.all(all).then((rows) => ({ list, rows }))
        })
        .then(({ list, rows }) => {
          rows.forEach((v, i) => {
            const { error, version } = v
            const num = version
              ? Number(versionFixed(version).split('.').slice(0, 2).join(''))
              : null
            Object.assign(list[i], {
              version,
              num,
              enable: version !== null,
              error
            })
          })
          resolve(versionSort(list))
        })
        .catch(() => resolve([]))
    })
  }

  async _installSoftHandle(row: any): Promise<void> {
    await remove(row.appDir)
    await mkdirp(row.appDir)
    await zipUnpack(row.zip, row.appDir)
    await moveChildDirToParent(row.appDir)
  }

  brewinfo() {
    return new ForkPromise(async (resolve, reject) => {
      try {
        resolve(await brewInfoJson(['frp']))
      } catch (e) {
        reject(e)
      }
    })
  }

  getConfigFiles(_version?: SoftInstalled): Array<{ name: string; path: string }> {
    const baseDir = join(global.Server.BaseDir!, 'frp')
    return [
      { name: 'frpc.toml', path: join(baseDir, 'frpc.toml') },
      { name: 'frpc.toml.default', path: join(baseDir, 'frpc.toml.default') }
    ]
  }

  getLogFiles(version?: SoftInstalled): Array<{ name: string; path: string }> {
    if (!version?.version) return []
    const baseDir = join(global.Server.BaseDir!, 'frp')
    const versionStr = version.version.trim()
    return [
      { name: 'start-out', path: join(baseDir, `frp-${versionStr}-start-out.log`) },
      { name: 'start-error', path: join(baseDir, `frp-${versionStr}-start-error.log`) }
    ]
  }
}

export default new Frp()
