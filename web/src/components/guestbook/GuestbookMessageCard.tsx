import { ArrowRight, Eye, Heart, MessageCircle, Pin } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { formatGuestbookTime } from '@/components/guestbook/format-time'
import type { AdminGuestbookMessage, GuestbookMessage } from '@/types/guestbook'

/**
 * 留言卡片：前台列表与后台列表用同一份。
 *
 * role 只控制三件事：能看到联系方式/IP、能看到「已隐藏」、能不能点赞。
 * 排版、层级、计数全部共用——这样两边不会再各长一套。
 */
export function GuestbookMessageCard({
  message,
  role,
  onLike,
  actions,
  children,
}: {
  message: GuestbookMessage | AdminGuestbookMessage
  role: 'visitor' | 'owner'
  onLike?: () => void
  /** 后台卡片底部的管理动作（置顶/隐藏/删除） */
  actions?: ReactNode
  /** 后台卡片内联的回复区 */
  children?: ReactNode
}) {
  const owner = role === 'owner'
  const admin = message as AdminGuestbookMessage
  const hidden = owner && admin.hidden === true

  const title = <span className="font-serif text-[15px] text-ink">{message.topic}</span>

  const content = (
    <>
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-dim">
        {message.isOwner ? (
          <span className="text-[12.5px] text-accent">博主</span>
        ) : (
          <span className="text-[12.5px] text-ink/85">{message.nickname}</span>
        )}
        <span>{formatGuestbookTime(message.createdAt)}</span>
        {message.pinnedAt && (
          <span className="inline-flex items-center gap-1 rounded border border-accent/40 px-1 text-[9.5px] leading-[1.6] text-accent/90">
            <Pin size={9} strokeWidth={2} />
            置顶
          </span>
        )}
        {hidden && (
          <span className="rounded border border-line px-1 text-[9.5px] leading-[1.6] text-dim">
            已隐藏
          </span>
        )}
        {owner && admin.ip && (
          <span className="ml-auto text-[10.5px] text-dim/60">{admin.ip}</span>
        )}
      </div>

      <h3 className="mt-1.5">
        {owner ? (
          <Link
            to={`/guestbook/${message.id}`}
            className="inline-flex items-baseline gap-2 transition-colors hover:text-accent"
            title="在前台打开这一条"
          >
            {title}
            <span className="font-sans text-[10.5px] text-dim/70">前台视角</span>
          </Link>
        ) : (
          title
        )}
      </h3>

      <p
        className={`mt-1 whitespace-pre-wrap text-[13px] leading-[1.8] text-dim ${
          owner ? '' : 'line-clamp-3'
        }`}
      >
        {message.body}
      </p>

      {owner && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11.5px] text-dim">
          <span>联系方式</span>
          {admin.contact ? (
            <span className="select-all text-ink/80">{admin.contact}</span>
          ) : (
            <span className="text-dim/70">没留</span>
          )}
        </div>
      )}

      {children}

      <div className="mt-3 flex items-center gap-4 text-[11.5px] text-dim">
        <span className="inline-flex items-center gap-1">
          <Eye size={13} strokeWidth={1.8} />
          {message.views}
        </span>
        {role === 'visitor' && onLike ? (
          <button
            type="button"
            onClick={(event) => {
              // 卡片整体是链接，点赞必须截住冒泡，否则"点个赞"会顺带跳转
              event.preventDefault()
              event.stopPropagation()
              onLike()
            }}
            aria-pressed={message.liked}
            aria-label={message.liked ? '取消点赞' : '点赞'}
            className={`inline-flex items-center gap-1 transition-colors hover:text-accent ${
              message.liked ? 'text-accent' : ''
            }`}
          >
            <Heart size={13} strokeWidth={1.8} fill={message.liked ? 'currentColor' : 'none'} />
            {message.likes}
          </button>
        ) : (
          <span className="inline-flex items-center gap-1">
            <Heart size={13} strokeWidth={1.8} />
            {message.likes}
          </span>
        )}
        <span className="inline-flex items-center gap-1">
          <MessageCircle size={13} strokeWidth={1.8} />
          {message.replyCount}
        </span>
        {!owner && message.replyCount > 0 && (
          <span className="ml-auto inline-flex items-center gap-1 transition-colors group-hover:text-accent">
            看全部 {message.replyCount} 条回复
            <ArrowRight size={12} strokeWidth={2} />
          </span>
        )}
      </div>

      {actions}
    </>
  )

  if (owner) {
    return (
      <div
        className={`rounded-xl border border-line bg-surface p-4 ${hidden ? 'opacity-60' : ''}`}
      >
        {content}
      </div>
    )
  }

  return (
    <Link
      to={`/guestbook/${message.id}`}
      className="group block rounded-xl border border-line bg-surface p-4 transition-colors hover:border-accent/30 hover:bg-surface-2/40"
    >
      {content}
    </Link>
  )
}
