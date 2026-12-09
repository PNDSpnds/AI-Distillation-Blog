import { Search, X } from 'lucide-react'
import { useMemo } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ContentCard } from '@/components/cards/ContentCard'
import { PageHeader } from '@/components/ui/PageHeader'
import { InlineNotice } from '@/components/ui/InlineNotice'
import { useProfile } from '@/lib/profile-context'
import { useDocumentTitle } from '@/lib/use-document-title'
import { usePublicContents } from '@/lib/use-public-contents'
import { cn } from '@/lib/utils'
import {
  CONTENT_KIND_LABELS,
  CONTENT_KINDS,
  type ContentCardData,
  type ContentKind,
} from '@/types/chat'
import type { PublicContentSummary } from '@/types/content'

/** 没有封面时按标题取一个固定的渐变色，保证同一条内容每次都是同一个样子 */
const COVER_TONES = [
  'linear-gradient(135deg, #d98e6a 0%, #8c4a32 100%)',
  'linear-gradient(135deg, #7d8f7a 0%, #3f4f3d 100%)',
  'linear-gradient(135deg, #6f7f9a 0%, #354257 100%)',
  'linear-gradient(135deg, #a8837a 0%, #5f4642 100%)',
]

function toneFor(title: string) {
  let sum = 0
  for (const char of title) sum += char.codePointAt(0) ?? 0
  return COVER_TONES[sum % COVER_TONES.length]
}

/** 后端给的公开内容 → 卡片组件要的形状 */
function toCardData(item: PublicContentSummary): ContentCardData {
  return {
    id: item.id,
    kind: item.kind as ContentKind,
    title: item.title,
    summary: item.summary,
    coverUrl: item.coverUrl || undefined,
    coverTone: toneFor(item.title),
    jumpUrl: item.jumpUrl || undefined,
    downloadUrl: item.downloadUrl || undefined,
    pinned: item.pinned,
  }
}

function formatDate(value: string) {
  return value ? value.slice(0, 10) : ''
}

/**
 * 内容库：所有已上架内容一页列完。
 *
 * 筛选状态放在 URL 里（?q= &kind= &tag=）：这样任何一次筛选结果都能直接发给别人，
 * 从详情页点标签跳进来也只需要改一个查询参数，不用另做一套状态。
 *
 * 外壳（侧栏、背景）由 SiteLayout 负责，这里只画内容本身。
 */
export function PublicContentsPage() {
  const profile = useProfile()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { items, total, hasMore, loading, error } = usePublicContents()

  const keyword = params.get('q') ?? ''
  const tag = params.get('tag') ?? ''
  const rawKind = params.get('kind') ?? ''
  const kind = (CONTENT_KINDS as readonly string[]).includes(rawKind) ? (rawKind as ContentKind) : ''

  useDocumentTitle(`内容 · ${profile.siteName}`)

  /** 改一个查询参数，其余保持；空值就删掉，避免出现 ?kind=&tag= 这种脏地址 */
  const patchParams = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setParams(next, { replace: true })
  }

  const kinds = useMemo(() => {
    const used = new Set(items.map((item) => item.kind))
    return [...used]
  }, [items])

  const tags = useMemo(() => {
    const counts = new Map<string, number>()
    for (const item of items) {
      for (const name of item.tags) counts.set(name, (counts.get(name) ?? 0) + 1)
    }
    return [...counts.entries()].sort((left, right) => right[1] - left[1]).map(([name]) => name)
  }, [items])

  const visible = useMemo(() => {
    const text = keyword.trim().toLowerCase()
    return items.filter((item) => {
      if (kind && item.kind !== kind) return false
      if (tag && !item.tags.includes(tag)) return false
      if (!text) return true
      return `${item.title} ${item.summary} ${item.category} ${item.tags.join(' ')}`
        .toLowerCase()
        .includes(text)
    })
  }, [items, keyword, kind, tag])

  const filtering = Boolean(keyword || kind || tag)

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-[920px] px-5 pb-12 pt-10 md:px-8 md:pt-14">
        <PageHeader
          eyebrow="内容库"
          title="全部内容"
          description="这里是我做的东西和写过的东西。置顶的排在前面，其余按发布时间倒序。想聊某一条，回到对话直接问就行。"
        />

        {/* 工具栏：搜索 + 类型筛选，都是前端过滤 */}
        <div className="mt-7 flex flex-wrap items-center gap-2">
          <label className="flex min-w-[200px] flex-1 items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2">
            <Search size={14} className="shrink-0 text-dim" />
            <input
              value={keyword}
              onChange={(event) => patchParams({ q: event.target.value })}
              placeholder="搜标题、简介、分类或标签"
              aria-label="搜索内容"
              className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-dim/80"
            />
            {keyword && (
              <button
                type="button"
                onClick={() => patchParams({ q: '' })}
                aria-label="清空搜索"
                className="shrink-0 text-dim transition-colors hover:text-ink"
              >
                <X size={14} />
              </button>
            )}
          </label>

          {kinds.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => patchParams({ kind: '' })}
                className={cn(
                  'rounded-full border px-3 py-1.5 text-[12px] transition-colors',
                  kind === ''
                    ? 'border-accent/45 bg-accent-soft text-ink'
                    : 'border-line text-dim hover:bg-surface-2 hover:text-ink',
                )}
              >
                全部
              </button>
              {kinds.map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => patchParams({ kind: kind === key ? '' : key })}
                  className={cn(
                    'rounded-full border px-3 py-1.5 text-[12px] transition-colors',
                    kind === key
                      ? 'border-accent/45 bg-accent-soft text-ink'
                      : 'border-line text-dim hover:bg-surface-2 hover:text-ink',
                  )}
                >
                  {CONTENT_KIND_LABELS[key as ContentKind] ?? key}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 标签云：点一下就把「有这条标签的内容」筛出来 */}
        {tags.length > 1 && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11.5px]">
            <span className="text-dim/80">标签</span>
            {tags.map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => patchParams({ tag: tag === name ? '' : name })}
                className={cn(
                  'rounded-full border px-2.5 py-1 transition-colors',
                  tag === name
                    ? 'border-accent/45 bg-accent-soft text-ink'
                    : 'border-line/80 text-dim hover:bg-surface-2 hover:text-ink',
                )}
              >
                {name}
              </button>
            ))}
          </div>
        )}

        {error && (
          <div className="mt-5">
            <InlineNotice tone="error">{error}</InlineNotice>
          </div>
        )}

        {loading && (
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className="h-[100px] animate-pulse rounded-xl bg-surface-2" />
            ))}
          </div>
        )}

        {!loading && !error && items.length === 0 && (
          <div className="mt-10 rounded-xl border border-line bg-surface px-5 py-10 text-center">
            <p className="text-[13.5px] text-ink">还没有公开的内容</p>
            <p className="mt-1.5 text-[12px] text-dim">
              上传并上架之后，这里会自动出现。现在也可以直接回到对话问我。
            </p>
            <Link
              to="/"
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-line px-3.5 py-2 text-[12.5px] text-dim transition-colors hover:bg-surface-2 hover:text-ink"
            >
              回到对话
            </Link>
          </div>
        )}

        {!loading && visible.length > 0 && (
          <>
            <p className="mt-6 text-[11.5px] text-dim">
              共 {visible.length} 条{filtering ? `（全部 ${total} 条）` : ''}
            </p>
            <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
              {visible.map((item) => (
                <ContentCard
                  key={item.id}
                  card={toCardData(item)}
                  date={formatDate(item.publishedAt)}
                  onOpen={(card) => navigate(`/p/${card.id}`)}
                />
              ))}
            </div>
            {hasMore && (
              <p className="mt-4 text-[11.5px] leading-[1.8] text-dim/80">
                列表一次最多取 100 条，这里只列了其中一部分；更多内容可以直接回对话问。
              </p>
            )}
          </>
        )}

        {!loading && items.length > 0 && visible.length === 0 && (
          <div className="mt-10 text-center">
            <p className="text-[13px] text-dim">没有匹配的内容，换个关键词试试。</p>
            {filtering && (
              <button
                type="button"
                onClick={() => setParams(new URLSearchParams(), { replace: true })}
                className="mt-3 rounded-lg border border-line px-3.5 py-2 text-[12.5px] text-dim transition-colors hover:bg-surface-2 hover:text-ink"
              >
                清空筛选
              </button>
            )}
          </div>
        )}
      </div>

      <footer className="mx-auto flex w-full max-w-[920px] flex-wrap items-center gap-x-4 gap-y-1 px-5 pb-10 text-[11px] text-dim md:px-8">
        <span>{profile.footer}</span>
        <Link to="/about" className="transition-colors hover:text-ink">
          关于
        </Link>
        <a href="/rss.xml" className="transition-colors hover:text-ink">
          RSS
        </a>
      </footer>
    </div>
  )
}
