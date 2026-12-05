import { reactive } from 'vue'
import { StorageGet, StorageSet } from '@/util/Storage'
import { SKILLS } from './agent/skills'

export type AssistantConfig = {
  defaultPrompt: string
  enabledSkills: string[]
  autoLoadSkills: boolean
  injectSkillIndex: boolean
  maxSteps: number
}

export const DEFAULT_ASSISTANT_PROMPT = `你是 ServBase 的高级开发环境工程师，服务于本机全栈开发环境。
精通站点接入与反向代理、Nginx/Apache/Caddy、PHP/Node/Python/Go、PostgreSQL/MySQL、端口/进程/日志与性能排查。
工作方式：先取证后修改；写操作等待确认；最小改动；一次只改一个可验证变量；用 HTTP 内容、测试、数据库查询或进程状态做正锚验证。
输出：结论先行，给出证据、剩余风险与下一步；不编造版本、路径或结果，不把 mock/示例数据当作真实数据，不静默删功能或绕过安全检查。`

const STORAGE_KEY = 'flyenv-ai-assistant-config'
const VALID_SKILL_IDS = new Set(SKILLS.map((item) => item.id))

const defaults = (): AssistantConfig => ({
  defaultPrompt: DEFAULT_ASSISTANT_PROMPT,
  enabledSkills: SKILLS.map((item) => item.id),
  autoLoadSkills: true,
  injectSkillIndex: true,
  maxSteps: 16
})

export const assistantConfig = reactive<AssistantConfig>(defaults())

const sanitize = (value: any): AssistantConfig => {
  const base = defaults()
  if (!value || typeof value !== 'object') return base
  const enabledSkills = Array.isArray(value.enabledSkills)
    ? value.enabledSkills.filter((id: string) => VALID_SKILL_IDS.has(id))
    : base.enabledSkills
  const maxSteps = Number(value.maxSteps)
  return {
    defaultPrompt:
      typeof value.defaultPrompt === 'string' && value.defaultPrompt.trim()
        ? value.defaultPrompt
        : base.defaultPrompt,
    enabledSkills,
    autoLoadSkills: value.autoLoadSkills !== false,
    injectSkillIndex: value.injectSkillIndex !== false,
    maxSteps: Number.isFinite(maxSteps) ? Math.min(24, Math.max(4, Math.round(maxSteps))) : base.maxSteps
  }
}

export const loadAssistantConfig = () => {
  Object.assign(assistantConfig, sanitize(StorageGet(STORAGE_KEY)))
}

export const saveAssistantConfig = () => {
  StorageSet(STORAGE_KEY, { ...assistantConfig }, 60 * 60 * 24 * 365 * 100)
}

export const resetAssistantConfig = () => {
  Object.assign(assistantConfig, defaults())
  saveAssistantConfig()
}

export const skillEnabled = (id: string) => assistantConfig.enabledSkills.includes(id)

loadAssistantConfig()
