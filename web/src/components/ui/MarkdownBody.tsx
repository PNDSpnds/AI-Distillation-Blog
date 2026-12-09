import { useMemo } from 'react'
import { renderMarkdown } from '@/lib/markdown'

interface MarkdownBodyProps {
  source: string
  /** 额外类名：正文默认 15px/1.9，调用方按场景覆盖字号与颜色 */
  className?: string
  /** 对话里用更紧凑的段间距 */
  chat?: boolean
}

/**
 * 正文渲染的唯一入口。
 * 内容详情页、对话里的预览弹窗、AI 回答都走这里，保证同一段 Markdown 在三处长得一样。
 */
export function MarkdownBody({ source, className = '', chat = false }: MarkdownBodyProps) {
  const html = useMemo(() => renderMarkdown(source), [source])
  if (!html) return null

  return (
    <div
      className={`md-body ${chat ? 'md-body-chat' : ''} ${className}`.trim()}
      // 安全性由 lib/markdown.ts 保证：先整体转义再生成标签，正文里的 HTML 不会生效
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}
