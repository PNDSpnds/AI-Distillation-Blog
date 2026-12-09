import type { ReactNode } from 'react'
import { useChat } from '@/hooks/useChat'
import { ChatContext } from '@/lib/chat-context'

/** 把对话状态提到外壳层：切页面不丢对话，正在生成的回答继续跑 */
export function ChatProvider({ children }: { children: ReactNode }) {
  const chat = useChat()
  return <ChatContext.Provider value={chat}>{children}</ChatContext.Provider>
}
