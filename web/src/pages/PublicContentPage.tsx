import { ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, Download } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { InlineNotice } from '@/components/ui/InlineNotice'
import { MarkdownBody } from '@/components/ui/MarkdownBody'
import { ApiError, fetchPublicContent, fetchPublicContents } from '@/lib/api'
import { useProfile } from '@/lib/profile-context'
import { toPlainText } from '@/lib/markdown'
import { useDocumentTitle } from '@/lib/use-document-title'
import { CONTENT_KIND_LABELS } from '@/types/chat'
import type { AdminContent, PublicContentSummary } from '@/types/content'

interface Siblings {
  id: string
  newer?: PublicContentSummary
  older?: PublicContentSummary
}

interface LoadState {
  /** 这份结果属于哪个 id；和当前路由对不上就说明还在加载 */
  key: string
  item: AdminContent | null
  error: string
}

function formatDate(value: string) {
  return value ? value.slice(0, 10) : ''
}

/** 按中文阅读速度粗估：一分钟 320 字，少于 1 分钟也显示 1 分钟 */
function readingMinutes(body: string) {
  const length = toPlainText(body).length
  return Math.max(1, Math.round(length / 320))
}

/**
 * 站内内容详情页：卡片没有外链时，访客在这里读全文。
 *
 * 外壳由 SiteLayout 提供，所以这里不再有"回到对话"的顶栏——
 * 侧栏一直就在，想换栏目不用先退回首页。顶部只留一条位置线，说明自己在内容库的哪一格。
 */
export function PublicContentPage() {
  const { id } = useParams<{ id: string }>()
  const profile = useProfile()
  // 用「结果属于哪个 id」代替 loading 标志：切页面时自然回到骨架屏，
  // 不需要在 effect 里同步 setState（那会多一次渲染，也容易闪旧内容）
  const [state, setState] = useState<LoadState>({ key: '', item: null, error: '' })
  const [siblings, setSiblings] = useState<Siblings>({ id: '' })
  const scrollRef = useRef<HTMLDivElement>(null)
  // 长文读到一半想回顶部换一篇，全靠滚轮太累；滚过一屏再出现，免得正文里一直飘着
  const [showBackToTop, setShowBackToTop] = useState(false)

  const ready = Boolean(id) && state.key === id
  const loading = Boolean(id) && !ready
  const item = ready ? state.item : null
  const error = ready ? state.error : ''

  useEffect(() => {
    if (!id) return
    let cancelled = false

    fetchPublicContent(id)
      .then(({ item: data }) => {
        if (!cancelled) setState({ key: id, item: data, error: '' })
      })
      .catch((requestError) => {
        if (cancelled) return
        setState({
          key: id,
          item: null,
          error:
            requestError instanceof ApiError && requestError.status === 404
              ? '这条内容不存在，或者已经下架了。'
              : requestError instanceof ApiError
                ? requestError.message
                : '内容加载失败',
        })
      })

    // 上下篇要按全站顺序算，所以单独拉一次列表（列表接口不含正文，很轻）
    fetchPublicContents()
      .then(({ items }) => {
        if (cancelled) return
        // 列表默认「置顶优先」，但上一篇/下一篇说的是时间顺序：
        // 先按发布时间重排，否则置顶的老文章会把"更新/更早"写反。
        const ordered = [...items].sort((left, right) => {
          const leftTime = Date.parse(left.publishedAt || left.createdAt || '') || 0
          const rightTime = Date.parse(right.publishedAt || right.createdAt || '') || 0
          return rightTime - leftTime
        })
        const index = ordered.findIndex((entry) => entry.id === id)
        if (index === -1) return
        setSiblings({ id, newer: ordered[index - 1], older: ordered[index + 1] })
      })
      .catch(() => {
        // 上下篇只是锦上添花，拿不到就不显示，不打扰阅读
      })

    return () => {
      cancelled = true
    }
  }, [id])

  const adjacent = siblings.id === id ? siblings : null

  // 打开详情页时把标签页标题换成内容标题；加载完成前先用站点名占位
  useDocumentTitle(item ? `${item.title} · ${profile.siteName}` : profile.siteName)

  return (
    <div
      ref={scrollRef}
      onScroll={(event) => setShowBackToTop(event.currentTarget.scrollTop > 720)}
      className="h-full overflow-y-auto"
    >
      <div className="mx-auto w-full max-w-[720px] px-5 pb-12 pt-8 md:px-8 md:pt-10">
        <nav aria-label="当前位置" className="flex items-center gap-1.5 pb-6 text-[11.5px]">
          <Link
            to="/contents"
            className="inline-flex items-center gap-1 text-dim transition-colors hover:text-ink"
          >
            <ArrowLeft size={13} />
            内容库
          </Link>
          <span className="text-dim/40">/</span>
          <span className="truncate text-dim/80">{item?.title ?? '内容'}</span>
        </nav>

        {loading && (
          <div className="space-y-3">
            <div className="h-6 w-24 animate-pulse rounded bg-surface-2" />
            <div className="h-10 w-3/4 animate-pulse rounded bg-surface-2" />
            <div className="h-40 animate-pulse rounded-xl bg-surface-2" />
          </div>
        )}

        {!loading && error && (
          <div className="space-y-4">
            <InlineNotice tone="error">{error}</InlineNotice>
            <Link
              to="/contents"
              className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3.5 py-2 text-[12.5px] text-dim transition-colors hover:bg-surface-2 hover:text-ink"
            >
              <ArrowLeft size={14} />
              去看看别的内容
            </Link>
          </div>
        )}

        {!loading && item && (
          <article className="animate-fade-up">
            {item.coverUrl && (
              <div className="mb-6 overflow-hidden rounded-xl border border-line bg-surface-2">
                {/*
                  contain 而不是 cover：封面常是竖图或带字的设计稿，
                  裁掉一截比留一点底色更难看
                */}
                <img
                  src={item.coverUrl}
                  alt=""
                  className="max-h-[420px] w-full object-contain"
                  loading="eager"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-dim">
              <span className="rounded bg-accent-soft px-2 py-0.5 text-accent">
                {CONTENT_KIND_LABELS[item.kind] ?? item.kindLabel}
              </span>
              {item.category && <span>{item.category}</span>}
              <span className="tabular-nums">
                {formatDate(item.publishedAt || item.createdAt)}
              </span>
              <span>· 约 {readingMinutes(item.body)} 分钟</span>
            </div>

            <h1 className="mt-3 font-serif text-[28px] font-medium leading-[1.35]">{item.title}</h1>
            {item.summary && (
              <p className="mt-3 text-[14px] leading-[1.85] text-dim">{item.summary}</p>
            )}

            {item.tags.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {item.tags.map((tag) => (
                  <Link
                    key={tag}
                    to={`/contents?tag=${encodeURIComponent(tag)}`}
                    className="rounded-full border border-line px-2 py-0.5 text-[11px] text-dim transition-colors hover:border-accent/45 hover:bg-accent-soft hover:text-ink"
                  >
                    {tag}
                  </Link>
                ))}
              </div>
            )}

            {item.body ? (
              <MarkdownBody
                source={item.body}
                className="mt-7 border-l-2 border-line pl-4 text-[15px] leading-[1.9] text-ink"
              />
            ) : null}

            <div className="mt-8 flex flex-wrap items-center gap-2">
              {item.downloadUrl && (
                <a
                  href={item.downloadUrl}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-[13px] font-medium text-accent-contrast transition-all hover:brightness-105"
                >
                  <Download size={15} strokeWidth={1.9} />
                  下载{item.fileName ? ` · ${item.fileName}` : ''}
                </a>
              )}
              {item.jumpUrl && (
                <a
                  href={item.jumpUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line px-4 py-2 text-[13px] text-dim transition-colors hover:bg-surface-2 hover:text-ink"
                >
                  <ArrowUpRight size={15} strokeWidth={1.9} />
                  打开原链接
                </a>
              )}
            </div>

            {(adjacent?.newer || adjacent?.older) && (
              <nav className="mt-10 grid gap-3 border-t border-line pt-5 sm:grid-cols-2">
                {adjacent.newer ? (
                  <Link
                    to={`/p/${adjacent.newer.id}`}
                    className="group rounded-lg border border-line px-3.5 py-3 transition-colors hover:bg-surface-2"
                  >
                    <span className="flex items-center gap-1 text-[11px] text-dim">
                      <ArrowLeft size={12} />
                      上一篇
                    </span>
                    <span className="mt-1 line-clamp-1 block text-[13px] text-ink group-hover:text-accent">
                      {adjacent.newer.title}
                    </span>
                  </Link>
                ) : (
                  <span className="hidden sm:block" />
                )}
                {adjacent.older && (
                  <Link
                    to={`/p/${adjacent.older.id}`}
                    className="group rounded-lg border border-line px-3.5 py-3 text-right transition-colors hover:bg-surface-2"
                  >
                    <span className="flex items-center justify-end gap-1 text-[11px] text-dim">
                      下一篇
                      <ArrowRight size={12} />
                    </span>
                    <span className="mt-1 line-clamp-1 block text-[13px] text-ink group-hover:text-accent">
                      {adjacent.older.title}
                    </span>
                  </Link>
                )}
              </nav>
            )}
          </article>
        )}
      </div>

      <footer className="mx-auto flex w-full max-w-[720px] flex-wrap items-center gap-x-4 gap-y-1 px-5 pb-10 text-[11px] text-dim md:px-8">
        <span>{profile.footer}</span>
        <Link to="/about" className="transition-colors hover:text-ink">
          关于
        </Link>
        <a href="/rss.xml" className="transition-colors hover:text-ink">
          RSS
        </a>
      </footer>

      {showBackToTop && (
        <button
          type="button"
          onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="回到顶部"
          className="fixed bottom-6 right-5 z-20 inline-flex items-center gap-1.5 rounded-full border border-line bg-surface/90 px-3 py-2 text-[12px] text-dim shadow-lg backdrop-blur transition-colors hover:text-ink"
        >
          <ArrowUp size={13} />
          回到顶部
        </button>
      )}
    </div>
  )
}
