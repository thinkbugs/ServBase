import { join } from 'path'
import { existsSync } from 'fs'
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

const NGROK_ZIP = 'https://bin.equinox.io/c/bNyj1mQVY4c/ngrok-v3-stable-windows-amd64.zip'
const NGROK_VERSION = '3-stable'

class Ngrok extends Base {
  constructor() {
    super()
    this.type = 'ngrok'
  }

  init() {
    this.pidPath = join(global.Server.BaseDir!, 'ngrok/ngrok.pid')
  }

  initConfig(): ForkPromise<string> {
    return new ForkPromise(async (resolve, reject, on) => {
      const baseDir = join(global.Server.BaseDir!, 'ngrok')
      await mkdirp(baseDir)
      const configFile = join(baseDir, 'ngrok.yml')
      if (!existsSync(configFile)) {
        on({
          'APP-On-Log': AppLog('info', I18nT('appLog.confInit'))
        })
        const content = `# Ngrok 客户端配置：在 https://dashboard.ngrok.com 获取 authtoken 后填入
version: "2"
authtoken: ""

tunnels:
  servbase-web:
    proto: http
    addr: 3000
    # 自定义域名（可选）：domain: your-name.ngrok.app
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
          I18nT('appLog.startServiceBegin', { service: `ngrok-${version.version}` })
        )
      })
      const baseDir = join(global.Server.BaseDir!, 'ngrok')
      const configFile = await this.initConfig().on(on)
      try {
        const res = await serviceStartSpawn({
          version,
          pidPath: this.pidPath,
          baseDir,
          bin: version.bin,
          execArgs: ['start', '--all', '--config', configFile],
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
      const appDir = join(global.Server.AppDir!, 'ngrok', NGROK_VERSION)
      const bin = join(appDir, 'ngrok.exe')
      const zip = join(global.Server.Cache!, `ngrok-${NGROK_VERSION}.zip`)
      const all: OnlineVersionItem[] = [
        {
          url: NGROK_ZIP,
          version: NGROK_VERSION,
          mVersion: '3',
          versionSort: '3.0.0',
          appDir,
          bin,
          zip,
          downloaded: existsSync(zip),
          installed: existsSync(bin),
          name: `ngrok-${NGROK_VERSION}`
        } as OnlineVersionItem
      ]
      resolve(all)
    })
  }

  allInstalledVersions(setup: any) {
    return new ForkPromise((resolve) => {
      if (!isWindows()) {
        resolve([])
        return
      }
      versionLocalFetch(setup?.ngrok?.dirs ?? [], 'ngrok.exe')
        .then(async (versions) => {
          const list = versionFilterSame(versions)
          const all = list.map((item) => {
            const command = `"${item.bin}" version`
            const reg = /(ngrok version )(\d+(\.\d+){1,4})/g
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
        resolve(await brewInfoJson(['ngrok']))
      } catch (e) {
        reject(e)
      }
    })
  }

  getConfigFiles(_version?: SoftInstalled): Array<{ name: string; path: string }> {
    const baseDir = join(global.Server.BaseDir!, 'ngrok')
    return [
      { name: 'ngrok.yml', path: join(baseDir, 'ngrok.yml') },
      { name: 'ngrok.yml.default', path: join(baseDir, 'ngrok.yml.default') }
    ]
  }

  getLogFiles(version?: SoftInstalled): Array<{ name: string; path: string }> {
    if (!version?.version) return []
    const baseDir = join(global.Server.BaseDir!, 'ngrok')
    const versionStr = version.version.trim()
    return [
      { name: 'start-out', path: join(baseDir, `ngrok-${versionStr}-start-out.log`) },
      { name: 'start-error', path: join(baseDir, `ngrok-${versionStr}-start-error.log`) }
    ]
  }
}

export default new Ngrok()
