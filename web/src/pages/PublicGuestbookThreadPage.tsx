import { ArrowLeft, Eye, Heart, MessageCircle, Pin } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { formatGuestbookTime } from '@/components/guestbook/format-time'
import { GuestbookReplyBox } from '@/components/guestbook/GuestbookReplyBox'
import { GuestbookReplyList } from '@/components/guestbook/GuestbookReplyList'
import { InlineNotice } from '@/components/ui/InlineNotice'
import { PageHeader } from '@/components/ui/PageHeader'
import {
  ApiError,
  createGuestbookReply,
  fetchGuestbookMessage,
  likeGuestbookMessage,
  likeGuestbookReply,
  viewGuestbookMessage,
} from '@/lib/api'
import { useProfile } from '@/lib/profile-context'
import { useDocumentTitle } from '@/lib/use-document-title'
import type { GuestbookMessage, GuestbookReply } from '@/types/guestbook'

/** 单条留言：主楼 + 全部回复。楼层渲染与回复框都来自 guestbook 共享组件 */
export function PublicGuestbookThreadPage() {
  const { id = '' } = useParams<{ id: string }>()
  const profile = useProfile()
  const [item, setItem] = useState<GuestbookMessage | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [replyTo, setReplyTo] = useState<GuestbookReply | null>(null)
  const [notice, setNotice] = useState('')

  useDocumentTitle(item ? `${item.topic} · 留言 · ${profile.siteName}` : `留言 · ${profile.siteName}`)

  useEffect(() => {
    if (!id) return
    let cancelled = false

    fetchGuestbookMessage(id)
      .then(({ item: data }) => {
        if (!cancelled) setItem(data)
        // 浏览计数在拿到数据之后再记，避免 404 也被算一次
        return viewGuestbookMessage(id)
      })
      .then(({ views }) => {
        if (!cancelled) setItem((current) => (current ? { ...current, views } : current))
      })
      .catch((requestError) => {
        if (!cancelled) {
          setError(requestError instanceof ApiError ? requestError.message : '留言加载失败')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [id])

  const reload = async () => {
    const { item: data } = await fetchGuestbookMessage(id)
    setItem(data)
  }

  const toggleMessageLike = async () => {
    if (!item) return
    const nextLiked = !item.liked
    const snapshot = item
    setItem({ ...item, liked: nextLiked, likes: item.likes + (nextLiked ? 1 : -1) })
    try {
      const result = await likeGuestbookMessage(item.id)
      setItem((current) => (current ? { ...current, ...result } : current))
    } catch {
      setItem(snapshot)
    }
  }

  const toggleReplyLike = async (reply: GuestbookReply) => {
    if (!item) return
    const nextLiked = !reply.liked
    setItem({
      ...item,
      replies: item.replies.map((entry) =>
        entry.id === reply.id
          ? { ...entry, liked: nextLiked, likes: entry.likes + (nextLiked ? 1 : -1) }
          : entry,
      ),
    })
    try {
      const result = await likeGuestbookReply(item.id, reply.id)
      setItem((current) =>
        current
          ? {
              ...current,
              replies: current.replies.map((entry) =>
                entry.id === reply.id ? { ...entry, ...result } : entry,
              ),
            }
          : current,
      )
    } catch {
      await reload()
    }
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-[760px] px-5 py-10">
        <Link
          to="/guestbook"
          className="inline-flex items-center gap-1.5 text-[12.5px] text-dim transition-colors hover:text-ink"
        >
          <ArrowLeft size={15} />
          留言板
        </Link>

        {loading && (
          <div className="mt-5 space-y-3">
            <div className="h-6 w-32 animate-pulse rounded bg-surface-2" />
            <div className="h-40 animate-pulse rounded-xl bg-surface-2" />
          </div>
        )}

        {!loading && error && (
          <div className="mt-6">
            <InlineNotice tone="error">{error}</InlineNotice>
            <p className="mt-3 text-[12.5px] text-dim">这条留言可能被隐藏了，或者从来不存在。</p>
          </div>
        )}

        {!loading && item && (
          <>
            <article className="mt-5 rounded-xl border border-line bg-surface p-5">
              <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-dim">
                <span className="text-[13px] text-ink/85">{item.nickname}</span>
                <span>{formatGuestbookTime(item.createdAt)}</span>
                {item.pinnedAt && (
                  <span className="inline-flex items-center gap-1 rounded border border-accent/40 px-1 text-[9.5px] leading-[1.6] text-accent/90">
                    <Pin size={9} strokeWidth={2} />
                    置顶
                  </span>
                )}
              </div>

              <h1 className="mt-2 font-serif text-[22px] leading-[1.45] text-ink">{item.topic}</h1>
              <p className="mt-3 whitespace-pre-wrap text-[14px] leading-[1.9] text-dim">
                {item.body}
              </p>

              <div className="mt-4 flex items-center gap-4 text-[11.5px] text-dim">
                <span className="inline-flex items-center gap-1">
                  <Eye size={13} strokeWidth={1.8} />
                  {item.views}
                </span>
                <button
                  type="button"
                  onClick={toggleMessageLike}
                  aria-pressed={item.liked}
                  aria-label={item.liked ? '取消点赞' : '点赞'}
                  className={`inline-flex items-center gap-1 transition-colors hover:text-accent ${
                    item.liked ? 'text-accent' : ''
                  }`}
                >
                  <Heart size={13} strokeWidth={1.8} fill={item.liked ? 'currentColor' : 'none'} />
                  {item.likes}
                </button>
                <span className="inline-flex items-center gap-1">
                  <MessageCircle size={13} strokeWidth={1.8} />
                  {item.replyCount}
                </span>
              </div>
            </article>

            <section className="mt-6">
              <h2 className="text-[12.5px] text-dim">
                全部回复 <span className="text-[11px]">{item.replies.length}</span>
              </h2>

              {item.replies.length === 0 ? (
                <p className="mt-3 rounded-xl border border-dashed border-line px-4 py-8 text-center text-[12.5px] text-dim">
                  还没有回复，你可以先说一句。
                </p>
              ) : (
                <GuestbookReplyList
                  replies={item.replies}
                  role="visitor"
                  onLike={toggleReplyLike}
                  onReplyTo={(reply) => {
                    setReplyTo(reply)
                    setNotice('')
                  }}
                />
              )}
            </section>

            <section className="mt-6 rounded-xl border border-line bg-surface p-4">
              <GuestbookReplyBox
                role="visitor"
                replyTo={replyTo}
                onCancelReplyTo={() => setReplyTo(null)}
                onSend={async ({ nickname, body, parentId }) => {
                  await createGuestbookReply(item.id, { nickname, body, parentId })
                  setReplyTo(null)
                  setNotice('回复发出去了。')
                  await reload()
                }}
              />
              {notice && (
                <div className="mt-3">
                  <InlineNotice tone="success">{notice}</InlineNotice>
                </div>
              )}
            </section>
          </>
        )}

        {!loading && !item && !error && (
          <PageHeader eyebrow="留言" title="留言不存在" description="它可能被隐藏了。" />
        )}
      </div>
    </div>
  )
}
