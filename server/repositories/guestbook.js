import { createId } from '../lib/ids.js'
import { getDb, mutateDb } from './db.js'

/**
 * 留言板仓储层。
 *
 * 为什么不把回复塞进留言对象里：回复要能被单独删除、单独限流、单独点赞，
 * 数据结构上跟留言是同级的两种记录；嵌套关系只在读取时按 parentId 拼，
 * db.json 里不会出现"删一条留言要同时改另一个数组"的隐式耦合。
 *
 * 楼层只有两层（主楼 + 楼中楼）：parentId 指向另一条回复时，它仍然渲染在同一层，
 * 只是前面多一句「回复 @某人」。三层的缩进在手机上会被挤成一条竖线，
 * B 站与抖音的评论区最后也都收在两个视觉层里。
 */

const timeOf = (record) => Date.parse(record?.createdAt ?? '') || 0

/** 置顶的排前面（新置顶的更靠前），其余按发布时间倒序 */
function compareMessages(left, right) {
  const leftPinned = left.pinnedAt ? timeOf({ createdAt: left.pinnedAt }) : 0
  const rightPinned = right.pinnedAt ? timeOf({ createdAt: right.pinnedAt }) : 0
  if (leftPinned && rightPinned) return rightPinned - leftPinned
  if (leftPinned) return -1
  if (rightPinned) return 1
  return timeOf(right) - timeOf(left)
}

function groupReplies(replies) {
  const map = new Map()
  for (const reply of replies) {
    if (!map.has(reply.messageId)) map.set(reply.messageId, [])
    map.get(reply.messageId).push(reply)
  }
  // 一楼在上：回复内部按时间正序，读起来像一段对话
  for (const list of map.values()) list.sort((left, right) => timeOf(left) - timeOf(right))
  return map
}

/** 旧数据没有这些字段：读的时候补齐，写的时候才持久化 */
function withCounters(record) {
  const viewedBy = Array.isArray(record.viewedBy) ? record.viewedBy : []
  const likers = Array.isArray(record.likers) ? record.likers : []
  return { ...record, viewedBy, likers, views: viewedBy.length, likes: likers.length }
}

/** 公开列表：默认不含被隐藏的留言 */
export function listMessages({ includeHidden = false } = {}) {
  const { guestbookMessages, guestbookReplies } = getDb()
  const replies = groupReplies(guestbookReplies.map(withCounters))

  return guestbookMessages
    .filter((message) => includeHidden || message.hidden !== true)
    .slice()
    .sort(compareMessages)
    .map((message) => ({ ...withCounters(message), replies: replies.get(message.id) ?? [] }))
}

export function findMessage(id) {
  const { guestbookMessages, guestbookReplies } = getDb()
  const message = guestbookMessages.find((item) => item.id === id)
  if (!message) return null
  const replies = guestbookReplies
    .filter((reply) => reply.messageId === id)
    .map(withCounters)
    .sort((left, right) => timeOf(left) - timeOf(right))
  return { ...withCounters(message), replies }
}

export function countMessages({ includeHidden = false } = {}) {
  const { guestbookMessages } = getDb()
  return guestbookMessages.filter((message) => includeHidden || message.hidden !== true).length
}

export async function createMessage({
  nickname,
  contact,
  topic,
  body,
  ip,
  userAgent,
  status = 'visible',
  isOwner = false,
}) {
  const now = new Date().toISOString()
  const record = {
    id: createId('gb'),
    nickname,
    contact,
    topic,
    body,
    /** 博主自己发的主楼：前台显示「博主」而不是昵称 */
    isOwner,
    createdAt: now,
    /** 置顶时间：有值即置顶；取消置顶置回 null，排序只看它 */
    pinnedAt: null,
    /** hidden 是"下架"，不是删除——留言还在，只是前台不显示 */
    hidden: false,
    status,
    ip: ip ?? '',
    userAgent: userAgent ?? '',
    /** 浏览与点赞都按"人"去重：存哈希，不存 IP */
    viewedBy: [],
    likers: [],
  }

  return mutateDb((db) => {
    db.guestbookMessages.push(record)
    return { ...record, views: 0, likes: 0 }
  })
}

export async function setPinned(id, pinned) {
  return mutateDb((db) => {
    const record = db.guestbookMessages.find((message) => message.id === id)
    if (!record) return null
    record.pinnedAt = pinned ? new Date().toISOString() : null
    return record
  })
}

export async function setHidden(id, hidden) {
  return mutateDb((db) => {
    const record = db.guestbookMessages.find((message) => message.id === id)
    if (!record) return null
    record.hidden = hidden === true
    return record
  })
}

/** 删除留言时连回复一起删：留着孤儿回复只会让"总数"和列表对不上 */
export async function deleteMessage(id) {
  return mutateDb((db) => {
    const index = db.guestbookMessages.findIndex((message) => message.id === id)
    if (index === -1) return null
    const [removed] = db.guestbookMessages.splice(index, 1)
    db.guestbookReplies = db.guestbookReplies.filter((reply) => reply.messageId !== id)
    return removed
  })
}

export async function createReply({
  messageId,
  parentId = null,
  nickname,
  body,
  isOwner = false,
  ip,
  userAgent,
}) {
  const record = {
    id: createId('gr'),
    messageId,
    parentId,
    nickname,
    body,
    isOwner,
    createdAt: new Date().toISOString(),
    ip: ip ?? '',
    userAgent: userAgent ?? '',
    likers: [],
  }

  return mutateDb((db) => {
    db.guestbookReplies.push(record)
    return { ...record, likes: 0 }
  })
}

export function findReply(messageId, replyId) {
  const { guestbookReplies } = getDb()
  return (
    guestbookReplies.find((reply) => reply.id === replyId && reply.messageId === messageId) ?? null
  )
}

/** 删除一条回复时连带删掉它的楼中楼，否则子回复会挂在空气上 */
export async function deleteReply(id) {
  return mutateDb((db) => {
    const index = db.guestbookReplies.findIndex((reply) => reply.id === id)
    if (index === -1) return null
    const removed = db.guestbookReplies[index]
    const doomed = new Set([id])
    for (const reply of db.guestbookReplies) {
      if (reply.parentId && doomed.has(reply.parentId)) doomed.add(reply.id)
    }
    db.guestbookReplies = db.guestbookReplies.filter((reply) => !doomed.has(reply.id))
    return removed
  })
}

/** 记一次浏览：同一个人只算一次，返回最新记录 */
export async function addViewer(id, viewer) {
  return mutateDb((db) => {
    const record = db.guestbookMessages.find((message) => message.id === id)
    if (!record) return null
    if (!Array.isArray(record.viewedBy)) record.viewedBy = []
    if (!record.viewedBy.includes(viewer)) record.viewedBy.push(viewer)
    return { ...record, views: record.viewedBy.length }
  })
}

/** 点赞开关：同一个哈希第二次点就是取消 */
function toggleIn(list, viewer) {
  const index = list.indexOf(viewer)
  if (index === -1) {
    list.push(viewer)
    return true
  }
  list.splice(index, 1)
  return false
}

export async function toggleMessageLike(id, viewer) {
  return mutateDb((db) => {
    const record = db.guestbookMessages.find((message) => message.id === id)
    if (!record) return null
    if (!Array.isArray(record.likers)) record.likers = []
    const liked = toggleIn(record.likers, viewer)
    return { ...record, likes: record.likers.length, liked }
  })
}

export async function toggleReplyLike(messageId, replyId, viewer) {
  return mutateDb((db) => {
    const record = db.guestbookReplies.find(
      (reply) => reply.id === replyId && reply.messageId === messageId,
    )
    if (!record) return null
    if (!Array.isArray(record.likers)) record.likers = []
    const liked = toggleIn(record.likers, viewer)
    return { ...record, likes: record.likers.length, liked }
  })
}

/** 未读 = 后台最后一次阅读之后新到的、且不是博主自己发的内容 */
export function countUnread() {
  const { guestbookMessages, guestbookReplies, guestbookState } = getDb()
  const since = timeOf({ createdAt: guestbookState?.readAt ?? '' })
  const isNew = (record) => timeOf(record) > since && !record.isOwner
  return guestbookMessages.filter(isNew).length + guestbookReplies.filter(isNew).length
}

export function getGuestbookReadAt() {
  return getDb().guestbookState?.readAt ?? ''
}

export async function setGuestbookReadAt(iso) {
  return mutateDb((db) => {
    db.guestbookState = { ...(db.guestbookState ?? {}), readAt: iso }
    return db.guestbookState.readAt
  })
}
