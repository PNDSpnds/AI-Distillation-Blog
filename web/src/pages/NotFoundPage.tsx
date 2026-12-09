import { ArrowLeft, Library } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useProfile } from '@/lib/profile-context'
import { useDocumentTitle } from '@/lib/use-document-title'

/** 404：外壳仍在，所以不用担心"没路了"——侧栏就在左边 */
export function NotFoundPage() {
  const profile = useProfile()
  useDocumentTitle(`页面不存在 · ${profile.siteName}`)

  return (
    <div className="flex h-full flex-col items-center justify-center px-6 text-center">
      <p className="font-serif text-[56px] leading-none text-accent">404</p>
      <h1 className="mt-4 font-serif text-[24px]">这页还没有写</h1>
      <p className="mt-2 text-[13.5px] text-dim">地址可能变了，也可能从来不存在。</p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-lg border border-line px-4 py-2 text-[13px] text-dim transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <ArrowLeft size={15} />
          回到主页
        </Link>
        <Link
          to="/contents"
          className="inline-flex items-center gap-1.5 rounded-lg border border-line px-4 py-2 text-[13px] text-dim transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <Library size={15} />
          看看全部内容
        </Link>
      </div>
    </div>
  )
}
