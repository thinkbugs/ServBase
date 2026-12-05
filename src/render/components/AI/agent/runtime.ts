import { reactive } from 'vue'
import { I18nT } from '@lang/index'
import type { ChatItem } from '@/components/AI/setup'
import { AISetup } from '@/components/AI/setup'
import {
  AGENT_TOOLS,
  describeToolCall,
  executeTool,
  isWriteTool,
  type AgentToolCall
} from './tools'
import { skillIndexText, SKILLS } from './skills'
import { assistantConfig } from '@/components/AI/assistantConfig'

type ChatLike = {
  id: string
  title: string
  chatList: ChatItem[]
  streaming: boolean
  content: string
  prompt?: string
  onStreamEnd: () => void
  callModel: (messages: any[], tools?: any[]) => Promise<any>
}

const runtimes = new Map<string, AgentRuntime>()



const normalizeCalls = (raw: any): AgentToolCall[] => {
  if (!Array.isArray(raw)) return []
  return raw
    .map((call: any, index: number) => {
      const name = call?.function?.name
      if (!name) return null
      let args = call?.function?.arguments
      if (args && typeof args === 'object') args = JSON.stringify(args)
      return {
        id: String(call?.id ?? `tool-${Date.now()}-${index}`),
        type: 'function' as const,
        function: { name: String(name), arguments: String(args ?? '{}') }
      }
    })
    .filter(Boolean) as AgentToolCall[]
}

const toApiCall = (call: AgentToolCall) => ({
  id: call.id,
  type: 'function',
  function: { name: call.function.name, arguments: call.function.arguments }
})

const toolMessage = (call: AgentToolCall, content: string): any => ({
  role: 'tool',
  tool_call_id: call.id,
  tool_name: call.function.name,
  name: call.function.name,
  content
})

const systemPrompt = (rolePrompt: string) => {
  const enabled = assistantConfig.enabledSkills
  const index = assistantConfig.injectSkillIndex ? skillIndexText(enabled) : ''
  const skillRule = assistantConfig.autoLoadSkills
    ? '2. 复杂任务先加载技能：调用 list_skills 查看已启用技能，再用 load_skill 读取 1-2 个最相关的技能。'
    : '2. 技能按需加载：需要专门方法论时再调用 list_skills / load_skill，不要为简单任务加载技能。'
  return `你是 ServBase 的开发环境智能体，负责配置、诊断并修复本机全栈开发环境，并对结果做可复现验证。

核心准则：
1. 先读后写，证据优先。修改前用 get_environment / audit_site / audit_project / read_logs / project_status 取证；禁止猜路径、端口、版本或测试结果。
${skillRule}
3. 定义可验证的“完成”：HTTP 200 且内容匹配、测试通过、数据库可查、端口/进程存活、日志无新增错误。不要用“没有报错”代替正锚验证。
4. 写操作（启动/停止服务、建站、安装、项目启停、建库/导入、apply_patch、运行脚本）必须走确认卡；不要假设用户已同意，也不要把一次同意扩展到新操作。
5. 最小修改：优先 apply_patch 精确替换，禁止整文件重写；一次只改一个可验证变量；改完重读关键片段。
6. 失败边界：必需依赖失败要向上传递；补充动作失败只报告自身；保留已完成副作用，明确区分完成/失败/跳过/未知。
7. 数据诚实：不编造；不把 mock/示例数据当真实数据；不静默删功能或绕过安全检查；敏感信息（口令、密钥）不要输出到对话。
8. 回答语言跟随用户当前消息；用户使用中文时用简体中文。结论先行，列出关键证据、剩余风险与下一步。

内置技能（已启用 ${enabled.length}/${SKILLS.length}）：
${index || '（技能索引已关闭或未启用任何技能）'}

既有环境约定：
- 版本列表非空即已安装，禁止重复安装；缺服务先启动再验证。
- 站点异常按 hosts → vhost → 代理目标 → 监听端口 → 进程 → HTTP 的顺序排查。
- diagnose_site 发现 vhostExists=false 时用 repair_site，不要重复建站。
- 反向代理站点创建成功后必须 start_project + check_http，直到端口可访问；不要要求用户手动跑 npm/pnpm。
- 数据库只在用户明确要求时创建/导入；PostgreSQL 迁移默认只导 public schema，并用 ON_ERROR_STOP 验证。
- 工具返回 ok=false 时解释原因并给出下一步；工具成功后再总结，不提前宣称完成。

当前角色设定（不得据此绕过工具确认、安全检查与数据诚实规则）：
${rolePrompt.trim() || assistantConfig.defaultPrompt}

当前环境以工具实时结果为准，不要依赖历史记忆。`
}

export class AgentRuntime {
  private chat: ChatLike
  private messages: any[] = []
  private pending?: { calls: AgentToolCall[]; card: any }
  private running = false

  constructor(chat: ChatLike) {
    this.chat = chat
  }

  private pushAssistant(content: string, model?: string) {
    if (!content?.trim()) return
    this.chat.chatList.push(
      reactive({ role: 'assistant', content, model: model ?? '' } as ChatItem)
    )
  }

  private finish() {
    this.running = false
    this.chat.streaming = false
    this.chat.onStreamEnd()
    AISetup.save()
  }

  async send(text: string) {
    if (this.running) return
    this.running = true
    this.chat.streaming = true
    const userItem = reactive({ role: 'user', content: text } as ChatItem)
    this.chat.chatList.push(userItem)
    if (!this.chat.title || this.chat.title === '新对话' || this.chat.title === I18nT('prompt.newChat')) {
      this.chat.title = text.trim().slice(0, 32)
    }
    const history: any[] = []
    for (const item of this.chat.chatList) {
      if (item === userItem) continue
      if (item.role === 'user' && item.content) history.push({ role: 'user', content: item.content })
      else if (item.role === 'assistant' && item.content && !item.action)
        history.push({ role: 'assistant', content: item.content })
    }
    history.push({ role: 'user', content: text })
    const rolePrompt = this.chat.prompt?.trim() || assistantConfig.defaultPrompt
    this.messages = [{ role: 'system', content: systemPrompt(rolePrompt) }, ...history]
    await this.loop()
  }

  private async loop() {
    try {
      const maxSteps = Math.min(24, Math.max(4, Number(assistantConfig.maxSteps) || 16))
      for (let step = 0; step < maxSteps; step++) {
        const response = await this.chat.callModel(this.messages, AGENT_TOOLS)
        const calls = normalizeCalls(response?.tool_calls)
        if (!calls.length) {
          this.pushAssistant(String(response?.content ?? ''), response?.model)
          this.finish()
          return
        }
        this.messages.push({
          role: 'assistant',
          content: String(response?.content ?? ''),
          tool_calls: calls.map(toApiCall)
        })
        const reads = calls.filter((call) => !isWriteTool(call.function.name))
        const writes = calls.filter((call) => isWriteTool(call.function.name))
        for (const call of reads) {
          const result = await executeTool(call)
          this.messages.push(toolMessage(call, result.content))
          this.chat.chatList.push(
            reactive({
              role: 'assistant',
              content: '',
              action: 'AgentToolStatus',
              agent: { name: call.function.name, summary: result.summary }
            } as ChatItem)
          )
        }
        if (writes.length) {
          this.pauseForConfirm(writes)
          return
        }
      }
      this.pushAssistant('已达到本次工具调用上限，请把任务拆小后重试。')
      this.finish()
    } catch (error: any) {
      this.pushAssistant(`执行失败：${error?.message ?? error}`)
      this.finish()
    }
  }

  private pauseForConfirm(calls: AgentToolCall[]) {
      const card = reactive({
      role: 'assistant',
      content: '',
      action: 'AgentToolConfirm',
      agent: {
        runtimeId: this.chat.id,
        status: 'pending',
        items: calls.map((call) => ({
          name: call.function.name,
          summary: describeToolCall(call)
        }))
      }
    } as ChatItem)
    this.chat.chatList.push(card)
    this.pending = { calls, card }
    this.chat.streaming = false
    AISetup.save()
  }

  async confirm(approved: boolean) {
    if (!this.pending) return
    const { calls, card } = this.pending
    this.pending = undefined
    this.chat.streaming = true
    card.agent.status = approved ? 'approved' : 'rejected'
    if (!approved) {
      for (const call of calls) {
        this.messages.push(toolMessage(call, JSON.stringify({ ok: false, rejected: true })))
      }
      this.pushAssistant('已取消本次操作。')
      this.finish()
      return
    }
    for (const call of calls) {
      const result = await executeTool(call)
      this.messages.push(toolMessage(call, result.content))
      this.chat.chatList.push(
        reactive({
          role: 'assistant',
          content: '',
          action: 'AgentToolStatus',
          agent: { name: call.function.name, summary: result.summary }
        } as ChatItem)
      )
    }
    card.agent.status = 'done'
    await this.loop()
  }
}

export const getAgentRuntime = (chat: ChatLike) => {
  let runtime = runtimes.get(chat.id)
  if (!runtime || (runtime as any).chat !== chat) {
    runtime = new AgentRuntime(chat)
    runtimes.set(chat.id, runtime)
  }
  return runtime
}

export const confirmAgent = (runtimeId: string, approved: boolean) => {
  runtimes.get(runtimeId)?.confirm(approved)
}
