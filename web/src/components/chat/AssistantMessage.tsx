import { ArrowUpRight, Check, ChevronDown, Copy, Link2, MessageCircle, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ContentCard } from '@/components/cards/ContentCard'
import { BrandMark } from '@/components/ui/BrandMark'
import { copyText } from '@/lib/clipboard'
import { renderAssistantContent } from '@/lib/markdown'
import { cn } from '@/lib/utils'
import type { AssistantChatMessage, ChatSource, ContentCardData } from '@/types/chat'

interface AssistantMessageProps {
  message: AssistantChatMessage
  onPreviewCard: (card: ContentCardData) => void
  onFollowup: (text: string) => void
  onRetry?: () => void
  /** 只有最后一条回答才给「重新生成」，避免把历史回答也重跑 */
  canRegenerate?: boolean
}

/** 依据区：默认收起，点开才展开，避免打扰"只是在聊天"的感觉 */
function SourceList({
  sources,
  cards,
  onPreviewCard,
}: {
  sources: ChatSource[]
  cards: ContentCardData[]
  onPreviewCard: (card: ContentCardData) => void
}) {
  const [open, setOpen] = useState(false)
  if (!sources || sources.length === 0) return null

  return (
    <div className="mt-3 animate-fade-in">
      <button
        type="button"
        onClick={() => setOpen((previous) => !previous)}
        aria-expanded={open}
        className="inline-flex items-center gap-1 text-[11.5px] text-dim transition-colors hover:text-ink"
      >
        <Link2 size={11} />
        依据 {sources.length} 条
        <ChevronDown
          size={11}
          className={cn('transition-transform duration-200', open && 'rotate-180')}
        />
      </button>

      {open && (
        <ul className="mt-1.5 space-y-1 animate-fade-up">
          {sources.map((source) => {
            // 内容类依据可以点开卡片；词条与资料片段只做展示
            const card = cards.find((item) => item.code === source.code)
            const clickable = Boolean(card)

            return (
              <li key={`${source.code}-${source.title}`}>
                <button
                  type="button"
                  disabled={!clickable}
                  onClick={() => {
                    if (card) onPreviewCard(card)
                  }}
                  className={cn(
                    'w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-left transition-colors',
                    clickable ? 'hover:border-accent/40 hover:bg-accent-soft/30' : 'cursor-default',
                  )}
                >
                  <span className="flex items-baseline gap-1.5">
                    <span className="shrink-0 rounded bg-surface-2 px-1 text-[10px] text-dim">
                      {source.label}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[12px] text-ink">
                      {source.title}
                    </span>
                    {clickable && <ArrowUpRight size={11} className="shrink-0 text-dim" />}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/** 把正文里的 [[c1]] 渲染成「出自哪条内容」的上标；正文按 Markdown 解析 */
function renderBody(message: AssistantChatMessage) {
  const html = renderAssistantContent(message.content, message.cards)
  // 流式期间在最后一个字后面跟一个光标；块级元素结束后光标会换行，所以贴在 HTML 末尾
  if (message.status !== 'streaming') return html
  return `${html}<span class="md-cursor" aria-hidden="true"></span>`
}

/** 回答下方的轻量操作：复制、重新生成（只有最后一条能重跑） */
function MessageActions({
  content,
  canRegenerate,
  onRegenerate,
}: {
  content: string
  canRegenerate: boolean
  onRegenerate?: () => void
}) {
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    const ok = await copyText(content)
    setCopied(ok)
    if (ok) window.setTimeout(() => setCopied(false), 1600)
  }

  return (
    <div className="mt-2 flex items-center gap-3 text-[11.5px] text-dim">
      <button
        type="button"
        onClick={handleCopy}
        className="inline-flex items-center gap-1 transition-colors hover:text-ink"
      >
        {copied ? <Check size={12} /> : <Copy size={12} />}
        {copied ? '已复制' : '复制'}
      </button>

      {canRegenerate && onRegenerate && (
        <button
          type="button"
          onClick={onRegenerate}
          className="inline-flex items-center gap-1 transition-colors hover:text-ink"
        >
          <RotateCcw size={12} />
          重新生成
        </button>
      )}
    </div>
  )
}

/** 一条回答：正文 + 出处卡片 + 追问；流式期间显示光标 */
export function AssistantMessage({
  message,
  onPreviewCard,
  onFollowup,
  onRetry,
  canRegenerate = false,
}: AssistantMessageProps) {
  // 回答通常只有几百字，解析一遍比维护缓存更省心；流式期间每次重渲染都能接受
  const bodyHtml = renderBody(message)

  return (
    <div className="flex gap-3 animate-fade-up md:gap-4">
      <BrandMark size="sm" className="mt-0.5 shrink-0" />

      <div className="min-w-0 flex-1">
        {message.status === 'thinking' && (
          <p className="animate-breathe text-[14px] leading-[1.9] text-dim">正在想…</p>
        )}

        {message.status === 'error' && (
          <div className="rounded-xl border border-line bg-surface px-4 py-3 text-[13px] text-dim">
            <span className="text-ink">{message.error || '没接上，再说一次？'}</span>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="ml-3 inline-flex items-center gap-1 text-accent hover:underline"
              >
                <RotateCcw size={13} />
                重试
              </button>
            )}
          </div>
        )}

        {(message.status === 'streaming' || message.status === 'done') && (
          <>
            <div
              className="md-body md-body-chat text-[15px] leading-[1.9] text-ink"
              // 流式期间标 busy：读屏不会因为正文每个字都在变而反复打断
              aria-busy={message.status === 'streaming'}
              // 安全性由 lib/markdown.ts 保证：先整体转义再生成标签
              dangerouslySetInnerHTML={{ __html: bodyHtml }}
            />
            {/* 正文是逐字变的，整段丢给读屏会变成噪音；用一句状态话播报开始与结束 */}
            <span className="sr-only" role="status" aria-live="polite">
              {message.status === 'streaming'
                ? '正在生成回答'
                : message.status === 'done'
                  ? '回答已完成'
                  : ''}
            </span>
          </>
        )}

        {/* 整条回答都没用到材料时，标注它没有事实依据，避免被当成本人经历 */}
        {message.status === 'done' && message.usedGeneralKnowledge && (
          <p className="mt-1 text-[10.5px] leading-[1.6] text-dim/80 animate-fade-in">
            本回复非蒸馏内容，由 AI 常识回答
          </p>
        )}

        {message.status === 'done' && message.content && (
          <MessageActions
            content={message.content}
            canRegenerate={canRegenerate}
            onRegenerate={onRetry}
          />
        )}

        {message.cards.length > 0 && (
          <div
            className={cn(
              'mt-4 grid gap-3',
              message.cards.length > 1 ? 'sm:grid-cols-2' : 'grid-cols-1',
            )}
          >
            {message.cards.map((card, index) => (
              <div
                key={card.id}
                className="animate-fade-up"
                style={{ animationDelay: `${80 + index * 70}ms` }}
              >
                <ContentCard card={card} onOpen={onPreviewCard} />
              </div>
            ))}
          </div>
        )}

        <SourceList sources={message.sources} cards={message.cards} onPreviewCard={onPreviewCard} />

        {/**
         * 缺口入口：只在服务端判定"确实没答到"时出现。
         * 它是对话与留言板之间唯一的连接点——不猜、不主动推销，答不到才给一条出口。
         */}
        {message.gap && (
          <Link
            to={`/guestbook?topic=${encodeURIComponent(message.gap.topic)}&from=chat`}
            className="mt-3 flex items-center gap-2 rounded-xl border border-accent/30 bg-accent-soft/50 px-3.5 py-2.5 text-[12.5px] text-ink/85 transition-colors hover:border-accent/55 hover:text-ink animate-fade-up"
          >
            <MessageCircle size={14} className="shrink-0 text-accent" />
            <span className="min-w-0 flex-1">
              这个博客还没写：<span className="text-ink">{message.gap.topic}</span>
            </span>
            <span className="shrink-0 text-accent">去留言</span>
            <ArrowUpRight size={13} className="shrink-0 text-accent" />
          </Link>
        )}

        {message.followups.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {message.followups.map((followup, index) => (
              <button
                key={followup}
                type="button"
                onClick={() => onFollowup(followup)}
                className="group inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 py-1.5 text-[12.5px] text-dim transition-all duration-200 hover:border-accent/40 hover:bg-accent-soft hover:text-ink animate-fade-up"
                style={{ animationDelay: `${160 + index * 70}ms` }}
              >
                {followup}
                <ArrowUpRight
                  size={13}
                  strokeWidth={1.8}
                  className="text-dim transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
