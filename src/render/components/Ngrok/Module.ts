import { defineAsyncComponent } from 'vue'
import type { AppModuleItem } from '@/core/type'

const module: AppModuleItem = {
  moduleType: 'networkTunnel',
  typeFlag: 'ngrok',
  label: 'Ngrok',
  icon: import('@/svg/ngrok.svg?raw'),
  index: defineAsyncComponent(() => import('./Index.vue')),
  aside: defineAsyncComponent(() => import('./aside.vue')),
  asideIndex: 23,
  isService: true,
  isTray: true,
  platform: ['Windows']
}
export default module
