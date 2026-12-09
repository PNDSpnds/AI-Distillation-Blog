import express from 'express'
import { siteOrigin } from '../lib/site-origin.js'
import { listContents } from '../repositories/contents.js'
import { getDb } from '../repositories/db.js'

const router = express.Router()

/**
 * 站点对外的绝对地址。
 * 实现只有一份（lib/site-origin.js）：优先配置的 SITE_ORIGIN，其次才是请求 Host。
 */
export const requestOrigin = siteOrigin

function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/** sitemap 只认日期，统一 YYYY-MM-DD；无效时间返回空串（spec 允许省略 lastmod） */
function toDateOnly(value) {
  const time = Date.parse(value)
  if (!Number.isFinite(time)) return ''
  return new Date(time).toISOString().slice(0, 10)
}

/** 单个 URL 条目；lastmod 为空时整段省掉，不输出空标签 */
function urlEntry({ loc, lastmod, changefreq, priority }) {
  const parts = [`    <loc>${escapeXml(loc)}</loc>`]
  if (lastmod) parts.push(`    <lastmod>${lastmod}</lastmod>`)
  if (changefreq) parts.push(`    <changefreq>${changefreq}</changefreq>`)
  if (priority) parts.push(`    <priority>${priority}</priority>`)
  return `  <url>\n${parts.join('\n')}\n  </url>`
}

router.get('/sitemap.xml', (request, response) => {
  const origin = requestOrigin(request)
  const { contents } = getDb()

  const entries = [
    { loc: `${origin}/`, changefreq: 'daily', priority: '1.0' },
    { loc: `${origin}/contents`, changefreq: 'weekly', priority: '0.8' },
    { loc: `${origin}/guestbook`, changefreq: 'weekly', priority: '0.6' },
    { loc: `${origin}/about`, changefreq: 'monthly', priority: '0.5' },
    ...listContents().map((item) => ({
      loc: `${origin}/p/${encodeURIComponent(item.id)}`,
      lastmod: toDateOnly(item.updatedAt ?? item.publishedAt),
      changefreq: 'monthly',
      priority: '0.7',
    })),
  ]

  // 内容被删到下架时，listContents 已经不返回它了；这里再兜一层，保证不会把回收站写出去
  const publishedIds = new Set(contents.filter((item) => item.published && !item.deletedAt).map((item) => item.id))
  const valid = entries.filter((entry) => !entry.loc.includes('/p/') || publishedIds.has(entry.loc.split('/p/')[1]))

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...valid.map(urlEntry),
    '</urlset>',
    '',
  ].join('\n')

  response.setHeader('Cache-Control', 'public, max-age=600')
  response.type('application/xml').send(xml)
})

router.get('/robots.txt', (request, response) => {
  const origin = requestOrigin(request)
  const lines = [
    'User-agent: *',
    'Allow: /',
    // 后台与接口不需要被收录；附件下载也不该被爬虫当页面抓
    'Disallow: /admin',
    'Disallow: /api/',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ]

  response.setHeader('Cache-Control', 'public, max-age=600')
  response.type('text/plain').send(lines.join('\n'))
})

/**
 * RSS 2.0。
 * 只放摘要不放全文：摘要已经能说明这篇讲什么，全文留给站内阅读，
 * 这样读者点进来看到的是排版好的页面，而不是一堆无样式的文本。
 */
function renderRss(request) {
  const origin = requestOrigin(request)
  const { settings } = getDb()
  const siteName = settings.siteName || '对话式博客'
  const description = String(settings.intro || settings.greeting || '').replace(/\s+/g, ' ').slice(0, 200)
  const items = listContents().filter((item) => item.published && !item.deletedAt)

  const latest = items
    .map((item) => Date.parse(item.updatedAt ?? item.publishedAt ?? item.createdAt))
    .filter((time) => Number.isFinite(time))
    .sort((left, right) => right - left)[0]

  const itemXml = items.map((item) => {
    const link = `${origin}/p/${encodeURIComponent(item.id)}`
    const pubDate = new Date(Date.parse(item.publishedAt ?? item.createdAt) || Date.now()).toUTCString()
    return [
      '    <item>',
      `      <title>${escapeXml(item.title)}</title>`,
      `      <link>${escapeXml(link)}</link>`,
      `      <guid isPermaLink="true">${escapeXml(link)}</guid>`,
      `      <pubDate>${pubDate}</pubDate>`,
      `      <category>${escapeXml(item.category || '未分类')}</category>`,
      `      <description>${escapeXml(item.summary)}</description>`,
      '    </item>',
    ].join('\n')
  })

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    `    <title>${escapeXml(siteName)}</title>`,
    `    <link>${escapeXml(`${origin}/`)}</link>`,
    `    <description>${escapeXml(description)}</description>`,
    '    <language>zh-CN</language>',
    `    <lastBuildDate>${new Date(latest || Date.now()).toUTCString()}</lastBuildDate>`,
    `    <atom:link href="${escapeXml(`${origin}/rss.xml`)}" rel="self" type="application/rss+xml" />`,
    ...itemXml,
    '  </channel>',
    '</rss>',
    '',
  ].join('\n')
}

// /feed.xml 是很多阅读器/工具默认会试的地址，和 /rss.xml 输出同一份
router.get(['/rss.xml', '/feed.xml'], (request, response) => {
  response.setHeader('Cache-Control', 'public, max-age=600')
  response.type('application/rss+xml').send(renderRss(request))
})

export default router
