import { Heart, Reply } from 'lucide-react'
import { formatGuestbookTime } from '@/components/guestbook/format-time'
import type { GuestbookReply } from '@/types/guestbook'

/**
 * 回复列表：前台与后台同一份渲染。
 *
 * 楼层只做两层——主楼 + 楼中楼。回复某条回复时 parentId 指向它，
 * 这里用「回复 @某人」表示关系，视觉上仍与同一层并列。
 * 三层以上嵌套在手机上会被挤成一条竖线，B 站与抖音最后也都收成两个视觉层。
 */
export function GuestbookReplyList({
  replies,
  role,
  busy = false,
  onLike,
  onReplyTo,
}: {
  replies: GuestbookReply[]
  role: 'visitor' | 'owner'
  busy?: boolean
  onLike?: (reply: GuestbookReply) => void
  onReplyTo?: (reply: GuestbookReply) => void
}) {
  if (replies.length === 0) return null

  return (
    <ul className="mt-3 space-y-2">
      {replies.map((reply) => (
        <li
          key={reply.id}
          className={
            reply.isOwner
              ? 'rounded-lg border border-accent/25 bg-accent-soft/25 px-3 py-2.5'
              : 'rounded-lg border border-line bg-surface-2/40 px-3 py-2.5'
          }
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-dim">
            <span className={reply.isOwner ? 'text-[12px] text-accent' : 'text-[12px] text-ink/85'}>
              {reply.isOwner ? '博主' : reply.nickname}
            </span>
            {reply.replyTo && (
              <span>
                回复 <span className="text-ink/70">@{reply.replyTo}</span>
              </span>
            )}
            <span className="text-dim/70">{formatGuestbookTime(reply.createdAt)}</span>
          </div>

          <p className="mt-1 whitespace-pre-wrap text-[13px] leading-[1.85] text-ink/90">
            {reply.body}
          </p>

          <div className="mt-1.5 flex items-center gap-4 text-[11px] text-dim">
            {/* 博主看数字，访客能点；自己的板子给自己点赞没有意义 */}
            {role === 'visitor' && onLike ? (
              <button
                type="button"
                onClick={() => onLike(reply)}
                aria-pressed={reply.liked}
                aria-label={reply.liked ? '取消点赞' : '点赞'}
                className={`inline-flex items-center gap-1 transition-colors hover:text-accent ${
                  reply.liked ? 'text-accent' : ''
                }`}
              >
                <Heart size={12} strokeWidth={1.8} fill={reply.liked ? 'currentColor' : 'none'} />
                {reply.likes}
              </button>
            ) : (
              <span className="inline-flex items-center gap-1">
                <Heart size={12} strokeWidth={1.8} />
                {reply.likes}
              </span>
            )}

            {onReplyTo && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onReplyTo(reply)}
                className="inline-flex items-center gap-1 transition-colors hover:text-accent disabled:opacity-50"
              >
                <Reply size={12} strokeWidth={1.9} />
                回复
              </button>
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}
