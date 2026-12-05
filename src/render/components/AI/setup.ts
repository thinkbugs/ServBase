import { reactive } from 'vue'
import { uuid } from '@/util/Index'
import { I18nT } from '@lang/index'
import type { PromptItem } from '@/components/AI/Prompt/setup'
import { AIOllama } from '@/components/AI/AIOllama'
import { AIProvider } from '@/components/AI/AIProvider'
import { assistantConfig } from '@/components/AI/assistantConfig'
import type { AIProviderConfig } from '@/components/AI/providers'
import { AsyncComponentShow } from '@/util/AsyncComponent'
import localForage from 'localforage'
import { SetupStore } from '@/components/Setup/store'
import { ElMessageBox } from 'element-plus'

export type ToolCallItem = {
  function: {
    name: string
    arguments: Record<string, string>
  }
}

export type ChatItem = {
  role: 'user' | 'system' | 'assistant' | 'tool'
  name?: string
  content: string
  images?: string[]
  error?: string
  model?: string
  tool_calls?: ToolCallItem[]
  tool_call_id?: string
  action?: 'AgentToolConfirm' | 'AgentToolStatus'
  agent?: any
}

export type ModelChatItem = AIOllama | AIProvider

export type OllamaServerSetup = {
  url: string
  model: string
}

const onCompositionstart = () => {
  AISetup.isComposing = true
  console.log('Start Chinese input')
}

const onCompositionend = () => {
  AISetup.isComposing = false
  console.log('End Chinese input')
}

export const AISetup = reactive<{
  aiShow: boolean
  tab: string
  trialStartTime: number
  ollamaServer: OllamaServerSetup
  providers: AIProviderConfig[]
  modelChatList: ModelChatItem[]
  selectedModel: string
  content: string
  isComposing: boolean
  updateCurrentChatPrompt: (item: PromptItem) => void
  save: () => void
  init: () => void
  initCompositionEvent: () => void
  deinitCompositionEvent: () => void
}>({
  trialStartTime: 0,
  aiShow: false,
  tab: 'flyenv',
  selectedModel: 'ollama',
  ollamaServer: {
    url: '',
    model: ''
  },
  providers: [],
  modelChatList: [],
  content: '',
  isComposing: false,
  updateCurrentChatPrompt(item: PromptItem) {
    const currentChat = AISetup.modelChatList?.find((f) => f.id === AISetup.tab)
    if (!currentChat) {
      return
    }
    currentChat.title = item.name
    currentChat.prompt = item.prompt
    AISetup.save()
  },
  init() {
    localForage
      .getItem('flyenv-ai-chat-list')
      .then((res: any) => {
        if (res && res?.tab) {
          AISetup.tab = res.tab
        }
        if (res && res?.trialStartTime) {
          AISetup.trialStartTime = res.trialStartTime
        }
        if (res && res?.ollamaServer) {
          AISetup.ollamaServer = reactive(res.ollamaServer)
        }
        if (res && res?.providers) {
          AISetup.providers = reactive(res.providers.map((p: any) => ({ ...p })))
        }
        if (res && typeof res?.selectedModel === 'string') {
          AISetup.selectedModel = res.selectedModel
        } else if (AISetup.providers[0]) {
          AISetup.selectedModel = `provider:${AISetup.providers[0].id}`
        }
        if (res && res?.modelChatList) {
          AISetup.modelChatList = reactive(
            res.modelChatList.map((m: any) =>
              m?.kind === 'provider' ? new AIProvider(m) : new AIOllama(m)
            )
          )
          for (const chat of AISetup.modelChatList) {
            if (!chat.prompt || chat.prompt === I18nT('prompt.default')) {
              chat.prompt = assistantConfig.defaultPrompt
            }
            const firstUser = (chat.chatList ?? []).find((item: any) => item.role === 'user' && item.content)
            const looksLikeModelTitle =
              !chat.title ||
              chat.title === I18nT('prompt.newChat') ||
              chat.title.includes(' · ') ||
              chat.title.includes('deepseek') ||
              chat.title.includes('Ollama')
            if (firstUser && looksLikeModelTitle) {
              chat.title = String(firstUser.content).trim().slice(0, 32)
            }
          }
        }
      })
      .catch()
  },
  save() {
    localForage
      .setItem(
        'flyenv-ai-chat-list',
        JSON.parse(
          JSON.stringify({
            tab: AISetup.tab,
            trialStartTime: AISetup.trialStartTime,
            ollamaServer: AISetup.ollamaServer,
            providers: AISetup.providers,
            selectedModel: AISetup.selectedModel,
            modelChatList: AISetup.modelChatList
          })
        )
      )
      .then()
      .catch((e: any) => {
        console.log('flyenv-ai-chat-list save err: ', e)
      })
  },
  initCompositionEvent() {
    document.addEventListener('compositionstart', onCompositionstart)
    document.addEventListener('compositionend', onCompositionend)
  },
  deinitCompositionEvent() {
    document.removeEventListener('compositionstart', onCompositionstart)
    document.removeEventListener('compositionend', onCompositionend)
  }
})

export const Setup = () => {
  const setupStore = SetupStore()

  const buildChat = (target: string, extra: Record<string, any> = {}) => {
    if (target.startsWith('provider:')) {
      const providerId = target.slice('provider:'.length)
      const provider = AISetup.providers.find((item) => item.id === providerId)
      if (provider) {
        return new AIProvider({
          kind: 'provider',
          providerId: provider.id,
          providerName: provider.name,
          baseUrl: provider.baseUrl,
          apiKey: provider.apiKey,
          model: provider.model,
          ...extra
        })
      }
    }
    return new AIOllama(extra)
  }

  const startNewChat = () => {
    const id = uuid()
    const target = AISetup.selectedModel || 'ollama'
    const item = reactive(
      buildChat(target, {
        id,
        title: I18nT('prompt.newChat'),
        prompt: assistantConfig.defaultPrompt,
        chatList: []
      })
    )
    AISetup.modelChatList.unshift(item as any)
    AISetup.tab = id
    AISetup.save()
  }

  const switchModel = (target: string) => {
    const current = AISetup.modelChatList.find((item) => item.id === AISetup.tab)
    if (!current) return
    const index = AISetup.modelChatList.findIndex((item) => item.id === current.id)
    if (index < 0) return
    const next = reactive(
      buildChat(target, {
        id: current.id,
        title: current.title,
        prompt: current.prompt,
        chatList: current.chatList,
        content: current.content,
        temperature: current.temperature
      })
    )
    AISetup.modelChatList.splice(index, 1, next as any)
    AISetup.selectedModel = target
    AISetup.tab = current.id
    AISetup.save()
  }

  const toChat = (item?: ModelChatItem) => {
    if (!item) {
      AISetup.tab = 'flyenv'
    } else {
      AISetup.tab = item.id
    }
    AISetup.save()
  }

  const delChat = (item: ModelChatItem) => {
    const list = AISetup.modelChatList
    const index = list.findIndex((f) => f.id === item.id)
    if (index >= 0) {
      list.splice(index, 1)
    }
    if (AISetup.tab === item.id) {
      const fitem = list?.[0]
      if (fitem) {
        AISetup.tab = fitem.id
      } else {
        AISetup.tab = 'flyenv'
      }
    }
    AISetup.save()
  }

  const copyChat = (item: ModelChatItem) => {
    const list = AISetup.modelChatList
    const index = list.findIndex((f) => f.id === item.id)
    if (index >= 0) {
      const chatItem = list[index]
      const obj = JSON.parse(JSON.stringify(chatItem))
      obj.id = uuid()
      const copy = reactive(obj?.kind === 'provider' ? new AIProvider(obj) : new AIOllama(obj))
      list.splice(index + 1, 0, copy as any)
    }
    AISetup.save()
  }

  let EditVM: any
  import('./ChatItemSetup/index.vue').then((res) => {
    EditVM = res.default
  })

  const editChat = (item: ModelChatItem) => {
    AsyncComponentShow(EditVM, {
      item
    }).then(() => {
      AISetup.save()
    })
  }

  const startProviderChat = (provider: AIProviderConfig) => {
    const id = uuid()
    const item = reactive(
      new AIProvider({
        id,
        kind: 'provider',
        providerId: provider.id,
        providerName: provider.name,
        baseUrl: provider.baseUrl,
        apiKey: provider.apiKey,
        model: provider.model,
        title: I18nT('prompt.newChat'),
        prompt: assistantConfig.defaultPrompt,
        chatList: []
      })
    )
    AISetup.modelChatList.unshift(item as any)
    AISetup.tab = id
    AISetup.selectedModel = `provider:${provider.id}`
    AISetup.save()
  }

  return {
    startNewChat,
    toChat,
    delChat,
    copyChat,
    editChat,
    startProviderChat,
    switchModel
  }
}
