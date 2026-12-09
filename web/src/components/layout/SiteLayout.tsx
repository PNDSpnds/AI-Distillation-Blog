import { Menu, SquarePen } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { BrandMark } from '@/components/ui/BrandMark'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { useChatContext } from '@/lib/chat-context'
import { useProfile } from '@/lib/profile-context'
import { Ambience, type AmbienceVariant } from './Ambience'
import { ChatProvider } from './ChatProvider'
import { MobileNav } from './MobileNav'
import { Sidebar } from './Sidebar'

interface Section {
  variant: AmbienceVariant
  /** 换栏目时用它当 key：同一栏目内的变化（搜索、翻标签）不重放入场动画 */
  key: string
  /** 侧栏高亮的是哪一格 */
  active: 'home' | 'contents' | 'guestbook' | 'about'
}

/** 手机端顶栏没有侧栏可看，用栏目名代替站名，让人知道自己在哪 */
const SECTION_LABELS: Record<string, string> = {
  home: '对话',
  contents: '内容',
  article: '内容',
  guestbook: '留言',
  about: '关于',
  missing: '页面不存在',
}

function sectionOf(pathname: string): Section {
  if (pathname === '/') return { variant: 'chat', key: 'home', active: 'home' }
  if (pathname === '/guestbook' || pathname.startsWith('/guestbook/'))
    return { variant: 'guestbook', key: 'guestbook-thread', active: 'guestbook' }
  if (pathname === '/about') return { variant: 'about', key: 'about', active: 'about' }
  if (pathname.startsWith('/p/')) return { variant: 'article', key: 'article', active: 'contents' }
  if (pathname === '/contents') return { variant: 'contents', key: 'contents', active: 'contents' }
  return { variant: 'missing', key: 'missing', active: 'home' }
}

/**
 * 全站外壳（公开页面）。
 *
 * 关键决定：对话、内容库、内容详情、关于页共用这一个壳，侧栏不随页面卸载。
 * 以前内容库和关于页各自复制了一份「回到对话」的顶栏，结果是点进内容页侧栏整个消失，
 * 想换页面必须先回首页——导航位置每次都变，人就得重新找路。
 *
 * 顺带把 useChat 提到这一层（ChatProvider）：浏览内容时对话还在跑，回来接着看。
 */
export function SiteLayout() {
  return (
    <ChatProvider>
      <Shell />
    </ChatProvider>
  )
}

function Shell() {
  const profile = useProfile()
  const location = useLocation()
  const navigate = useNavigate()
  const chat = useChatContext()
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [confirmNewChat, setConfirmNewChat] = useState(false)

  const section = sectionOf(location.pathname)

  const closeMobileNav = useCallback(() => setMobileNavOpen(false), [])
  const openMobileNav = useCallback(() => setMobileNavOpen(true), [])

  const beginNewChat = useCallback(() => {
    chat.resetChat()
    setMobileNavOpen(false)
    setConfirmNewChat(false)
    // 在别的栏目点「新对话」，语义是"回到对话并从空白开始"
    if (location.pathname !== '/') navigate('/')
  }, [chat, location.pathname, navigate])

  /**
   * 「新对话」会清掉本地存档，而且对话没有服务端副本——清掉就真的没了。
   * 已经聊过的时候先问一句，误触的代价太大了。
   */
  const handleNewChat = useCallback(() => {
    if (chat.hasMessages) {
      setConfirmNewChat(true)
      return
    }
    beginNewChat()
  }, [beginNewChat, chat.hasMessages])

  // 抽屉打开时锁住页面滚动，避免背景跟着滑动
  useEffect(() => {
    if (!mobileNavOpen) return
    const original = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = original
    }
  }, [mobileNavOpen])

  // Esc 关闭移动端抽屉
  useEffect(() => {
    if (!mobileNavOpen) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMobileNav()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [mobileNavOpen, closeMobileNav])

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-bg text-ink">
      <Sidebar
        onNewChat={handleNewChat}
        activeSection={section.active}
        chatting={chat.hasMessages}
      />
      <MobileNav
        open={mobileNavOpen}
        onClose={closeMobileNav}
        onNewChat={handleNewChat}
        activeSection={section.active}
        chatting={chat.hasMessages}
      />

      <div className="relative flex min-w-0 flex-1 flex-col" inert={mobileNavOpen}>
        <Ambience variant={section.variant} />

        <header className="relative z-10 flex h-14 shrink-0 items-center gap-3 border-b border-line bg-bg/80 px-4 backdrop-blur md:hidden">
          <button
            type="button"
            onClick={openMobileNav}
            aria-label="打开菜单"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-dim transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <Menu size={20} strokeWidth={1.7} />
          </button>

          <div className="flex min-w-0 items-center gap-2" title={profile.siteName}>
            <BrandMark size="sm" />
            <span className="truncate text-[13px] text-ink/80">
              {SECTION_LABELS[section.key] ?? ''}
            </span>
          </div>

          <div className="ml-auto">
            {chat.hasMessages && (
              <button
                type="button"
                onClick={handleNewChat}
                aria-label="新对话"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-dim transition-colors hover:bg-surface-2 hover:text-ink"
              >
                <SquarePen size={18} strokeWidth={1.7} />
              </button>
            )}
          </div>
        </header>

        {/* 换栏目时只让内容层淡入，外壳不动——切换看起来是"换内容"，不是"换网站" */}
        <main
          key={section.key}
          className="animate-page-enter relative z-10 flex min-h-0 flex-1 flex-col"
        >
          <Outlet />
        </main>
      </div>

      <ConfirmDialog
        open={confirmNewChat}
        title="开一段新对话？"
        description="开始新的对话，聊天就找不回来了。想保存可以先点对话上方的「复制对话」。找不到对话页面了？点击头像即可。"
        confirmLabel="开始新对话"
        cancelLabel="继续这段"
        danger
        onConfirm={beginNewChat}
        onCancel={() => setConfirmNewChat(false)}
      />
    </div>
  )
}
