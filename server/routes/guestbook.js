import express from 'express'
import { asyncHandler } from '../middleware/errors.js'
import { createRateLimiter } from '../middleware/rate-limit.js'
import {
  findPublicMessage,
  likeMessage,
  likeReply,
  listPublicMessages,
  publishMessage,
  publishReply,
  recordView,
  toPublicMessage,
  viewerKey,
} from '../services/guestbook-service.js'

const router = express.Router()

/**
 * 留言是"一次就公开"的动作，比提问更该限速：
 * 同一个 IP 一小时最多 3 条留言、10 条回复，误伤概率很低，刷屏成本很高。
 */
const messageLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 3,
  message: '留言发得太频繁了，歇一会儿再来',
})
const replyLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: '回复发得太频繁了，歇一会儿再来',
})
/** 点赞与浏览是高频低价值动作：单独一个宽松的限制，防脚本刷数字 */
const reactLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 120,
  message: '操作太频繁了，慢一点',
})

/** 公开留言列表：已隐藏的不返回，联系方式不出现在任何字段里 */
router.get('/guestbook', (request, response) => {
  const items = listPublicMessages(viewerKey(request.ip))
  response.json({ items, total: items.length })
})

/** 单条留言：详情页用 */
router.get('/guestbook/:id', (request, response) => {
  const item = findPublicMessage(request.params.id, viewerKey(request.ip))
  if (!item) {
    response.status(404).json({ error: '留言不存在' })
    return
  }
  response.json({ item })
})

/** 浏览一次：同一个人只算一次，返回最新计数 */
router.post(
  '/guestbook/:id/view',
  reactLimiter,
  asyncHandler(async (request, response) => {
    const item = await recordView(request.params.id, viewerKey(request.ip))
    response.json({ views: item?.views ?? 0 })
  }),
)

router.post(
  '/guestbook/:id/like',
  reactLimiter,
  asyncHandler(async (request, response) => {
    response.json(await likeMessage(request.params.id, viewerKey(request.ip)))
  }),
)

router.post(
  '/guestbook/:id/replies/:replyId/like',
  reactLimiter,
  asyncHandler(async (request, response) => {
    response.json(await likeReply(request.params.id, request.params.replyId, viewerKey(request.ip)))
  }),
)

router.post(
  '/guestbook',
  messageLimiter,
  asyncHandler(async (request, response) => {
    const record = await publishMessage({
      payload: request.body,
      ip: request.ip,
      userAgent: request.get('user-agent') ?? '',
    })

    // 直接返回刚建好的那条，前端不必再拉一次全量列表
    response.status(201).json({
      item: toPublicMessage({ ...record, replies: [] }, { viewer: viewerKey(request.ip) }),
    })
  }),
)

router.post(
  '/guestbook/:id/replies',
  replyLimiter,
  asyncHandler(async (request, response) => {
    const record = await publishReply({
      messageId: request.params.id,
      payload: request.body,
      ip: request.ip,
      userAgent: request.get('user-agent') ?? '',
    })

    response.status(201).json({
      item: {
        id: record.id,
        nickname: record.nickname,
        body: record.body,
        createdAt: record.createdAt,
        isOwner: record.isOwner === true,
        parentId: record.parentId ?? null,
        likes: 0,
        liked: false,
      },
    })
  }),
)

export default router
