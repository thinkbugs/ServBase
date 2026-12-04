import { reactive } from 'vue'
import { AppModules } from '@/core/App'
import type { AppModuleItem } from '@/core/type'

export const shellState = reactive({
  railCollapsed: false
})

export const LEAF_SECTIONS = new Set(['console', 'site'])

export const sectionKeyForPath = (path: string): string | null => {
  const flag = path.replace(/^\//, '')
  if (!flag) return null
  const item = AppModules.find((module) => module.typeFlag === flag)
  const type = item?.moduleType
  if (!type || LEAF_SECTIONS.has(type)) return null
  return type
}

export const builtInModules = () => {
  let platform = ''
  if (window.Server.isMacOS) platform = 'macOS'
  else if (window.Server.isWindows) platform = 'Windows'
  else if (window.Server.isLinux) platform = 'Linux'
  return AppModules.filter(
    (module: AppModuleItem) => (!module.platform || module.platform.includes(platform)) && module.aside
  )
}
