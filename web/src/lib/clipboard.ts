/**
 * 复制到剪贴板。
 *
 * 为什么要有兜底：站点可能通过 http 访问（内网/隧道），此时 navigator.clipboard 整个不存在，
 * 直接用会一路抛错、按钮看起来"点了没反应"。这里退回 textarea + execCommand。
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const area = document.createElement('textarea')
      area.value = text
      area.style.position = 'fixed'
      area.style.opacity = '0'
      document.body.appendChild(area)
      area.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(area)
      return ok
    } catch {
      return false
    }
  }
}
