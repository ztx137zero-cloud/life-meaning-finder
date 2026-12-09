/** 统一对话接口：首版固定 script */
import { handleUserInput, startConversation } from '../../core/engine/dialogEngine'

export type ProviderMode = 'script' | 'mock' | 'remote'

export const providerMode: ProviderMode = 'script'

export function startChat() {
  startConversation()
}

export function sendUserMessage(text: string, hint?: string) {
  return handleUserInput(text, hint)
}
