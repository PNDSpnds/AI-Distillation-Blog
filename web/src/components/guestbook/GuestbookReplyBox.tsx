import { MessageCircle, Send } from 'lucide-react'
import { useState } from 'react'
import type { GuestbookReply } from '@/types/guestbook'

const REPLY_LIMIT = 1000

/**
 * 回复框：前台与后台同一份组件。
 *
 * role=visitor 时带昵称输入、默认展开；role=owner 时昵称固定为「博主」、默认收起，
 * 避免后台每条留言下面都摊着一个输入框。
 * replyTo 不为空时，提交会带上 parentId，服务端据此生成「回复 @某人」。
 */
export function GuestbookReplyBox({
  role,
  busy = false,
  replyTo,
  onCancelReplyTo,
  onSend,
}: {
  role: 'visitor' | 'owner'
  busy?: boolean
  replyTo?: GuestbookReply | null
  onCancelReplyTo?: () => void
  onSend: (payload: { nickname: string; body: string; parentId: string | null }) => Promise<void>
}) {
  const [open, setOpen] = useState(role === 'visitor')
  const [nickname, setNickname] = useState('')
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  // 选了"回复某人"就自动展开，不然点了回复没反应
  const expanded = open || Boolean(replyTo)

  if (!expanded) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-2 inline-flex items-center gap-1.5 text-[11.5px] text-dim transition-colors hover:text-ink"
      >
        <MessageCircle size={13} strokeWidth={1.9} />
        以博主身份回复
      </button>
    )
  }

  const submit = async () => {
    if (sending || !body.trim()) return
    setSending(true)
    setError('')
    try {
      await onSend({ nickname, body, parentId: replyTo?.id ?? null })
      setBody('')
      if (role === 'owner') setOpen(false)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : '回复没发出去')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="mt-2">
      <div className="flex items-baseline justify-between">
        <span className="text-[11.5px] text-dim">
          {replyTo ? (
            <>
              回复 <span className="text-ink/75">@{replyTo.isOwner ? '博主' : replyTo.nickname}</span>
            </>
          ) : role === 'owner' ? (
            '以博主身份回复'
          ) : (
            '写一条回复'
          )}
        </span>
        {replyTo && onCancelReplyTo && (
          <button
            type="button"
            onClick={() => {
              onCancelReplyTo()
              if (role === 'owner') setOpen(false)
            }}
            className="text-[11px] text-dim transition-colors hover:text-ink"
          >
            取消
          </button>
        )}
      </div>

      {role === 'visitor' && (
        <input
          value={nickname}
          onChange={(event) => setNickname(event.target.value)}
          maxLength={20}
          placeholder="昵称（不填就是匿名访客）"
          className="mt-2 w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-[12.5px] text-ink outline-none transition-colors placeholder:text-dim focus:border-accent/50 sm:w-[220px]"
        />
      )}

      <div className="mt-2 flex items-baseline justify-between text-[10.5px] text-dim">
        <span>公开可见</span>
        <span>
          {body.length}/{REPLY_LIMIT}
        </span>
      </div>

      <textarea
        value={body}
        onChange={(event) => setBody(event.target.value)}
        maxLength={REPLY_LIMIT}
        rows={3}
        placeholder={role === 'owner' ? '回一句…' : '说点什么…'}
        className="mt-1 w-full resize-y rounded-lg border border-line bg-surface-2 px-3 py-2 text-[13px] leading-[1.8] text-ink outline-none transition-colors placeholder:text-dim focus:border-accent/50"
      />

      {error && <p className="mt-1 text-[11px] text-[#B4322F]">{error}</p>}

      <div className="mt-2 flex items-center gap-3">
        <button
          type="button"
          onClick={submit}
          disabled={sending || busy || !body.trim()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-[12.5px] font-medium text-accent-contrast transition-all hover:brightness-105 disabled:opacity-60"
        >
          <Send size={14} strokeWidth={1.9} />
          {sending ? '发送中…' : '发送'}
        </button>
        <span className="text-[11px] text-dim">回复也是公开的，别写不该公开的东西。</span>
      </div>
    </div>
  )
}
