export type AIProviderConfig = {
  id: string
  name: string
  baseUrl: string
  apiKey: string
  model: string
}

export type AIProviderPreset = Omit<AIProviderConfig, 'apiKey'>

export const AI_PROVIDER_PRESETS: AIProviderPreset[] = [
  {
    id: 'preset-deepseek',
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat'
  },
  {
    id: 'preset-moonshot',
    name: 'Kimi (Moonshot)',
    baseUrl: 'https://api.moonshot.cn/v1',
    model: 'moonshot-v1-8k'
  },
  {
    id: 'preset-qwen',
    name: '通义千问',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus'
  },
  {
    id: 'preset-openai',
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini'
  }
]
