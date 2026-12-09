import { createContext, useContext } from 'react'
import type { useChat } from '@/hooks/useChat'

export type ChatApi = ReturnType<typeof useChat>

export const ChatContext = createContext<ChatApi | null>(null)

/**
 * 对话状态挂在外壳上，而不是挂在首页里。
 *
 * 原来 useChat 写在 PublicChatPage 内部，一进内容库整棵树就被卸载：
 * 对话没了、正在生成的回答也被掐断、回来还得重新问一遍。
 * 提到布局层之后，切页面只是换中间那块内容，对话照旧在跑。
 */
export function useChatContext() {
  const value = useContext(ChatContext)
  if (!value) throw new Error('useChatContext 必须在 ChatProvider 内部使用')
  return value
}
