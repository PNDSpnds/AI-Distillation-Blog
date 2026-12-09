import { ArrowRight, ArrowUpRight, MessageCircle } from 'lucide-react'
import { Link } from 'react-router-dom'
import { MarkdownBody } from '@/components/ui/MarkdownBody'
import { PageHeader } from '@/components/ui/PageHeader'
import { useProfile } from '@/lib/profile-context'
import { useDocumentTitle } from '@/lib/use-document-title'
import { usePublicContents } from '@/lib/use-public-contents'

function Figure({ value, label, wide }: { value: string; label: string; wide?: boolean }) {  return (
    <div className="px-4 py-4 md:px-5">
      <dd
        className={
          wide
            ? 'font-serif text-[16px] leading-none text-ink tabular-nums md:text-[17px]'
            : 'font-serif text-[22px] leading-none text-ink tabular-nums'
        }
      >
        {value}
      </dd>
      <dt className="mt-2 text-[11px] tracking-[0.06em] text-dim">{label}</dt>
    </div>
  )
}

/**
 * 正文如果自己带了一行标题（写「关于页」时很容易顺手写 `## 关于我`），
 * 页面上已经有同名大标题了，这里把重复的那一行去掉，避免一个名字出现两次。
 */
function stripDuplicateTitle(source: string, candidates: string[]) {
  const lines = source.split('\n')
  const firstIndex = lines.findIndex((line) => line.trim())
  if (firstIndex === -1) return source

  const heading = /^#{1,3}\s+(.+?)\s*#*$/.exec(lines[firstIndex].trim())
  if (!heading) return source

  const text = heading[1].trim()
  if (!candidates.some((candidate) => candidate.trim() === text)) return source

  return lines
    .slice(firstIndex + 1)
    .join('\n')
    .replace(/^\s+/, '')
}

/**
 * 关于页。
 *
 * 为什么不做成"关于我"这种固定模板：访客真正想要的不是一段简历，
 * 而是"我能问什么、问了会得到什么"。
 *
 * 版式上也不再是"标题 + 一大段字"：先给一句自述，再用一行数字交代这个站有多大，
 * 正文和提问入口分成两栏——长文字需要旁边有东西扶着，才不会显得空。
 */
export function PublicAboutPage() {
  const profile = useProfile()
  const about = (profile.about ?? '').trim()
  const { items } = usePublicContents()

  useDocumentTitle(`关于 · ${profile.siteName}`)

  // 用最大日期而不是第一条：置顶的内容会排在列表最前，但它未必是最新的
  const latest = items.reduce((acc, item) => {
    const date = item.publishedAt?.slice(0, 10) ?? ''
    return date > acc ? date : acc
  }, '')
  const tagCount = new Set(items.flatMap((item) => item.tags)).size
  const title = profile.ownerName ? `关于 ${profile.ownerName}` : '关于这里'
  const body = stripDuplicateTitle(about, [
    title,
    profile.ownerName,
    '关于',
    '关于我',
    profile.siteName,
  ])

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-[860px] px-5 pb-12 pt-10 md:px-8 md:pt-14">
        <PageHeader eyebrow="关于" title={title} description={profile.intro || undefined} />

        {/* 一行事实：给后面的大段文字一个落点，也顺手回答了"这里有多少东西"。
            窄屏时分三列会把日期挤断，改成竖排三行。 */}
        <dl className="mt-8 grid grid-cols-1 divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface/70 backdrop-blur sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <Figure value={String(items.length)} label="条内容" />
          <Figure value={latest || '—'} label="最近更新" wide />
          <Figure value={String(tagCount)} label="个标签" />
        </dl>

        <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_236px] lg:gap-12">
          <div className="min-w-0">
            {body ? (
              <MarkdownBody source={body} className="text-[15px] leading-[1.95] text-ink" />
            ) : (
              <div className="rounded-xl border border-line bg-surface px-5 py-6">
                <p className="text-[13.5px] leading-[1.85] text-ink">这里还没写自我介绍。</p>
                <p className="mt-1.5 text-[12.5px] leading-[1.8] text-dim">
                  不过没关系——这个博客的主页本来就是用来问的，自我介绍留给对话慢慢说。
                </p>
              </div>
            )}

            <div className="mt-8 flex flex-wrap items-center gap-2 border-t border-line pt-6 text-[12.5px]">
              <Link
                to="/contents"
                className="group inline-flex items-center gap-1.5 rounded-lg border border-line px-3.5 py-2 text-dim transition-colors hover:bg-surface-2 hover:text-ink"
              >
                看看全部内容
                <ArrowRight
                  size={13}
                  className="transition-transform group-hover:translate-x-0.5"
                />
              </Link>
              <a
                href="/rss.xml"
                className="rounded-lg border border-line px-3.5 py-2 text-dim transition-colors hover:bg-surface-2 hover:text-ink"
              >
                订阅 RSS
              </a>
            </div>
          </div>

          {/* 右侧：不抢正文，但始终给一条"接下来能干什么" */}
          {profile.suggestions.length > 0 && (
            <aside className="lg:sticky lg:top-6 lg:self-start">
              <h2 className="text-[11px] uppercase tracking-[0.2em] text-dim">可以直接问</h2>
              <div className="mt-3 flex flex-col">
                {profile.suggestions.map((item) => (
                  <Link
                    key={item.text}
                    to={`/?q=${encodeURIComponent(item.text)}`}
                    className="group flex items-start gap-2.5 border-b border-line/70 py-3 text-[13px] transition-colors last:border-b-0 hover:text-accent"
                  >
                    <MessageCircle
                      size={14}
                      className="mt-0.5 shrink-0 text-accent/80"
                      strokeWidth={1.8}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-ink transition-colors group-hover:text-accent">
                        {item.text}
                      </span>
                      {item.hint && (
                        <span className="mt-0.5 block text-[11.5px] text-dim">{item.hint}</span>
                      )}
                    </span>
                    <ArrowUpRight
                      size={13}
                      className="mt-0.5 shrink-0 text-dim opacity-0 transition-opacity group-hover:opacity-100"
                    />
                  </Link>
                ))}
              </div>
            </aside>
          )}
        </div>
      </div>

      <footer className="mx-auto flex w-full max-w-[860px] flex-wrap items-center gap-x-4 gap-y-1 px-5 pb-10 text-[11px] text-dim md:px-8">
        <span>{profile.footer}</span>
        <Link to="/contents" className="transition-colors hover:text-ink">
          内容
        </Link>
        <a href="/rss.xml" className="transition-colors hover:text-ink">
          RSS
        </a>
      </footer>
    </div>
  )
}
