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

type ChatLike = {
  id: string
  title: string
  chatList: ChatItem[]
  streaming: boolean
  content: string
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

const systemPrompt = () => `你是 ServBase 的开发环境智能体，负责在本机安装和配置开发环境、创建站点与数据库、诊断并修复服务问题。

工作原则：
1. 先读后写：修改前先用 get_environment、list_sites、get_service_status、scan_project、diagnose_site、read_logs 核实真实状态，禁止猜测。
2. 写操作（启动/停止服务、创建站点、安装版本、建库、导入 SQL）会由宿主弹出确认卡；你只负责发起工具调用，不要假设用户已同意。
3. 工具返回 ok=false 时，解释原因并给出下一步；工具成功后再总结，不要提前宣称完成。
4. 回答使用简体中文，结论先行，列出关键状态与后续操作。
5. 不要编造版本、端口、路径或命令；以工具结果为准。
6. 工具返回的 versions 非空即表示已安装，禁止重复安装；用户明确要求创建站点且环境已有 PHP/Nginx 时，直接调用 create_site 发起确认，不要先让用户再确认一次。
7. 若 diagnose_site 返回 vhostExists=false，调用 repair_site(domain) 重新生成配置，不要重复创建站点。
8. 对于 proxy 类型的站点，站点创建成功后必须继续调用 start_project 和 check_http，直到确认端口可访问；不要要求用户手动执行 npm/pnpm 命令。

内置技能：
- 项目配置：scan_project → get_environment → 缺口安装 install_module → start_service → 创建站点 → diagnose_site 验证。PHP 项目用 create_site(kind=php)；Node/Python/Go 等需要反向代理的项目用 create_site(kind=proxy, port=扫描出的端口)。
- 502/站点异常：diagnose_site → 若 PHP 未运行则 start_service php → 再诊断；若 Web 服务器未运行则启动对应服务。
- 项目运行：Node/Python/Go 等项目创建反向代理站点后，调用 start_project(path, port) 启动项目；端口就绪后用 check_http(url) 验证 200，成功后再结束。失败时读取返回的日志摘要定位。
- 数据库：仅在用户明确要求时 create_database / import_sql，并先确认服务已运行。

当前环境状态以 get_environment / get_service_status 的实时结果为准，不要依赖历史记忆。`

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
    this.messages = [{ role: 'system', content: systemPrompt() }, ...history]
    await this.loop()
  }

  private async loop() {
    try {
      for (let step = 0; step < 8; step++) {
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
