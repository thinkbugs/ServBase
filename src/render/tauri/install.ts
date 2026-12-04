import { installTauriBridge, notifyWebviewReady } from './bridge'

if (installTauriBridge()) {
  document.documentElement.classList.add('tauri-shell')
  notifyWebviewReady()
}
