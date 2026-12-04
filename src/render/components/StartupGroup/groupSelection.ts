import { reactive } from 'vue'
import type { StartupGroup } from './class/StartupGroup'

export const groupSelection = reactive<{ id: string | null }>({
  id: null
})

export const groupEditorState = reactive<{
  visible: boolean
  group: StartupGroup | undefined
}>({
  visible: false,
  group: undefined
})

export const selectGroup = (id: string | null) => {
  groupSelection.id = id
}

export const openGroupEditor = (group?: StartupGroup) => {
  groupEditorState.group = group
  groupEditorState.visible = true
}
