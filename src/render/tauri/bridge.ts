interface TauriInternals {
  invoke: (
    command: string,
    args?: Record<string, unknown>,
    options?: Record<string, unknown>
  ) => Promise<unknown>
  transformCallback: (callback: (payload: unknown) => void, once?: boolean) => number
}

declare global {
  interface Window {
    __TAURI_INTERNALS__?: TauriInternals
  }
}

type Consumer = (event: any, command: string, key: string, ...args: any[]) => void

export const isTauri = () =>
  typeof window !== 'undefined' && !!window.__TAURI_INTERNALS__

export function invokeTauri<T = unknown>(
  command: string,
  args?: Record<string, unknown>
): Promise<T> {
  const internals = window.__TAURI_INTERNALS__
  if (!internals) return Promise.reject(new Error('Not running inside Tauri'))
  return internals.invoke(command, args) as Promise<T>
}

let consumer: Consumer | null = null
const earlyEvents: Array<{ command: string; key: string; args: any[] }> = []
let listenReady: Promise<unknown> | null = null

function dispatch(payload: any) {
  const command = payload?.command ?? ''
  const key = payload?.key ?? command
  const args = payload?.args ?? []
  if (!consumer) {
    earlyEvents.push({ command, key, args })
    return
  }
  consumer(null, command, key, ...args)
}

function flush() {
  if (!consumer) return
  for (const event of earlyEvents.splice(0)) {
    consumer(null, event.command, event.key, ...event.args)
  }
}

export function listenTauri(event: string, handler: (payload: any) => void): void {
  const internals = window.__TAURI_INTERNALS__
  if (!internals) return
  const callbackId = internals.transformCallback((message: any) => {
    handler(message?.payload)
  }, false)
  void internals.invoke('plugin:event|listen', {
    event,
    target: { kind: 'Any' },
    handler: callbackId
  })
}

export function notifyWebviewReady(): void {
  const run = () => {
    void invokeTauri('webview_ready').catch((error) => {
      console.warn('[tauri] webview_ready failed', error)
    })
  }
  if (listenReady) void listenReady.then(run, run)
  else run()
}

export function installTauriBridge(): boolean {
  if (!isTauri()) return false
  if (window.FlyEnvNodeAPI) return true
  const internals = window.__TAURI_INTERNALS__!
  window.FlyEnvNodeAPI = {
    ipcSendToMain(command: string, key: string, ...args: any[]) {
      void internals.invoke('ipc_send', { command, key, args })
    },
    ipcReceiveFromMain(callback: Consumer) {
      consumer = callback
      flush()
    },
    showFilePath() {
      return ''
    },
    getSystemFonts() {
      return Promise.resolve([])
    }
  }
  const callbackId = internals.transformCallback((message: any) => {
    dispatch(message?.payload)
  }, false)
  listenReady = internals.invoke('plugin:event|listen', {
    event: 'ipc://from-main',
    target: { kind: 'Any' },
    handler: callbackId
  })
  return true
}
