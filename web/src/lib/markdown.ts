import type { ContentCardData } from '@/types/chat'

/**
 * 极简 Markdown 渲染器。
 *
 * 为什么自己写：项目刻意不引第三方运行时依赖（见 HANDOFF「不引 UI 框架」的口径），
 * 而正文只需要标题/列表/引用/代码/链接这几种，几十行就够，比引 marked + sanitizer 更可控。
 *
 * 安全模型：**先整段转义，再解析**。所有用户文本在进入正则之前 `<` `>` `&` `"` `'` 已经变成实体，
 * 因此后续的标签替换只可能由本文件的代码产生，正文里的 `<script>` 永远是字面量。
 * 链接再单独过一遍协议白名单，`javascript:` 之类直接退化成纯文本。
 */

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

export function escapeHtml(value: string): string {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ESCAPES[char] ?? char)
}

/** 只放行站内路径、锚点、http(s) 与 mailto/tel；其余协议一律不当链接 */
function safeHref(raw: string): string | null {
  const href = raw.trim()
  if (!href) return null
  if (/^(https?:)?\/\//i.test(href)) return href
  if (/^(mailto:|tel:)/i.test(href)) return href
  if (/^[/#]/.test(href)) return href
  return null
}

/** 卡片引用渲染成什么样，由调用方决定；返回 null 表示删掉这个标记 */
export interface MarkdownOptions {
  cite?: (code: string) => string | null
}

const HEADING = /^(#{1,4})\s+(.*)$/
const UNORDERED = /^\s*[-*+]\s+(.*)$/
const ORDERED = /^\s*(\d+)[.)]\s+(.*)$/
const QUOTE = /^\s*>\s?(.*)$/
const RULE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/
const FENCE = /^\s*```[a-zA-Z0-9+-]*\s*$/

function isBlockStart(line: string): boolean {
  return (
    HEADING.test(line) ||
    UNORDERED.test(line) ||
    ORDERED.test(line) ||
    QUOTE.test(line) ||
    RULE.test(line) ||
    FENCE.test(line)
  )
}

/**
 * 行内语法：代码段单独切出来，其余部分按 链接 → 引用 → 粗体 → 斜体 的顺序处理。
 * 先切代码再解析，行内代码里就不会被当成链接或强调——不需要占位符，也就不需要控制字符。
 */
function renderEmphasis(raw: string, options: MarkdownOptions): string {
  let text = escapeHtml(raw)

  if (options.cite) {
    const cite = options.cite
    // [[c1]] 不是合法 Markdown，但它长得像链接，必须抢在链接解析之前替换掉
    text = text.replace(/\[\[(c\d+)\]\]/g, (whole: string, code: string) => cite(code) ?? whole)
  }

  text = text.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (_, label: string, href: string) => {
    const safe = safeHref(href)
    if (!safe) return label
    const external = /^(https?:)?\/\//i.test(safe)
    const attrs = external ? ' target="_blank" rel="noreferrer noopener"' : ''
    return `<a href="${safe}"${attrs}>${label}</a>`
  })

  text = text.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')

  // 裸链接：作者直接贴一串 URL（关于页里很常见）也该能点。
  // 放在显式链接之后，并用后行断言避开 <a href="..."> 里已经处理过的那一份。
  text = text.replace(/(?<!["'=>])(https?:\/\/[^\s<>"']+)/g, (whole: string) => {
    const trimmed = whole.replace(/[.,;:!?，。；：、）)]+$/, '')
    const tail = whole.slice(trimmed.length)
    const safe = safeHref(trimmed)
    if (!safe) return whole
    return `<a href="${safe}" target="_blank" rel="noreferrer noopener">${trimmed}</a>${tail}`
  })

  return text.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
}

function renderInline(raw: string, options: MarkdownOptions): string {
  // 奇数位是代码段；偶数位是普通文本
  return String(raw)
    .split(/`([^`\n]+)`/g)
    .map((part, index) => (index % 2 === 1 ? `<code>${escapeHtml(part)}</code>` : renderEmphasis(part, options)))
    .join('')
}

/** 段落内部的换行保留下来：作者按了回车，读的人就该看到换行 */
function renderParagraph(lines: string[], options: MarkdownOptions): string {
  return `<p>${renderInline(lines.join('\n'), options).replace(/\n/g, '<br />')}</p>`
}

/**
 * 把 Markdown 转成 HTML 字符串。
 * 不支持的语法（表格、嵌套列表、HTML 块）会原样变成文字，不猜、不误伤。
 */
export function renderMarkdown(source: string, options: MarkdownOptions = {}): string {
  const normalized = String(source ?? '').replace(/\r\n?/g, '\n').trim()
  if (!normalized) return ''

  const lines = normalized.split('\n')
  const out: string[] = []
  let index = 0

  while (index < lines.length) {
    const line = lines[index]

    if (!line.trim()) {
      index += 1
      continue
    }

    // 围栏代码块：内部不再解析任何语法
    if (FENCE.test(line)) {
      const code: string[] = []
      index += 1
      while (index < lines.length && !FENCE.test(lines[index])) {
        code.push(lines[index])
        index += 1
      }
      index += 1 // 跳过结束围栏；没写结束围栏时也自然结束
      out.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`)
      continue
    }

    if (RULE.test(line)) {
      out.push('<hr />')
      index += 1
      continue
    }

    const heading = line.match(HEADING)
    if (heading) {
      // 正文里的 # 从 h2 起算：页面本身已经有一个 h1（标题），层级不该倒挂
      const level = Math.min(heading[1].length + 1, 5)
      out.push(`<h${level}>${renderInline(heading[2], options)}</h${level}>`)
      index += 1
      continue
    }

    if (QUOTE.test(line)) {
      const quote: string[] = []
      while (index < lines.length && QUOTE.test(lines[index])) {
        quote.push(lines[index].replace(QUOTE, '$1'))
        index += 1
      }
      out.push(`<blockquote>${renderInline(quote.join('\n'), options).replace(/\n/g, '<br />')}</blockquote>`)
      continue
    }

    if (UNORDERED.test(line)) {
      const items: string[] = []
      while (index < lines.length) {
        const match = lines[index].match(UNORDERED)
        if (!match) break
        items.push(`<li>${renderInline(match[1], options)}</li>`)
        index += 1
      }
      out.push(`<ul>${items.join('')}</ul>`)
      continue
    }

    const ordered = line.match(ORDERED)
    if (ordered) {
      const start = Number(ordered[1])
      const items: string[] = []
      while (index < lines.length) {
        const match = lines[index].match(ORDERED)
        if (!match) break
        items.push(`<li>${renderInline(match[2], options)}</li>`)
        index += 1
      }
      out.push(`<ol${start > 1 ? ` start="${start}"` : ''}>${items.join('')}</ol>`)
      continue
    }

    // 普通段落：吃到空行或下一个块级语法为止
    const paragraph: string[] = []
    while (index < lines.length && lines[index].trim() && !isBlockStart(lines[index])) {
      paragraph.push(lines[index])
      index += 1
    }

    if (paragraph.length === 0) {
      // 兜底：理论上到不了这里，保证死循环不会发生
      paragraph.push(lines[index])
      index += 1
    }

    out.push(renderParagraph(paragraph, options))
  }

  return out.join('\n')
}

/**
 * AI 回答专用：正文 + 卡片引用。
 * 模型输出里的 `[[c1]]` 会变成一条带卡片标题的小注释，读者知道这句话出自哪条内容。
 */
export function renderAssistantContent(content: string, cards: ContentCardData[]): string {
  const byCode = new Map(cards.map((card, position) => [`c${position + 1}`, card]))

  return renderMarkdown(content, {
    cite: (code) => {
      const card = byCode.get(code)
      if (!card) return null
      const title = escapeHtml(card.title)
      return `<sup class="md-cite" title="${title}">${title}</sup>`
    },
  })
}

/** 取正文纯文本，用于估算阅读时长与生成摘要 */
export function toPlainText(source: string): string {
  return String(source ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*_`[\]()!-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
