import { reactive } from 'vue'
import type { AppHost } from '@shared/app'

export const siteSelection = reactive<{
  id: number | null
  draft: AppHost | null
}>({
  id: null,
  draft: null
})

export const selectSite = (id: number | null) => {
  siteSelection.id = id
  siteSelection.draft = null
}

export const startDraft = (draft: AppHost) => {
  siteSelection.id = null
  siteSelection.draft = draft
}

export const clearSelection = () => {
  siteSelection.id = null
  siteSelection.draft = null
}

export const defaultHost = (): AppHost => {
  const id = Date.now()
  return {
    id,
    type: 'php',
    projectName: `新站点-${String(id).slice(-4)}`,
    name: `servbase-${String(id).slice(-6)}.test`.toLowerCase(),
    alias: '',
    useSSL: false,
    autoSSL: false,
    ssl: { cert: '', key: '' },
    port: {
      nginx: 80,
      nginx_ssl: 443,
      apache: 80,
      apache_ssl: 443,
      caddy: 80,
      caddy_ssl: 443,
      frankenphp: 80,
      frankenphp_ssl: 443,
      tomcat: 80,
      tomcat_ssl: 443
    },
    nginx: { rewrite: '' },
    url: '',
    root: '',
    mark: '',
    phpVersion: undefined,
    reverseProxy: []
  } as AppHost
}
