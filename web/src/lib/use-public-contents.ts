import { useEffect, useState } from 'react'
import { ApiError, fetchPublicContents } from '@/lib/api'
import type { PublicContentSummary } from '@/types/content'

/**
 * 公开内容列表。内容库和关于页都要用（关于页要显示条数与最近更新时间），
 * 所以收成一个钩子，免得两处各写一遍同样的请求与错误处理。
 *
 * total / hasMore 来自服务端：列表一次最多取 100 条，超过时要能说清"还有更多"，
 * 否则内容长到 100 条以后会安静地少几条，谁也不知道。
 */
export function usePublicContents() {
  const [items, setItems] = useState<PublicContentSummary[]>([])
  const [total, setTotal] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false

    fetchPublicContents()
      .then((data) => {
        if (cancelled) return
        setItems(data.items)
        setTotal(data.total ?? data.items.length)
        setHasMore(data.hasMore ?? false)
      })
      .catch((requestError) => {
        if (!cancelled) {
          setError(requestError instanceof ApiError ? requestError.message : '内容加载失败')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [])

  return { items, total, hasMore, loading, error }
}
