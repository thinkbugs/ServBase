import { AIBase } from '@/components/AI/AIBase'
import { merge } from 'lodash-es'
import type { ChatItem, ToolCallItem } from '@/components/AI/setup'
import { reactive } from 'vue'
import { MessageError } from '@/util/Element'
import { fileSelect, uuid } from '@/util/Index'
import { useBase64 } from '@vueuse/core'
import IPC from '@/util/IPC'
import { AISetup } from '@/components/AI/setup'
import { I18nT } from '@lang/index'
import { getAgentRuntime } from '@/components/AI/agent/runtime'

export class AIOllama extends AIBase {
  request(param: any): Promise<boolean> {
    return new Promise((resolve, reject) => {
      this.streaming = true
      const baseUrl = AISetup.ollamaServer.url
      const model = AISetup.ollamaServer.model
      let messageObj: ChatItem | undefined = undefined
      let tool_calls: ToolCallItem[] | undefined
      let message = ''
      const data = {
        url: `${baseUrl}/api/chat`,
        headers: {
          'Content-Type': 'application/json'
        },
        method: 'post',
        responseType: 'stream',
        data: merge(
          {
            model: model,
            stream: true,
            messages: [],
            options: {
              temperature: this.temperature
            }
            // tools: [
            //   {
            //     type: 'function',
            //     function: {
            //       name: 'get_folder_all_files',
            //       description: 'Get all files in the folder',
            //       parameters: {
            //         type: 'object',
            //         properties: {
            //           dir: {
            //             type: 'string',
            //             description: 'The folder path from which to retrieve files.'
            //           }
            //         },
            //         required: ['dir']
            //       }
            //     }
            //   }
            // ]
          },
          param
        )
      }
      this.currentChatKey = uuid()
      IPC.send('app-fork:ollama', 'chat', data, AISetup.trialStartTime, this.currentChatKey).then(
        (key: string, res: any) => {
          // console.log('ollama chat res: ', res)
          if (res?.code === 0) {
            IPC.off(key)
            this.onStreamEnd()
            resolve(true)
          } else if (res?.code === 1) {
            IPC.off(key)
            MessageError(res?.msg)
            this.streaming = false
            reject(new Error(res?.msg))
          } else if (res?.code === 200) {
            const json: any = res.msg
            message += json?.message?.thinking ?? json?.message?.content ?? ''
            if (!messageObj) {
              messageObj = reactive({
                role: 'assistant',
                content: message,
                model
              } as any)
              this.chatList.push(messageObj!)
            } else {
              messageObj.content = message
            }
            console.log('messageObj', messageObj)
            if (tool_calls) {
              messageObj!.tool_calls = tool_calls
            }
          }
        }
      )
    })
  }

  stopOutput() {
    IPC.send('app-fork:ollama', 'stopOutput', this.currentChatKey).then((key: string) => {
      IPC.off(key)
    })
  }

  private _send(item: ChatItem) {
    const messages = [...this.chatList].filter((f) => !f.error && f.role !== 'system')
    const arr: ChatItem[] = []
    arr.push(reactive(item))
    messages.push(...arr)
    messages.unshift({
      role: 'system',
      content: this.prompt
    })
    this.chatList.push(...arr)
    this.content = ''
    const defaultTitle = !this.title || this.title === I18nT('prompt.newChat')
    if (defaultTitle && item.content) {
      this.title = item.content.trim().slice(0, 32)
    }
    this.request({ messages })
      .then()
      .catch((e: any) => {
        arr.forEach((a) => (a.error = `${e}`))
      })
      .finally(() => {
        AISetup.save()
      })
  }

  callModel(messages: any[], tools?: any[]): Promise<any> {
    return new Promise((resolve, reject) => {
      IPC.send('servbase:ollama-chat', {
        baseUrl: AISetup.ollamaServer.url,
        model: AISetup.ollamaServer.model,
        temperature: this.temperature,
        messages,
        ...(tools ? { tools } : {})
      }).then((key: string, res: any) => {
        IPC.off(key)
        if (res?.code === 0) {
          resolve(res.data)
          return
        }
        reject(new Error(res?.msg ?? 'Ollama 请求失败'))
      })
    })
  }

  send() {
    if (!this.content.trim()) {
      return
    }
    const text = this.content
    this.content = ''
    void getAgentRuntime(this).send(text)
  }

  sendNotMake() {
    if (!this.content.trim()) {
      return
    }

    this.chatList.push(
      reactive({
        role: 'user',
        content: this.content
      })
    )
    this.content = ''
  }

  sendImage() {
    fileSelect('image/*', true).then((files: FileList) => {
      console.log('choosePath files: ', files)
      if (files.length > 0) {
        const all = Array.from(files).map((file) => useBase64(file).execute())
        Promise.all(all).then((images) => {
          this._send({
            role: 'user',
            content: '',
            images
          })
        })
      }
    })
  }
}
