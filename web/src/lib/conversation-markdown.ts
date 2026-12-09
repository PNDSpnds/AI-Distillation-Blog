import type { ChatMessage } from '@/types/chat'

/**
 * 把整段对话导出成 Markdown。
 *
 * 为什么要有：对话只活在当前标签页里，关掉就没了。访客想带走"我问过什么、怎么答的"，
 * 唯一可行的轻量做法是让他复制成文本——不引入分享链接、不落库。
 *
 * 依据区只导出标题，和页面上看到的一致：正文/资料片段属于后台内容，不该被这段文本带出去。
 */
export function toConversationMarkdown(messages: ChatMessage[], ownerName: string): string {
  const stamp = new Date().toLocaleString('zh-CN', { hour12: false })
  const lines: string[] = [`# 和 ${ownerName} 的对话`, '', `> 导出于 ${stamp}`, '']

  for (const message of messages) {
    if (message.role === 'user') {
      const text = message.content.trim()
      if (!text) continue
      lines.push('**我**', '', text, '')
      continue
    }

    const text = message.content.trim()
    if (!text) continue

    lines.push(`**${ownerName}**`, '', text, '')

    if (message.sources.length > 0) {
      lines.push(`依据：${message.sources.map((source) => source.title).join('、')}`, '')
    }

    if (message.followups.length > 0) {
      lines.push(`追问：${message.followups.join(' / ')}`, '')
    }
  }

  return `${lines.join('\n').trimEnd()}\n`
}
