import express from 'express'
import fs from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import path from 'node:path'
import {
  BIND_HOST,
  BRAND_DIR,
  COVER_DIR,
  LOG_DIR,
  PORT,
  ROOT_DIR,
  WEB_DIST,
  ensureDataDirs,
  getAdminPassword,
} from './config.js'
import { logEvent, printBanner } from './lib/app-log.js'
import { normalizePathname, resolvePageContext } from './lib/page-context.js'
import { siteOrigin } from './lib/site-origin.js'
import { evaluatePassword } from './lib/password-policy.js'
import { loadTlsOptions } from './lib/tls.js'
import { apiNotFound, errorHandler } from './middleware/errors.js'
import { securityHeaders, shouldEnableCsp } from './middleware/security-headers.js'
import adminBackupRoutes from './routes/admin-backups.js'
import adminContentRoutes from './routes/admin-contents.js'
import adminDistillRoutes from './routes/admin-distill.js'
import adminGuestbookRoutes from './routes/admin-guestbook.js'
import adminMaintenanceRoutes from './routes/admin-maintenance.js'
import adminSettingsRoutes from './routes/admin-settings.js'
import authRoutes from './routes/auth.js'
import chatRoutes from './routes/chat.js'
import guestbookRoutes from './routes/guestbook.js'
import publicRoutes from './routes/public.js'
import seoRoutes from './routes/seo.js'
import { getDb } from './repositories/db.js'
import { requireAuth } from './services/session.js'
import { getKeyStorageWarning, getLlmKey } from './services/secret-store.js'
import { resumePendingFactJobs } from './services/distill-sources-service.js'
import { runFactMigration } from './services/fact-migration.js'
import { reportOrphanFiles } from './services/storage-audit.js'
import { toBrandUrl, toCoverUrl } from './storage/local-storage.js'

ensureDataDirs()
// 启动时就把 Key 读进内存：顺带完成「.env 明文 → 加密存储」的迁移
getLlmKey()
// 旧版本的词条分类 key（award/experience…）迁到新的分类表，幂等
await runFactMigration()
// 上次退出时没跑完的词条整理，重启后接着跑
const resumed = resumePendingFactJobs()
if (resumed > 0) console.log(`[distill] 续跑 ${resumed} 份资料的词条整理`)
// 查一遍有没有"内容删了、附件还在"的孤儿文件（只提示，不自动删）
reportOrphanFiles()

const app = express()
// 只信任本机/内网代理，保证限流拿到的 IP 不会被随意伪造
app.set('trust proxy', 'loopback')
app.disable('x-powered-by')

app.use(securityHeaders({ enableCsp: shouldEnableCsp(WEB_DIST) }))
app.use(express.json({ limit: '1mb' }))

/** 封面是公开资源，直接静态托管；附件只走下载接口，避免被枚举 */
app.use(
  '/media/covers',
  express.static(COVER_DIR, { index: false, maxAge: '7d', fallthrough: true }),
)

/** 站点图标 / 头像：与封面一样是公开资源 */
app.use(
  '/media/brand',
  express.static(BRAND_DIR, { index: false, maxAge: '7d', fallthrough: true }),
)

app.use('/api', publicRoutes)
app.use('/api', chatRoutes)
app.use('/api', guestbookRoutes)

// sitemap / robots / rss：纯文本资源，不经过前端构建，也不进 /api 命名空间
app.use(seoRoutes)

// 后台接口：登录相关放在鉴权之前，其余统一要求登录
app.use('/api/admin', authRoutes)
app.use('/api/admin/contents', requireAuth, adminContentRoutes)
app.use('/api/admin/settings', requireAuth, adminSettingsRoutes)
app.use('/api/admin/backups', requireAuth, adminBackupRoutes)
app.use('/api/admin/distill', requireAuth, adminDistillRoutes)
app.use('/api/admin/guestbook', requireAuth, adminGuestbookRoutes)
app.use('/api/admin/maintenance', requireAuth, adminMaintenanceRoutes)

app.use('/api', apiNotFound)

// 前端构建产物：存在就托管，并做 SPA 回退；不存在时给出明确提示
if (fs.existsSync(path.join(WEB_DIST, 'index.html'))) {
  const indexHtmlPath = path.join(WEB_DIST, 'index.html')
  // 模板按 mtime 缓存：重新构建后文件名带新哈希，这里必须跟着换，否则页面会引到已删除的旧资源
  let templateCache = { mtime: -1, html: '' }

  const loadIndexTemplate = () => {
    const { mtimeMs } = fs.statSync(indexHtmlPath)
    if (mtimeMs !== templateCache.mtime) {
      templateCache = { mtime: mtimeMs, html: fs.readFileSync(indexHtmlPath, 'utf8') }
    }
    return templateCache.html
  }

  const escapeHtml = (value) =>
    String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')

  /**
   * 把站点信息注入 index.html。
   *
   * 这里做两件事，都是为了"第一帧就是对的"：
   * 1. 标题与 og 摘要写进源码——爬虫（微信、推特、Slack）不执行 JS，只能读到这里；
   * 2. 把完整的站点信息序列化进 <script type="application/json">，前端首帧直接用它渲染。
   *    否则前端只能先用本地演示数据画一帧，等 /api/profile 回来再替换，
   *    表现出来就是"刷新时先闪一下旧文案"。
   */
  const renderIndexHtml = (request) => {
    const { settings } = getDb()
    const siteNameText = settings.siteName || '对话式博客'
    const logoUrl = toBrandUrl(settings.logoPath)

    // 路由判定只做一次：状态码、标题、摘要、canonical 全部从这一个结果派生，
    // 不会出现"标题算对了、状态码忘了改"这种两处逻辑走岔的软 404。
    const page = resolvePageContext(request.path)
    const article = page.kind === 'article' ? page.content : null

    // 每个路由给一个正确标题，避免浏览器标签页在 JS 执行后再跳一次
    let pageTitle = siteNameText
    switch (page.kind) {
      case 'home':
        // 首页标题允许完全自定义；留空才退回默认拼法
        pageTitle = settings.tabTitle || `${siteNameText} · 对话主页`
        break
      case 'contents':
        pageTitle = `内容 · ${siteNameText}`
        break
      case 'about':
        pageTitle = `关于 · ${siteNameText}`
        break
      case 'guestbook':
        pageTitle = `留言 · ${siteNameText}`
        break
      case 'guestbookThread':
        pageTitle = page.message ? `${page.message.topic} · 留言 · ${siteNameText}` : `留言 · ${siteNameText}`
        break
      case 'admin':
        pageTitle = `${siteNameText} · 后台`
        break
      case 'article':
        pageTitle = `${article.title} · ${siteNameText}`
        break
      case 'missing':
        pageTitle = `页面不存在 · ${siteNameText}`
        break
    }

    const siteName = escapeHtml(siteNameText)
    const intro = String(settings.intro || settings.greeting || '一个可以用对话访问的个人博客。')
    const descriptionSource = article
      ? article.summary || intro
      : page.kind === 'about'
        ? settings.about || intro
        : page.kind === 'guestbookThread' && page.message
          ? `${page.message.nickname}：${page.message.body}`
          : intro
    const description = escapeHtml(descriptionSource.replace(/\s+/g, ' ').slice(0, 120))

    // 绝对地址只认配置的 SITE_ORIGIN，不拿请求 Host 拼（见 lib/site-origin.js）
    const origin = siteOrigin(request)
    // 分享链接里带查询参数（?q= / ?tag=）不该产生多份 canonical
    const canonical = `${origin}${normalizePathname(request.path)}`
    // 分享卡片优先用这篇文章自己的封面；没有封面才退回站点图标
    const rawImage = toCoverUrl(article?.coverPath) || logoUrl || ''
    const image = rawImage ? (rawImage.startsWith('http') ? rawImage : `${origin}${rawImage}`) : ''

    // 前端首帧要用的数据。`<` 一律转成 \u003c，避免站点名里写了 </script> 把页面截断
    const bootProfile = JSON.stringify({
      siteName: siteNameText,
      ownerName: settings.ownerName || '',
      greeting: settings.greeting || '',
      intro: settings.intro || '',
      about: settings.about || '',
      suggestions: (settings.suggestions ?? []).slice(0, 6),
      footer: settings.footer || '',
      logoUrl,
      tabTitle: settings.tabTitle || '',
    }).replace(/</g, '\\u003c')

    let html = loadIndexTemplate()
      .replaceAll('__SITE_NAME__', siteName)
      .replaceAll('__PAGE_TITLE__', escapeHtml(pageTitle))
      .replaceAll('__SITE_DESC__', description)
      .replaceAll('__SITE_URL__', escapeHtml(canonical))
      .replaceAll('__CANONICAL__', escapeHtml(canonical))
      .replaceAll('__PAGE_TYPE__', article ? 'article' : 'website')
      .replaceAll('__PAGE_IMAGE__', escapeHtml(image))
      .replaceAll('__TWITTER_CARD__', image ? 'summary_large_image' : 'summary')
      .replaceAll('__SITE_PROFILE__', bootProfile)

    // 上传了站点图标就替换内置 favicon；没上传时保持原样（开发模式也不受影响）
    if (logoUrl) {
      html = html.replace(
        '<link rel="icon" type="image/svg+xml" href="/favicon.svg" />',
        `<link rel="icon" href="${escapeHtml(logoUrl)}" />`,
      )
    }

    // 不存在的地址不给 canonical：把 404 的 canonical 指到某个真页面，
    // 等于告诉搜索引擎"这个地址的内容就是那一页"，是最容易制造重复收录的写法。
    if (page.kind === 'missing') {
      html = html.replace(/[ \t]*<link rel="canonical"[^>]*>\r?\n?/, '')
    }

    return html
  }

  app.use(
    express.static(WEB_DIST, {
      // index.html 交给下面的回退逻辑处理（需要注入站点信息），这里不直接吐
      index: false,
      // 带哈希的静态资源可以长缓存，index.html 不能缓存
      setHeaders(response, filePath) {
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          response.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
        }
      },
    }),
  )

  app.get('*', (request, response) => {
    const page = resolvePageContext(request.path)
    // 不存在的路径要如实回 404：否则爬虫会把它当成正常页面收录，
    // 站内也会出现"任意乱码地址都能打开一个空白页"的错觉。
    const missing = page.kind === 'missing'
    if (missing) response.setHeader('X-Robots-Tag', 'noindex')
    response.setHeader('Cache-Control', 'no-cache')
    response.status(missing ? 404 : 200).type('html').send(renderIndexHtml(request))
  })
} else {
  app.get('*', (request, response) => {
    response
      .status(503)
      .type('html')
      .send(
        `<!doctype html><meta charset="utf-8"><title>前端未构建</title>
         <body style="font-family:system-ui;padding:40px;line-height:1.8">
         <h1>还没有前端构建产物</h1>
         <p>请在项目根目录双击 <code>start.bat</code>，或手动执行：</p>
         <pre>cd web
npm install
npm run build</pre>
         <p>完成后刷新本页。</p></body>`,
      )
  })
}

app.use(errorHandler)

/**
 * 有证书就用 HTTPS，没有就退回 HTTP。
 * 这就是"对外开放"的推荐形态：Node 自己终结 TLS，隧道/反代只做 TCP 透传，
 * 密码、Cookie、保存 Key 的请求体全程加密，不需要额外装 Caddy/Nginx。
 */
function readVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'))
    return pkg.version ? `v${pkg.version}` : ''
  } catch {
    return ''
  }
}

const tls = loadTlsOptions()
const server = tls ? https.createServer(tls, app) : http.createServer(app)

server.listen(PORT, BIND_HOST, () => {
  const scheme = tls ? 'https' : 'http'
  const address = `${scheme}://${BIND_HOST === '0.0.0.0' ? 'localhost' : BIND_HOST}:${PORT}`
  const version = readVersion()

  // 窗口只打一块启动牌。连接、报错、清理这些都进 data/logs/server.log——
  // 一屏都是日志的时候，真正要看的地址和证书剩几天反而被刷走了。
  printBanner([
    `  蒸馏博客  ${version}`,
    `  ${address}/`,
    `  后台  ${address}/admin`,
    tls?.info?.daysLeft !== undefined
      ? `  证书  还剩 ${tls.info.daysLeft} 天`
      : '  证书  没有证书，本次是 HTTP',
    `  数据  ${path.join(ROOT_DIR, 'data')}`,
    `  日志  ${path.join(LOG_DIR, 'server.log')}`,
    '  停止  Ctrl+C',
  ])
  logEvent(`启动 ${address}（${version}）`)

  const warn = (message) => {
    console.warn(`  [!] ${message}`)
    logEvent(`[warn] ${message}`)
  }

  if (!tls) {
    warn('没有证书，当前是 HTTP。要对外提供 HTTPS，把 fullchain.pem + privkey.pem 放进 data/certs/')
  }

  if (BIND_HOST !== '127.0.0.1' && BIND_HOST !== 'localhost' && BIND_HOST !== '::1') {
    warn(`正在监听 ${BIND_HOST}，局域网/公网可能都能访问`)
    if (tls) {
      warn('已启用 HTTPS，可以对外；但请确认只放行需要的端口')
    } else {
      warn('目前是 HTTP，外网访问会明文传输密码与 Cookie，不要这样对外开放')
    }
    warn('只在本机用的话，把 .env 里的 BIND_HOST 删掉（默认 127.0.0.1）')
  }

  const passwordState = evaluatePassword(getAdminPassword())
  if (!passwordState.safe) {
    warn(`后台密码不够安全：${passwordState.reason}`)
    warn('请修改 .env 里的 ADMIN_PASSWORD（至少 12 位，字母+数字混合）')
    warn('未改密码前，后台不允许修改模型 Key 与模型地址')
  }

  const keyWarning = getKeyStorageWarning()
  if (keyWarning) warn(keyWarning)
})

// Ctrl+C 时优雅退出，避免写入中断
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    logEvent('收到停止信号，正在关闭')
    console.log('\n  已退出')
    server.close(() => process.exit(0))
    // 兜底：3 秒内没关干净就强制退出
    setTimeout(() => process.exit(0), 3000).unref()
  })
}
