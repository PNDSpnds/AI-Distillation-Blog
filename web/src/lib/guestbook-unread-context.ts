import { createContext, useContext } from 'react'

/**
 * 后台留言未读状态。
 *
 * 未读只跟"人 + 时间点"有关，所以状态放在后台外壳里，页面打开留言板时
 * 调用 refresh 让角标立刻归零，而不是等下一轮轮询。
 */
export interface GuestbookUnreadValue {
  count: number
  refresh: () => void
}

export const GuestbookUnreadContext = createContext<GuestbookUnreadValue>({
  count: 0,
  refresh: () => {},
})

export function useGuestbookUnread() {
  return useContext(GuestbookUnreadContext)
}
