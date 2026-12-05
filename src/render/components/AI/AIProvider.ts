import { reactive } from 'vue'
import { AIBase } from '@/components/AI/AIBase'
import type { ChatItem } from '@/components/AI/setup'
import { AISetup } from '@/components/AI/setup'
import IPC from '@/util/IPC'
import { MessageError } from '@/util/Element'
import { fileSelect } from '@/util/Index'
import { useBase64 } from '@vueuse/core'
import { I18nT } from '@lang/index'
import { getAgentRuntime } from '@/components/AI/agent/runtime'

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
        messages: param.messages.map((message: any) =>
          Array.isArray(message.images) && message.images.length
            ? {
                role: message.role,
                content: [
                  { type: 'text', text: message.content || '请查看图片' },
                  ...message.images.map((url: string) => ({ type: 'image_url', image_url: { url } }))
                ]
              }
            : message
        )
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
    const defaultTitle = !this.title || this.title === I18nT('prompt.newChat')
    if (defaultTitle && userItem.content) {
      this.title = userItem.content.trim().slice(0, 32)
    }
    this.request({ messages })
      .then()
      .catch((error: any) => {
        userItem.error = `${error?.message ?? error}`
      })
      .finally(() => {
        AISetup.save()
      })
  }

  callModel(messages: any[], tools?: any[]): Promise<any> {
    return new Promise((resolve, reject) => {
      IPC.send('servbase:llm-chat', {
        baseUrl: this.baseUrl,
        apiKey: this.apiKey,
        model: this.model,
        temperature: this.temperature,
        messages,
        ...(tools ? { tools } : {})
      }).then((key: string, res: any) => {
        IPC.off(key)
        if (res?.code === 0) {
          resolve(res.data)
          return
        }
        reject(new Error(res?.msg ?? '模型请求失败'))
      })
    })
  }

  send() {
    if (!this.content.trim()) return
    const text = this.content
    this.content = ''
    void getAgentRuntime(this).send(text)
  }

  sendNotMake() {
    if (!this.content.trim()) return
    this.chatList.push(reactive({ role: 'user', content: this.content }))
    this.content = ''
  }

  sendImage() {
    fileSelect('image/*', true).then((files: FileList) => {
      if (!files?.length) return
      const all = Array.from(files).map((file) => useBase64(file).execute())
      Promise.all(all).then((images) => {
        this._send({ role: 'user', content: '', images })
      })
    })
  }
}
