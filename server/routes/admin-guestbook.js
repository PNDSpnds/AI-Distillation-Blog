import express from 'express'
import { badRequest } from '../lib/http-error.js'
import { asyncHandler } from '../middleware/errors.js'
import {
  getUnreadState,
  hideMessage,
  listAdminMessages,
  markGuestbookRead,
  pinMessage,
  publishOwnerMessage,
  publishOwnerReply,
  removeMessage,
} from '../services/guestbook-service.js'

const router = express.Router()

/** 后台列表：含被隐藏的、带联系方式，按置顶与时间排 */
router.get('/', (request, response) => {
  const items = listAdminMessages()
  response.json({ items, total: items.length })
})

/**
 * 未读数：给导航上的角标用。
 * 只返回一个数字，轮询成本可以忽略；"读到哪儿"存在库里，刷新页面不会清零。
 */
router.get('/unread', (request, response) => {
  response.json(getUnreadState())
})

/** 打开留言页时调用：把"读到哪儿"推到现在，角标随之归零 */
router.post(
  '/read',
  asyncHandler(async (request, response) => {
    response.json(await markGuestbookRead())
  }),
)

/** 博主自己发一条主楼：入口在后台列表顶部 */
router.post(
  '/',
  asyncHandler(async (request, response) => {
    const item = await publishOwnerMessage({ payload: request.body })
    const created = listAdminMessages().find((message) => message.id === item.id)
    response.status(201).json({ item: created ?? null })
  }),
)

/**
 * 置顶 / 取消置顶。
 * 用 POST + 布尔值而不是两个接口：一个状态两个方向，路由不该翻倍。
 */
router.post(
  '/:id/pin',
  asyncHandler(async (request, response) => {
    const pinned = request.body?.pinned === true
    await pinMessage(request.params.id, pinned)
    response.json({ ok: true, pinned })
  }),
)

/** 隐藏 / 恢复：下架留言但不删数据，误操作还能救回来 */
router.post(
  '/:id/hidden',
  asyncHandler(async (request, response) => {
    const hidden = request.body?.hidden === true
    await hideMessage(request.params.id, hidden)
    response.json({ ok: true, hidden })
  }),
)

/** 删除是物理删除，连同这条留言下的回复 */
router.delete(
  '/:id',
  asyncHandler(async (request, response) => {
    await removeMessage(request.params.id)
    response.json({ ok: true })
  }),
)

/** 博主回复：昵称不填，前端固定显示"博主" */
router.post(
  '/:id/replies',
  asyncHandler(async (request, response) => {
    if (!String(request.body?.body ?? '').trim()) throw badRequest('回复不能为空')

    // publishOwnerReply 会校验留言是否存在、正文长度，昵称固定由服务端决定
    await publishOwnerReply({
      messageId: request.params.id,
      payload: request.body,
      ip: request.ip,
      userAgent: request.get('user-agent') ?? '',
    })

    // 回传整条留言，后台可以直接用它替换本地状态（回复数、回复列表都变了）
    const updated = listAdminMessages().find((item) => item.id === request.params.id)
    response.status(201).json({ item: updated ?? null })
  }),
)

export default router
