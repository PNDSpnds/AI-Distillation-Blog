/** 简单的内存限流：按 IP 做滑动窗口计数，够个人站使用 */
export function createRateLimiter({ windowMs = 60_000, max = 10, message = '问得太快了，歇一会儿再问' } = {}) {
  const hits = new Map()

  /**
   * 只增不删的 Map 是内存泄漏：公网被扫描器拿不同 IP 刷时，每个 IP 都会留一条记录。
   * 用一个 unref 的定时器定期扫掉过期条目——进程退出时不会因此挂住。
   */
  const sweeper = setInterval(() => {
    const now = Date.now()
    for (const [ip, record] of hits) {
      if (now - record.start > windowMs) hits.delete(ip)
    }
  }, Math.max(windowMs, 30_000))
  sweeper.unref?.()

  return (request, response, next) => {
    const ip = request.ip ?? request.socket?.remoteAddress ?? 'unknown'
    const now = Date.now()
    const record = hits.get(ip)

    if (!record || now - record.start > windowMs) {
      hits.set(ip, { start: now, count: 1 })
      next()
      return
    }

    record.count += 1
    if (record.count > max) {
      response.status(429).json({ message })
      return
    }

    next()
  }
}
