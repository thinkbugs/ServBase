import { reactive } from 'vue'
import { AIBase } from '@/components/AI/AIBase'
import type { ChatItem } from '@/components/AI/setup'
import { AISetup } from '@/components/AI/setup'
import IPC from '@/util/IPC'
import { MessageError } from '@/util/Element'

type ProviderRequest = {
  messages: ChatItem[]
}

export class AIProvider extends AIBase {
  declare kind: 'provider'
  declare providerId: string
  declare providerName: string
  declare baseUrl: string
  declare apiKey: string
  declare model: string

  request(param: ProviderRequest): Promise<boolean> {
    return new Promise((resolve, reject) => {
      this.streaming = true
      const key = `llm-chat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      IPC.send('servbase:llm-chat', {
        baseUrl: this.baseUrl,
        apiKey: this.apiKey,
        model: this.model,
        temperature: this.temperature,
        messages: param.messages
      }).then((responseKey: string, res: any) => {
        IPC.off(responseKey)
        if (res?.code === 0) {
          this.chatList.push(
            reactive({
              role: 'assistant',
              content: String(res?.data?.content ?? ''),
              model: String(res?.data?.model ?? this.model)
            } as any)
          )
          this.onStreamEnd()
          resolve(true)
          return
        }
        this.streaming = false
        MessageError(res?.msg ?? '模型请求失败')
        reject(new Error(res?.msg ?? '模型请求失败'))
        return key
      })
    })
  }

  stopOutput() {}

  private _send(item: ChatItem) {
    const history = this.chatList.filter((entry) => !entry.error && entry.role !== 'system')
    const userItem = reactive(item)
    const messages: ChatItem[] = [
      { role: 'system', content: this.prompt || '' },
      ...history,
      userItem
    ]
    this.chatList.push(userItem)
    this.content = ''
    this.request({ messages })
      .then()
      .catch((error: any) => {
        userItem.error = `${error?.message ?? error}`
      })
      .finally(() => {
        AISetup.save()
      })
  }

  send() {
    if (!this.content.trim()) return
    this._send({ role: 'user', content: this.content })
  }

  sendNotMake() {
    if (!this.content.trim()) return
    this.chatList.push(reactive({ role: 'user', content: this.content }))
    this.content = ''
  }
}
