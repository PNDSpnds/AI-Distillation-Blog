import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { SiteLayout } from '@/components/layout/SiteLayout'
import { ProfileProvider } from '@/lib/ProfileProvider'
import { ThemeProvider } from '@/lib/theme'
import { PublicChatPage } from '@/pages/PublicChatPage'

/**
 * 路由级懒加载：访客只打开首页时，不需要把整个后台（编辑页、蒸馏面板）一起下载。
 * 首页与站点外壳保持同步引入，避免导航栏出现"先空一下再出来"的闪烁。
 */
const AdminLayout = lazy(() =>
  import('@/components/admin/AdminLayout').then((module) => ({ default: module.AdminLayout })),
)
const AdminLoginPage = lazy(() =>
  import('@/pages/admin/AdminLoginPage').then((module) => ({ default: module.AdminLoginPage })),
)
const AdminOverviewPage = lazy(() =>
  import('@/pages/admin/AdminOverviewPage').then((module) => ({ default: module.AdminOverviewPage })),
)
const AdminContentsPage = lazy(() =>
  import('@/pages/admin/AdminContentsPage').then((module) => ({ default: module.AdminContentsPage })),
)
const AdminContentEditorPage = lazy(() =>
  import('@/pages/admin/AdminContentEditorPage').then((module) => ({
    default: module.AdminContentEditorPage,
  })),
)
const AdminDistillPage = lazy(() =>
  import('@/pages/admin/AdminDistillPage').then((module) => ({ default: module.AdminDistillPage })),
)
const AdminGuestbookPage = lazy(() =>
  import('@/pages/admin/AdminGuestbookPage').then((module) => ({
    default: module.AdminGuestbookPage,
  })),
)
const AdminSettingsPage = lazy(() =>
  import('@/pages/admin/AdminSettingsPage').then((module) => ({
    default: module.AdminSettingsPage,
  })),
)
const PublicContentPage = lazy(() =>
  import('@/pages/PublicContentPage').then((module) => ({ default: module.PublicContentPage })),
)
const PublicContentsPage = lazy(() =>
  import('@/pages/PublicContentsPage').then((module) => ({ default: module.PublicContentsPage })),
)
const PublicAboutPage = lazy(() =>
  import('@/pages/PublicAboutPage').then((module) => ({ default: module.PublicAboutPage })),
)
const PublicGuestbookPage = lazy(() =>
  import('@/pages/PublicGuestbookPage').then((module) => ({
    default: module.PublicGuestbookPage,
  })),
)
const PublicGuestbookThreadPage = lazy(() =>
  import('@/pages/PublicGuestbookThreadPage').then((module) => ({
    default: module.PublicGuestbookThreadPage,
  })),
)
const NotFoundPage = lazy(() =>
  import('@/pages/NotFoundPage').then((module) => ({ default: module.NotFoundPage })),
)

/** 懒加载分包的空白只有一瞬间，用一行灰字占位，避免整页闪白 */
function RouteFallback() {
  return (
    <div className="flex min-h-dvh items-center justify-center text-[13px] text-dim">
      正在加载…
    </div>
  )
}

export default function App() {
  return (
    <ThemeProvider>
      <ProfileProvider>
        <BrowserRouter>
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              {/* 公开页面共用一个外壳：侧栏、移动端导航、背景光都在这层，切页面不重建 */}
              <Route element={<SiteLayout />}>
                <Route path="/" element={<PublicChatPage />} />
                <Route path="/contents" element={<PublicContentsPage />} />
                <Route path="/guestbook" element={<PublicGuestbookPage />} />
            {/* 单条留言：卡片点开之后的详情，回复与点赞都在这里 */}
            <Route path="/guestbook/:id" element={<PublicGuestbookThreadPage />} />
                <Route path="/about" element={<PublicAboutPage />} />
                <Route path="/p/:id" element={<PublicContentPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>

              <Route path="/admin/login" element={<AdminLoginPage />} />
              <Route path="/admin" element={<AdminLayout />}>
                <Route index element={<AdminOverviewPage />} />
                <Route path="contents" element={<AdminContentsPage />} />
                <Route path="contents/new" element={<AdminContentEditorPage />} />
                <Route path="contents/:id/edit" element={<AdminContentEditorPage />} />
                <Route path="distill" element={<AdminDistillPage />} />
                <Route path="guestbook" element={<AdminGuestbookPage />} />
                <Route path="settings" element={<AdminSettingsPage />} />
              </Route>
            </Routes>
          </Suspense>
        </BrowserRouter>
      </ProfileProvider>
    </ThemeProvider>
  )
}
