import { Eye, EyeOff, PenLine, Pin, PinOff, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { GuestbookMessageCard } from '@/components/guestbook/GuestbookMessageCard'
import { GuestbookReplyBox } from '@/components/guestbook/GuestbookReplyBox'
import { GuestbookReplyList } from '@/components/guestbook/GuestbookReplyList'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { InlineNotice } from '@/components/ui/InlineNotice'
import { PageHeader } from '@/components/ui/PageHeader'
import {
  ApiError,
  createOwnerGuestbookMessage,
  deleteGuestbookMessage,
  fetchAdminGuestbook,
  markGuestbookRead,
  replyGuestbookMessage,
  setGuestbookHidden,
  setGuestbookPinned,
} from '@/lib/api'
import { useGuestbookUnread } from '@/lib/guestbook-unread-context'
import type { AdminGuestbookMessage, GuestbookReply } from '@/types/guestbook'

/**
 * 后台留言管理：和前台用同一套卡片、同一套回复列表、同一个回复框。
 * 差别只在 role="owner"：多联系方式/IP、能看隐藏的、有管理按钮。
 */
export function AdminGuestbookPage() {
  const [items, setItems] = useState<AdminGuestbookMessage[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pendingDelete, setPendingDelete] = useState<AdminGuestbookMessage | null>(null)
  const [busyId, setBusyId] = useState('')
  const [replyTarget, setReplyTarget] = useState<{ messageId: string; reply: GuestbookReply } | null>(
    null,
  )

  const [reloadKey, setReloadKey] = useState(0)
  const reload = useCallback(() => setReloadKey((value) => value + 1), [])

  const { refresh: refreshUnread } = useGuestbookUnread()
  const [composing, setComposing] = useState(false)
  const [draft, setDraft] = useState({ topic: '', body: '' })

  // 打开这一页就算读过了：角标立即归零，不必等下一轮轮询
  useEffect(() => {
    markGuestbookRead()
      .then(() => refreshUnread())
      .catch(() => {
        // 读标记失败不该挡住列表，最多角标多留一会儿
      })
  }, [refreshUnread])

  const submitCompose = async () => {
    setBusyId('compose')
    setError('')
    setNotice('')
    try {
      await createOwnerGuestbookMessage(draft)
      setDraft({ topic: '', body: '' })
      setComposing(false)
      setNotice('已经以「博主」的身份发出去，前台立即可见')
      reload()
    } catch (requestError) {
      setError(requestError instanceof ApiError ? requestError.message : '发布失败')
    } finally {
      setBusyId('')
    }
  }

  useEffect(() => {
    let cancelled = false

    fetchAdminGuestbook()
      .then((data) => {
        if (cancelled) return
        setItems(data.items)
        setError('')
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
  }, [reloadKey])

  /** 动作统一走这里：只为让"哪一条在忙"可感知，避免整页转圈 */
  const run = async (id: string, action: () => Promise<unknown>, message: string) => {
    setBusyId(id)
    setError('')
    setNotice('')
    try {
      await action()
      setNotice(message)
      setReplyTarget(null)
      reload()
    } catch (requestError) {
      setError(requestError instanceof ApiError ? requestError.message : '操作失败')
    } finally {
      setBusyId('')
    }
  }

  const hiddenCount = items.filter((item) => item.hidden).length

  return (
    <div>
      <PageHeader
        eyebrow="留言"
        title="留言管理"
        description="和前台同一条留言、同一套楼层，只是这里多联系方式、IP 和管理动作。回复会以「博主」的身份出现。"
      />

      {/* 博主自己开一楼：访客的蜜罐与"填得太快"门槛在这里没有意义，服务端会跳过 */}
      <div className="mt-5">
        {!composing ? (
          <button
            type="button"
            onClick={() => setComposing(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-[12.5px] text-dim transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <PenLine size={14} strokeWidth={1.8} />
            以博主身份发一条
          </button>
        ) : (
          <div className="rounded-xl border border-line bg-surface p-4">
            <div className="flex items-center gap-2 text-[12px] text-dim">
              <PenLine size={14} strokeWidth={1.8} />
              以「博主」身份发一条，前台会显示成博主的留言
            </div>
            <input
              value={draft.topic}
              onChange={(event) => setDraft((value) => ({ ...value, topic: event.target.value }))}
              maxLength={80}
              placeholder="主题，一句话说清"
              className="mt-3 w-full rounded-lg border border-line bg-bg px-3 py-2 text-[13px] text-ink outline-none transition-colors placeholder:text-dim/70 focus:border-accent/60"
            />
            <textarea
              value={draft.body}
              onChange={(event) => setDraft((value) => ({ ...value, body: event.target.value }))}
              maxLength={2000}
              rows={4}
              placeholder="正文，支持 Markdown"
              className="mt-2 w-full resize-y rounded-lg border border-line bg-bg px-3 py-2 text-[13px] leading-[1.8] text-ink outline-none transition-colors placeholder:text-dim/70 focus:border-accent/60"
            />
            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                onClick={submitCompose}
                disabled={busyId === 'compose' || draft.topic.trim().length < 2 || draft.body.trim().length < 5}
                className="rounded-lg bg-accent px-3.5 py-1.5 text-[12.5px] font-medium text-accent-contrast transition-all hover:brightness-105 disabled:opacity-50"
              >
                {busyId === 'compose' ? '发布中…' : '发布'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setComposing(false)
                  setDraft({ topic: '', body: '' })
                }}
                className="rounded-lg px-3 py-1.5 text-[12.5px] text-dim transition-colors hover:bg-surface-2 hover:text-ink"
              >
                取消
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3 text-[11.5px] text-dim">
        <span>共 {items.length} 条</span>
        {hiddenCount > 0 && <span>· 已隐藏 {hiddenCount} 条</span>}
        <span className="text-dim/60">· 点主题可在前台视角打开</span>
      </div>

      {error && (
        <InlineNotice tone="error" className="mt-4">
          {error}
        </InlineNotice>
      )}
      {notice && (
        <InlineNotice tone="success" className="mt-4">
          {notice}
        </InlineNotice>
      )}

      {loading && <p className="mt-6 text-[12.5px] text-dim">正在加载…</p>}

      {!loading && items.length === 0 && (
        <div className="mt-6 rounded-xl border border-dashed border-line px-4 py-12 text-center text-[12.5px] text-dim">
          还没有留言。
        </div>
      )}

      <div className="mt-5 space-y-3">
        {items.map((item) => {
          const busy = busyId === item.id
          const target = replyTarget?.messageId === item.id ? replyTarget.reply : null

          return (
            <GuestbookMessageCard
              key={item.id}
              message={item}
              role="owner"
              actions={
                <div className="mt-3 flex items-center gap-2 border-t border-line pt-3">
                  <button
                    type="button"
                    disabled={busy}
                    title={item.pinnedAt ? '取消置顶' : '置顶'}
                    onClick={() =>
                      run(
                        item.id,
                        () => setGuestbookPinned(item.id, !item.pinnedAt),
                        item.pinnedAt ? '已取消置顶' : '已置顶',
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-[11.5px] text-dim transition-colors hover:bg-surface-2 hover:text-ink disabled:opacity-50"
                  >
                    {item.pinnedAt ? <PinOff size={13} /> : <Pin size={13} />}
                    {item.pinnedAt ? '取消置顶' : '置顶'}
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    title={item.hidden ? '恢复显示' : '隐藏'}
                    onClick={() =>
                      run(
                        item.id,
                        () => setGuestbookHidden(item.id, !item.hidden),
                        item.hidden ? '已恢复显示' : '已隐藏',
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-[11.5px] text-dim transition-colors hover:bg-surface-2 hover:text-ink disabled:opacity-50"
                  >
                    {item.hidden ? <Eye size={13} /> : <EyeOff size={13} />}
                    {item.hidden ? '恢复显示' : '隐藏'}
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setPendingDelete(item)}
                    className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-[11.5px] text-dim transition-colors hover:border-[#B4322F]/50 hover:text-[#B4322F] disabled:opacity-50"
                  >
                    <Trash2 size={13} />
                    删除
                  </button>
                </div>
              }
            >
              <GuestbookReplyList
                replies={item.replies}
                role="owner"
                busy={busy}
                onReplyTo={(reply) => setReplyTarget({ messageId: item.id, reply })}
              />

              <GuestbookReplyBox
                role="owner"
                busy={busy}
                replyTo={target}
                onCancelReplyTo={() => setReplyTarget(null)}
                onSend={({ body, parentId }) =>
                  run(item.id, () => replyGuestbookMessage(item.id, body, parentId), '回复已发布')
                }
              />
            </GuestbookMessageCard>
          )
        })}
      </div>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="删除这条留言？"
        description={
          pendingDelete
            ? `「${pendingDelete.topic}」和它下面的 ${pendingDelete.replies.length} 条回复会一起删掉，不能撤销。`
            : ''
        }
        confirmLabel="删除"
        danger
        busy={Boolean(pendingDelete) && busyId === pendingDelete?.id}
        onConfirm={() => {
          if (!pendingDelete) return
          const id = pendingDelete.id
          setPendingDelete(null)
          void run(id, () => deleteGuestbookMessage(id), '已删除')
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  )
}
