import { Base } from '../Base'
import { machineId } from '../../Fn'
import { ForkPromise } from '@shared/ForkPromise'
import { arch } from 'os'
import axios from 'axios'
import { publicDecrypt } from 'crypto'
import { appDebugLog, isLinux, isMacOS, isWindows } from '@shared/utils'
import { compareVersions } from '@shared/compare-versions'
import type { SoftInstalled } from '@shared/app'
import { GitHubAccountService } from './GitHubAccount'
import { getLicensePublicKey } from '@shared/license'

class App extends Base {
  private readonly githubAccount = new GitHubAccountService()

  constructor() {
    super()
  }

  githubUserFetch() {
    return new ForkPromise(async (resolve) => {
      resolve(await this.githubAccount.fetchUser(global.Server.UserUUID ?? ''))
    })
  }

  githubLicenseFetch() {
    return new ForkPromise(async (resolve) => {
      resolve(await this.githubAccount.fetchLicenses(global.Server.UserUUID ?? ''))
    })
  }

  githubLicenseDelete(uuid: string, license: string) {
    return new ForkPromise(async (resolve) => {
      resolve(await this.githubAccount.deleteBinding(global.Server.UserUUID ?? '', uuid, license))
    })
  }

  githubLicenseAdd(uuid: string, license: string) {
    return new ForkPromise(async (resolve) => {
      resolve(await this.githubAccount.addBinding(global.Server.UserUUID ?? '', uuid, license))
    })
  }

  private getRSAKey() {
    return getLicensePublicKey()
  }

  start(version: string) {
    return new ForkPromise(async (resolve, reject) => {
      const uuid_new = await machineId()
      const uuid = '#########'

      let os = ''
      if (isWindows()) {
        os = `Windows ${arch()}`
      } else if (isMacOS()) {
        os = `macOS ${arch()}`
      } else {
        os = `Linux ${arch()}`
      }

      const data = {
        uuid,
        uuid_new,
        os,
        version
      }

      console.log('data: ', data)
      axios({
        url: 'https://api.one-env.com/api/app/start',
        method: 'post',
        data,
        proxy: this.getAxiosProxy()
      })
        .then((res) => {
          if (res?.data?.code === 200) {
            const license = res?.data?.data?.license ?? ''
            resolve({
              'APP-Licenses-Code': license
            })
            return
          }

          resolve(true)
        })
        .catch((err) => {
          reject(err)
        })
    })
  }

  feedback(info: any) {
    return new ForkPromise(async (resolve, reject) => {
      const uuid = await machineId()

      const data = {
        uuid,
        ...info
      }

      console.log('data: ', data)

      axios({
        url: 'https://api.one-env.com/api/app/feedback_app',
        method: 'post',
        data,
        proxy: this.getAxiosProxy()
      })
        .then(() => {
          resolve(true)
        })
        .catch((e) => {
          reject(e)
        })
    })
  }

  licensesInit() {
    return new ForkPromise(async (resolve, reject, on) => {
      let uuid = ''
      try {
        uuid = await machineId()
      } catch (e) {
        appDebugLog(`[machineId][error]`, `${e}`).catch()
      }
      const data = {
        requestSuccess: false,
        uuid,
        activeCode: '',
        isActive: false
      }

      this.licensesState()
        .then((res) => {
          Object.assign(data, res)
          data.requestSuccess = true
          on({
            'APP-Licenses-Code': data?.activeCode ?? ''
          })
          resolve(data)
        })
        .catch(() => {
          data.requestSuccess = false
          const license = global.Server?.Licenses
          if (license) {
            const uid = publicDecrypt(
              this.getRSAKey(),
              Buffer.from(license, 'base64') as any
            ).toString('utf-8')
            data.isActive = uid === uuid
            data.activeCode = data.isActive ? license : ''
          }
          resolve(data)
        })
    })
  }

  licensesState() {
    return new ForkPromise(async (resolve, reject, on) => {
      const uuid = await machineId()
      const obj = {
        uuid,
        activeCode: '',
        isActive: false
      }
      axios({
        url: 'https://api.one-env.com/api/app/active_code_info',
        method: 'post',
        data: {
          uuid
        },
        proxy: this.getAxiosProxy()
      })
        .then((res) => {
          console.log('licensesState res: ', res)
          const data = res?.data?.data ?? {}
          obj.activeCode = data?.code ?? ''
          if (obj.activeCode) {
            const uid = publicDecrypt(
              this.getRSAKey(),
              Buffer.from(obj.activeCode, 'base64') as any
            ).toString('utf-8')
            obj.isActive = uid === uuid

            on({
              'APP-Licenses-Code': obj.isActive ? obj.activeCode : ''
            })
          } else {
            on({
              'APP-Licenses-Code': ''
            })
          }
          resolve(obj)
        })
        .catch((e) => {
          console.log('licensesState err: ', e)
          reject(e)
        })
    })
  }

  licensesRequest(message: string) {
    return new ForkPromise(async (resolve, reject) => {
      const uuid = await machineId()
      const user_uuid = global.Server?.UserUUID ?? ''
      axios({
        url: 'https://api.one-env.com/api/app/active_code_request',
        method: 'post',
        data: {
          uuid,
          user_uuid,
          message
        },
        proxy: this.getAxiosProxy()
      })
        .then(() => {
          resolve(true)
        })
        .catch((e) => {
          reject(e)
        })
    })
  }

  checkAppVersionUpdate() {
    return new ForkPromise(async (resolve, reject) => {
      try {
        const res = await axios({
          url: 'https://api.github.com/repos/thinkbugs/ServBase/releases/latest',
          method: 'get',
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': 'ServBase'
          },
          proxy: this.getAxiosProxy()
        })
        const release = res.data ?? {}
        const version = String(release.tag_name ?? release.name ?? '').replace(/^v/i, '')
        if (!version) throw new Error('GitHub release has no version tag')
        const check = compareVersions(version, global.Server.APPVersion)
        const a = arch()
        const exts = isMacOS() ? ['.dmg'] : isLinux() ? ['.deb', '.rpm', '.appimage'] : ['.exe', '.msi']
        const assets = Array.isArray(release.assets) ? release.assets : []
        const asset = assets.find((item: any) => {
          const name = String(item?.name ?? '').toLowerCase()
          if (!exts.some((ext) => name.endsWith(ext))) return false
          return a === 'x64' || name.includes(a.toLowerCase())
        })
        const url =
          asset?.browser_download_url ||
          release.html_url ||
          'https://github.com/thinkbugs/ServBase/releases'
        resolve({
          app: global.Server.APPVersion,
          online: version,
          check,
          url
        })
      } catch (e: any) {
        if (e?.response?.status === 404) {
          resolve({
            app: global.Server.APPVersion,
            online: global.Server.APPVersion,
            check: 0,
            url: 'https://github.com/thinkbugs/ServBase/releases'
          })
          return
        }
        reject(e)
      }
    })
  }

  getConfigFiles(_version?: SoftInstalled): Array<{ name: string; path: string }> {
    // App 模块负责启动上报/许可证/更新检查，不管理任何服务的配置文件
    return []
  }

  getLogFiles(_version?: SoftInstalled): Array<{ name: string; path: string }> {
    // App 模块没有独立的运行时日志文件
    return []
  }
}

export default new App()
