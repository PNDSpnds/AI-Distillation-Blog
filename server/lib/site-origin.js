import { SITE_ORIGIN } from '../config.js'

/**
 * 站点的绝对地址（canonical、og:url、sitemap、RSS 用）。
 *
 * 只有一种可信来源：配置里的 SITE_ORIGIN。请求里的 Host 由客户端提供，
 * 拿它拼"正式地址"等于把 SEO 的指向交给对方（伪造 Host 就能让页面宣称
 * 自己是别的域名）。没配置时才退回 Host，只为本机与局域网调试方便。
 */
export function siteOrigin(request) {
  if (SITE_ORIGIN) return SITE_ORIGIN

  const host = String(request.get('host') ?? '').trim()
  const safeHost = /^[a-z0-9.[\]:-]+$/i.test(host) ? host : 'localhost:8787'

  const forwarded = String(request.get('x-forwarded-proto') ?? '')
    .split(',')[0]
    .trim()
    .toLowerCase()
  const protocol = forwarded === 'https' || forwarded === 'http' ? forwarded : request.protocol

  return `${protocol}://${safeHost}`
}
