import express from 'express'
import { badRequest, notFound } from '../lib/http-error.js'
import { asyncHandler } from '../middleware/errors.js'
import { findContent, listContents } from '../repositories/contents.js'
import { toPublicContent } from '../services/content-service.js'
import { getPublicProfile } from '../services/settings-service.js'
import { toAbsolutePath } from '../storage/local-storage.js'

const router = express.Router()

router.get('/health', (request, response) => {
  response.json({ ok: true, time: new Date().toISOString() })
})

/** 站点信息：开场白、推荐问题、页脚等 */
router.get('/profile', (request, response) => {
  response.json(getPublicProfile())
})

/** 公开内容列表：只返回已上架内容 */
router.get(
  '/contents',
  asyncHandler(async (request, response) => {
    const { kind, q, category, limit } = request.query

    // 夹在 1~100：负数曾经被 slice(0, -1) 当成"去掉最后一条"，上限形同虚设
    const requested = Number.parseInt(String(limit ?? '20'), 10)
    const max = Number.isFinite(requested) ? Math.min(Math.max(requested, 1), 100) : 20

    const all = listContents({
      kind: typeof kind === 'string' ? kind : undefined,
      category: typeof category === 'string' ? category : undefined,
      query: typeof q === 'string' ? q : undefined,
    })
    const items = all.slice(0, max)

    // total 让前端能说清"共几条"，hasMore 用来提示"这里只显示了最新 N 条"
    response.json({
      items: items.map((item) => toPublicContent(item, { includeBody: false })),
      total: all.length,
      hasMore: all.length > items.length,
    })
  }),
)

router.get(
  '/contents/:id',
  asyncHandler(async (request, response) => {
    const record = findContent(request.params.id)
    if (!record || !record.published || record.deletedAt) throw notFound('内容不存在或已下架')
    response.json({ item: toPublicContent(record) })
  }),
)

/** 下载附件：始终用上传时的原始文件名，浏览器体验更自然 */
router.get(
  '/download/:id',
  asyncHandler(async (request, response) => {
    const record = findContent(request.params.id)
    // 未上架或已删除的内容不能被公开下载：这是内容边界，不是可用性取舍
    if (!record || !record.published || record.deletedAt || !record.filePath) {
      throw notFound('这个内容没有可下载的文件')
    }

    let absolutePath
    try {
      absolutePath = toAbsolutePath(record.filePath)
    } catch {
      throw badRequest('文件路径异常')
    }

    response.download(absolutePath, record.fileName || undefined)
  }),
)

export default router
