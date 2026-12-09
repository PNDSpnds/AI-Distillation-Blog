/** 留言板的数据形状：公开接口与后台接口的差别只在 contact / hidden / ip */

export interface GuestbookReply {
  id: string
  nickname: string
  body: string
  createdAt: string
  /** 博主回复：前台据此显示「博主」而不是昵称 */
  isOwner: boolean
  /** 楼中楼：指向被回复的那条，顶层回复为 null */
  parentId: string | null
  /** 服务端反查出来的被回复者昵称，前端不必自己再拼一次 */
  replyTo: string | null
  likes: number
  liked: boolean
}

/**
 * 公开留言。
 * 注意这里没有 contact——联系方式只进后台，类型层面就把这条路堵死，
 * 免得以后有人在公开页里顺手多渲染一个字段。
 */
export interface GuestbookMessage {
  id: string
  nickname: string
  topic: string
  body: string
  createdAt: string
  /** 博主自己发的主楼：前台显示「博主」而不是昵称 */
  isOwner: boolean
  pinnedAt: string | null
  views: number
  likes: number
  liked: boolean
  replyCount: number
  replies: GuestbookReply[]
}

export interface GuestbookListResponse {
  items: GuestbookMessage[]
  total: number
}

export interface GuestbookMessageResponse {
  item: GuestbookMessage
}

/** 后台看到的留言：多联系方式、下架状态 */
export interface AdminGuestbookMessage extends GuestbookMessage {
  contact: string
  hidden: boolean
  ip: string
}

export interface AdminGuestbookListResponse {
  items: AdminGuestbookMessage[]
  total: number
}
