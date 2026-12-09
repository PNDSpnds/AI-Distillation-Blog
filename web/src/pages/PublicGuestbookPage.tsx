import { Send } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { GuestbookMessageCard } from '@/components/guestbook/GuestbookMessageCard'
import { InlineNotice } from '@/components/ui/InlineNotice'
import { PageHeader } from '@/components/ui/PageHeader'
import { ApiError, createGuestbookMessage, fetchGuestbook, likeGuestbookMessage } from '@/lib/api'
import { useProfile } from '@/lib/profile-context'
import { useDocumentTitle } from '@/lib/use-document-title'
import type { GuestbookMessage } from '@/types/guestbook'

/** 与后端 LIMITS 对齐；改这里别忘了服务端 */
const LIMITS = { nickname: 20, contact: 120, topic: 80, body: 2000 }

export function PublicGuestbookPage() {
  const profile = useProfile()
  useDocumentTitle(`留言 · ${profile.siteName}`)

  const [params] = useSearchParams()
  const topicParam = (params.get('topic') ?? '').slice(0, LIMITS.topic)
  const fromChat = params.get('from') === 'chat'

  const [items, setItems] = useState<GuestbookMessage[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  const [form, setForm] = useState({
    nickname: '',
    contact: '',
    topic: topicParam,
    body: '',
    website: '',
  })
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState('')
  const [notice, setNotice] = useState('')
  /** 从打开页面到提交的时长：服务端用它挡掉机器人 */
  const openedAt = useRef(0)
  useEffect(() => {
    if (openedAt.current === 0) openedAt.current = Date.now()
  }, [])

  useEffect(() => {
    let cancelled = false
    fetchGuestbook()
      .then((data) => {
        if (!cancelled) setItems(data.items)
      })
      .catch((requestError) => {
        if (!cancelled) {
          setLoadError(requestError instanceof ApiError ? requestError.message : '留言加载失败')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const update = (key: keyof typeof form, value: string) => {
    setForm((current) => ({ ...current, [key]: value }))
  }

  const submit = async () => {
    if (submitting) return
    setFormError('')
    setNotice('')
    setSubmitting(true)
    try {
      const elapsedMs = openedAt.current ? Date.now() - openedAt.current : 0
      const { item } = await createGuestbookMessage({ ...form, elapsedMs })
      setItems((current) => [item, ...current])
      setForm((current) => ({ ...current, topic: '', body: '' }))
      setNotice('发出去了，谢谢你把它写下来。')
    } catch (requestError) {
      setFormError(
        requestError instanceof ApiError ? requestError.message : '留言没发出去，请再试一次',
      )
    } finally {
      setSubmitting(false)
    }
  }

  /** 点赞是乐观更新：先改本地，失败再回滚 */
  const toggleLike = async (message: GuestbookMessage) => {
    const nextLiked = !message.liked
    setItems((current) =>
      current.map((item) =>
        item.id === message.id
          ? { ...item, liked: nextLiked, likes: item.likes + (nextLiked ? 1 : -1) }
          : item,
      ),
    )
    try {
      const result = await likeGuestbookMessage(message.id)
      setItems((current) =>
        current.map((item) => (item.id === message.id ? { ...item, ...result } : item)),
      )
    } catch {
      setItems((current) =>
        current.map((item) =>
          item.id === message.id ? { ...item, liked: message.liked, likes: message.likes } : item,
        ),
      )
    }
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-[1080px] px-5 py-10">
        <PageHeader
          eyebrow="留言"
          title="留言"
          description="想看的、想知道的、觉得这里该有的，都可以写在这。留言会直接公开；留了联系方式只有博主能看到。"
        />

        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
          {/* 左：留言列表 */}
          <section className="order-2 lg:order-1">
            <div className="flex items-baseline justify-between">
              <h2 className="text-[13px] text-dim">全部留言</h2>
              <span className="text-[11.5px] text-dim">{items.length} 条</span>
            </div>

            <div className="mt-3 space-y-3">
              {loading && (
                <div className="space-y-3">
                  <div className="h-28 animate-pulse rounded-xl bg-surface-2" />
                  <div className="h-28 animate-pulse rounded-xl bg-surface-2" />
                </div>
              )}

              {!loading && loadError && <InlineNotice tone="error">{loadError}</InlineNotice>}

              {!loading && !loadError && items.length === 0 && (
                <div className="rounded-xl border border-dashed border-line px-4 py-10 text-center text-[12.5px] text-dim">
                  还没有人留言。第一条可以是你。
                </div>
              )}

              {items.map((message) => (
                <GuestbookMessageCard
                  key={message.id}
                  message={message}
                  role="visitor"
                  onLike={() => toggleLike(message)}
                />
              ))}
            </div>
          </section>

          {/* 右：写留言 */}
          <aside className="order-1 lg:order-2 lg:sticky lg:top-6 lg:self-start">
            {fromChat && topicParam && (
              <p className="mb-3 rounded-lg border border-accent/25 bg-accent-soft/40 px-3 py-2 text-[11.5px] leading-relaxed text-dim">
                对话里没找到「{topicParam}」，它可能只是还没写下来。你可以在这里说一句，我会看到。
              </p>
            )}

            <div className="rounded-xl border border-line bg-surface p-4">
              {/* 窄栏里两列会把标签挤成两行，一路竖排更稳 */}
              <div className="grid grid-cols-1 gap-3">
                <Field label="昵称">
                  <input
                    value={form.nickname}
                    onChange={(event) => update('nickname', event.target.value)}
                    maxLength={LIMITS.nickname}
                    placeholder="怎么称呼你"
                    className="w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-[13px] text-ink outline-none transition-colors placeholder:text-dim focus:border-accent/50"
                  />
                </Field>
                <Field label="联系方式" hint="（选填，只有博主能看到）">
                  <input
                    value={form.contact}
                    onChange={(event) => update('contact', event.target.value)}
                    maxLength={LIMITS.contact}
                    placeholder="邮箱 / 微信 / 随便什么"
                    className="w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-[13px] text-ink outline-none transition-colors placeholder:text-dim focus:border-accent/50"
                  />
                </Field>
              </div>

              <div className="mt-3">
                <Field label="主题">
                  <input
                    value={form.topic}
                    onChange={(event) => update('topic', event.target.value)}
                    maxLength={LIMITS.topic}
                    placeholder="一句话说清想说什么，比如「想要一个能自动调亮度的程序」"
                    className="w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-[13px] text-ink outline-none transition-colors placeholder:text-dim focus:border-accent/50"
                  />
                </Field>
              </div>

              <div className="mt-3">
                <div className="flex items-baseline justify-between">
                  <span className="text-[11.5px] text-dim">正文</span>
                  <span className="text-[10.5px] text-dim">
                    {form.body.length}/{LIMITS.body}
                  </span>
                </div>
                <textarea
                  value={form.body}
                  onChange={(event) => update('body', event.target.value)}
                  maxLength={LIMITS.body}
                  rows={5}
                  placeholder="想说什么都行，不用客气。"
                  className="mt-1 w-full resize-y rounded-lg border border-line bg-surface-2 px-3 py-2 text-[13px] leading-[1.8] text-ink outline-none transition-colors placeholder:text-dim focus:border-accent/50"
                />
              </div>

              {/* 蜜罐：正常用户看不见，也不该用键盘到达 */}
              <input
                tabIndex={-1}
                autoComplete="off"
                value={form.website}
                onChange={(event) => update('website', event.target.value)}
                className="pointer-events-none absolute left-[-9999px] h-0 w-0 opacity-0"
                aria-hidden="true"
              />

              {formError && (
                <div className="mt-3">
                  <InlineNotice tone="error">{formError}</InlineNotice>
                </div>
              )}
              {notice && (
                <div className="mt-3">
                  <InlineNotice tone="success">{notice}</InlineNotice>
                </div>
              )}

              <div className="mt-4 flex items-center gap-3">
                <button
                  type="button"
                  onClick={submit}
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-[12.5px] font-medium text-accent-contrast transition-all hover:brightness-105 disabled:opacity-60"
                >
                  <Send size={14} strokeWidth={1.9} />
                  {submitting ? '发送中…' : '发布留言'}
                </button>
                <span className="text-[11px] text-dim">公开可见，别写不该公开的东西。</span>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  )
}

function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: ReactNode
}) {
  return (
    <label className="block">
      <span className="text-[11.5px] text-dim">
        {label}
        {hint && <span className="text-[10.5px] text-dim/80">{hint}</span>}
      </span>
      <div className="mt-1">{children}</div>
    </label>
  )
}
