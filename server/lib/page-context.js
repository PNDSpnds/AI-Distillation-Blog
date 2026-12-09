import { getDb } from '../repositories/db.js'

/**
 * 一个 URL 到底是"哪个页面、是否存在"，只在这里判断一次。
 *
 * 为什么要有这个文件：以前 index.js 里既算标题、又在最后 `app.get('*')` 无条件回 200，
 * 于是 `/p/不存在的id`、`/随便什么` 在爬虫眼里都是正常页面（软 404）。
 * 现在路由判定和页面元信息共用同一份结果：SEO 路由、状态码、title/description 都从它派生，
 * 不会出现"标题算对了、状态码忘了改"这种两处逻辑走岔的情况。
 */

/** 静态页面：路径固定，不需要查数据 */
const STATIC_PAGES = new Map([
  ['/', 'home'],
  ['/contents', 'contents'],
  ['/guestbook', 'guestbook'],
  ['/about', 'about'],
])

/** 去掉结尾斜杠并解码；`/contents/` 与 `/contents` 视为同一页 */
export function normalizePathname(rawPath) {
  let pathname = String(rawPath ?? '/')
  try {
    pathname = decodeURIComponent(pathname)
  } catch {
    // 非法转义（例如 %E0%A4%A）保持原样，按未知路径处理
  }
  if (!pathname.startsWith('/')) pathname = `/${pathname}`
  const trimmed = pathname.replace(/\/+$/, '')
  return trimmed === '' ? '/' : trimmed
}

/**
 * @returns {{ kind: 'home'|'contents'|'guestbook'|'guestbookThread'|'about'|'admin'|'article'|'missing', content?: object, message?: object }}
 */
export function resolvePageContext(rawPath) {
  const pathname = normalizePathname(rawPath)

  const staticKind = STATIC_PAGES.get(pathname)
  if (staticKind) return { kind: staticKind }

  // 后台由前端路由接管；它有自己的登录页，对爬虫也应该是"存在但别进来"
  if (pathname === '/admin' || pathname.startsWith('/admin/')) return { kind: 'admin' }

  const match = pathname.match(/^\/p\/([^/]+)$/)
  if (match) {
    const record = getDb().contents.find((item) => item.id === match[1])
    if (record && record.published && !record.deletedAt) return { kind: 'article', content: record }
    return { kind: 'missing' }
  }

  // 单条留言：被隐藏的留言当作不存在，与接口保持同一口径
  const thread = pathname.match(/^\/guestbook\/([^/]+)$/)
  if (thread) {
    const message = getDb().guestbookMessages.find((item) => item.id === thread[1])
    if (message && message.hidden !== true) return { kind: 'guestbookThread', message }
    return { kind: 'missing' }
  }

  return { kind: 'missing' }
}

/** 只给"确实存在、且希望被收录"的页面，sitemap 与 canonical 都用它 */
export function isIndexable(context) {
  return (
    context.kind === 'home' ||
    context.kind === 'contents' ||
    context.kind === 'guestbook' ||
    context.kind === 'guestbookThread' ||
    context.kind === 'about' ||
    context.kind === 'article'
  )
}
