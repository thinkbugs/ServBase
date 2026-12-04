import { uuid } from './Index'
import { installTauriBridge } from '@/tauri/bridge'

// Bundlers may evaluate this module before the shell entry's bridge side effect;
// install it here so IPC construction always has FlyEnvNodeAPI.
installTauriBridge()

type IPCCallback = (...args: any) => void

class IPC {
  listens: { [key: string]: IPCCallback }
  private pending: { [key: string]: any[][] }

  constructor() {
    this.listens = {}
    this.pending = {}
    window.FlyEnvNodeAPI.ipcReceiveFromMain(
      (e: any, command: string, key: string, ...args: any) => {
        // Sensitivity belongs to the request identity, including late/duplicate
        // replies after the listener has gone away. No retained key cache needed.
        const sensitive = typeof key === 'string' && key.startsWith('IPC-Key-Sensitive-')
        if (sensitive) {
          console.log('ipcReceiveFromMain: ', command, key, '[sensitive]')
        } else {
          console.log('ipcReceiveFromMain: ', command, key, args)
        }
        if (this.listens[key]) {
          this.listens[key](key, ...args)
        } else if (this.listens[command]) {
          this.listens[command](command, ...args)
        } else {
          // 早到消息（如 Tauri 启动阶段的 APP-Ready-To-Show）先入队，注册监听后回放。
          const queue = (this.pending[key] ??= [])
          queue.push([key, ...args])
          if (queue.length > 200) queue.shift()
        }
      }
    )
  }

  private flush(key: string) {
    const queue = this.pending[key]
    if (!queue) return
    delete this.pending[key]
    for (const args of queue) {
      this.listens[key]?.(...args)
    }
  }

  /**
   * 注意: 返回的不是Promise 而是包含then的对象
   * @param command
   * @param args
   */
  private sendInternal(command: string, args: any[], log: boolean) {
    const key = (log ? 'IPC-Key-' : 'IPC-Key-Sensitive-') + uuid()
    if (log) {
      console.log('ipcSendToMain: ', command, key, args)
    }
    window.FlyEnvNodeAPI.ipcSendToMain(command, key, ...args)
    return {
      key,
      then: (callback: IPCCallback) => {
        this.listens[key] = callback
        this.flush(key)
      }
    }
  }
  send(command: string, ...args: any) {
    return this.sendInternal(command, args, true)
  }
  sendSensitive(command: string, ...args: any) {
    return this.sendInternal(command, args, false)
  }
  on(command: string) {
    return {
      then: (callback: IPCCallback) => {
        this.listens[command] = callback
        this.flush(command)
      }
    }
  }
  off(command: string) {
    delete this.listens[command]
  }
}
export default new IPC()
