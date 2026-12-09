import { createHash } from 'node:crypto'
import { badRequest, notFound } from '../lib/http-error.js'
import {
  addViewer,
  countUnread,
  createMessage,
  createReply,
  deleteMessage,
  findMessage,
  findReply,
  getGuestbookReadAt,
  listMessages,
  setGuestbookReadAt,
  setHidden,
  setPinned,
  toggleMessageLike,
  toggleReplyLike,
} from '../repositories/guestbook.js'

/** 字段上限：都要同时写进前端提示，改这里就别忘那边 */
export const LIMITS = {
  nickname: 20,
  contact: 120,
  topic: 80,
  body: 2000,
  replyNickname: 20,
  replyBody: 1000,
}

const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g

/** 去掉控制字符、首尾空白，内部连续空格压成一个（换行保留给正文） */
function cleanText(value, { keepLines = false } = {}) {
  const text = String(value ?? '').replace(CONTROL_CHARS, '')
  if (!keepLines) return text.replace(/\s+/g, ' ').trim()
  return text.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

function requireLength(value, { field, max, min = 1 }) {
  if (value.length < min) throw badRequest(`${field}太短了，至少 ${min} 个字`)
  if (value.length > max) throw badRequest(`${field}最多 ${max} 个字`)
  return value
}

/**
 * 访客标识：用 IP 的哈希，不存 IP 本身。
 * 只用它做两件事——同一个人只算一次浏览、点赞可以取消。
 */
export function viewerKey(ip) {
  const text = String(ip ?? 'unknown')
  return createHash('sha256').update(`guestbook:${text}`).digest('hex').slice(0, 16)
}

/** 公开留言：联系方式永远不出现在这里，这是它「只有博主可见」的唯一实现点 */
export function toPublicMessage(record, { viewer = '' } = {}) {
  const likers = Array.isArray(record.likers) ? record.likers : []
  const viewedBy = Array.isArray(record.viewedBy) ? record.viewedBy : []
  const byId = new Map((record.replies ?? []).map((reply) => [reply.id, reply]))

  const replies = (record.replies ?? []).map((reply) => {
    const parent = reply.parentId ? byId.get(reply.parentId) : null
    const replyLikers = Array.isArray(reply.likers) ? reply.likers : []
    return {
      id: reply.id,
      nickname: reply.nickname,
      body: reply.body,
      createdAt: reply.createdAt,
      isOwner: reply.isOwner === true,
      parentId: reply.parentId ?? null,
      replyTo: parent ? parent.nickname : null,
      likes: replyLikers.length,
      liked: viewer ? replyLikers.includes(viewer) : false,
    }
  })

  return {
    id: record.id,
    nickname: record.nickname,
    topic: record.topic,
    body: record.body,
    createdAt: record.createdAt,
    isOwner: record.isOwner === true,
    pinnedAt: record.pinnedAt ?? null,
    views: viewedBy.length,
    likes: likers.length,
    liked: viewer ? likers.includes(viewer) : false,
    replyCount: replies.length,
    replies,
  }
}

/** 后台留言：多一个联系方式与下架状态 */
export function toAdminMessage(record) {
  return {
    ...toPublicMessage(record),
    contact: record.contact ?? '',
    hidden: record.hidden === true,
    ip: record.ip ?? '',
  }
}

export function listPublicMessages(viewer = '') {
  return listMessages().map((record) => toPublicMessage(record, { viewer }))
}

export function listAdminMessages() {
  return listMessages({ includeHidden: true }).map(toAdminMessage)
}

/** 单条留言（详情页）：被隐藏的当作不存在，避免"知道链接就能看" */
export function findPublicMessage(id, viewer = '') {
  const record = findMessage(id)
  if (!record || record.hidden === true) return null
  return toPublicMessage(record, { viewer })
}

export async function recordView(id, viewer) {
  const record = await addViewer(id, viewer)
  if (!record) throw notFound('留言不存在')
  return findPublicMessage(id, viewer)
}

export async function likeMessage(id, viewer) {
  const record = await toggleMessageLike(id, viewer)
  if (!record) throw notFound('留言不存在')
  return { likes: record.likes, liked: record.liked }
}

export async function likeReply(id, replyId, viewer) {
  const record = await toggleReplyLike(id, replyId, viewer)
  if (!record) throw notFound('回复不存在')
  return { likes: record.likes, liked: record.liked }
}

/**
 * 发布留言。
 * 三条防刷规则都在这里，路由层只管限流：
 * 1. 蜜罐字段（正常用户看不见的输入框）必须为空；
 * 2. 从打开表单到提交不能短于 2.5 秒——机器人是瞬间提交的；
 * 3. 昵称里不许出现 URL（最常见的垃圾留言形态）。
 */
export async function publishMessage({ payload, ip, userAgent }) {
  if (payload?.website) throw badRequest('留言没发出去，请刷新页面重试')

  const elapsed = Number(payload?.elapsedMs)
  if (Number.isFinite(elapsed) && elapsed >= 0 && elapsed < 2500) {
    throw badRequest('这也太快了，先把话写完再发吧')
  }

  const nickname = requireLength(cleanText(payload?.nickname), {
    field: '昵称',
    max: LIMITS.nickname,
  })
  if (/https?:\/\//i.test(nickname)) throw badRequest('昵称里不要放链接')

  const topic = requireLength(cleanText(payload?.topic), {
    field: '主题',
    min: 2,
    max: LIMITS.topic,
  })

  const body = requireLength(cleanText(payload?.body, { keepLines: true }), {
    field: '正文',
    min: 5,
    max: LIMITS.body,
  })

  // 联系方式选填：留空就是没留，不做任何"必填引导"
  const contact = cleanText(payload?.contact).slice(0, LIMITS.contact)

  return createMessage({ nickname, contact, topic, body, ip, userAgent })
}

/** 博主自己发一条主楼：跳过蜜罐与"填得太快"这两道访客门槛，其余校验一致 */
export async function publishOwnerMessage({ payload }) {
  const topic = requireLength(cleanText(payload?.topic), {
    field: '主题',
    min: 2,
    max: LIMITS.topic,
  })

  const body = requireLength(cleanText(payload?.body, { keepLines: true }), {
    field: '正文',
    min: 5,
    max: LIMITS.body,
  })

  return createMessage({
    nickname: '博主',
    contact: '',
    topic,
    body,
    isOwner: true,
    ip: '',
    userAgent: 'admin',
  })
}

/** 未读数：给后台导航的角标用 */
export function getUnreadState() {
  return { count: countUnread(), readAt: getGuestbookReadAt() }
}

/** 打开后台留言页时调用：把"读到哪儿"推到现在 */
export async function markGuestbookRead() {
  const readAt = new Date().toISOString()
  await setGuestbookReadAt(readAt)
  return { count: 0, readAt }
}

/** 博主回复：昵称固定，正文上限比访客宽一些 */
export async function publishOwnerReply({ messageId, payload, ip, userAgent }) {
  const record = findMessage(messageId)
  if (!record) throw notFound('留言不存在')

  const body = requireLength(cleanText(payload?.body, { keepLines: true }), {
    field: '回复',
    min: 1,
    max: LIMITS.replyBody,
  })

  // 博主也能回复某一条回复：和访客用同一套校验，避免"后台能拼出不存在的楼中楼"
  const parentId = payload?.parentId ? String(payload.parentId) : null
  if (parentId && !findReply(messageId, parentId)) {
    throw badRequest('要回复的那一条已经不在了')
  }

  return createReply({ messageId, parentId, body, nickname: '博主', isOwner: true, ip, userAgent })
}

/** 访客回复：可以回主楼，也可以回某一条回复（parentId） */
export async function publishReply({ messageId, payload, ip, userAgent }) {
  const record = findMessage(messageId)
  if (!record) throw notFound('留言不存在')

  const nickname = cleanText(payload?.nickname).slice(0, LIMITS.replyNickname) || '匿名访客'
  const body = requireLength(cleanText(payload?.body, { keepLines: true }), {
    field: '回复',
    min: 1,
    max: LIMITS.replyBody,
  })

  const parentId = payload?.parentId ? String(payload.parentId) : null
  if (parentId && !findReply(messageId, parentId)) {
    throw badRequest('要回复的那一条已经不在了')
  }

  return createReply({ messageId, parentId, nickname, body, ip, userAgent })
}

export async function pinMessage(id, pinned) {
  const record = await setPinned(id, pinned)
  if (!record) throw notFound('留言不存在')
  return record
}

export async function hideMessage(id, hidden) {
  const record = await setHidden(id, hidden)
  if (!record) throw notFound('留言不存在')
  return record
}

export async function removeMessage(id) {
  const record = await deleteMessage(id)
  if (!record) throw notFound('留言不存在')
  return record
}

export function findMessageRecord(id) {
  const message = findMessage(id)
  if (!message) throw notFound('留言不存在')
  return message
}
