import { ChevronRight } from 'lucide-react'
import { CONTENT_KIND_LABELS, type ContentCardData } from '@/types/chat'

interface ContentCardProps {
  card: ContentCardData
  onOpen: (card: ContentCardData) => void
  /** 列表里显示发布日期；对话里的卡片不传，因为那里更关心"这是什么" */
  date?: string
}

/**
 * 内容卡片：封面 + 类型 + 名称 + 简介 + 动作。
 *
 * 动作固定是「查看」：以前按有没有下载/外链显示「下载」「打开」，但整张卡点下去
 * 进的是站内详情页，"点了不下载"就成了视觉欺骗。现在卡片只负责"进去看"，
 * 真正的下载/外链按钮放在详情页和预览弹窗里，那里点下去就是它说的那件事。
 */
export function ContentCard({ card, onOpen, date }: ContentCardProps) {
  return (
    <button
      type="button"
      onClick={() => onOpen(card)}
      className="group flex w-full items-stretch gap-3 overflow-hidden rounded-xl border border-line bg-surface p-2.5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/35 hover:bg-surface-2"
    >
      <span
        className="relative flex h-[74px] w-[92px] shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface-2"
        style={card.coverUrl ? undefined : { background: card.coverTone }}
      >
        {card.coverUrl ? (
          <img
            src={card.coverUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
          />
        ) : (
          <span className="select-none font-serif text-[30px] text-white/80">
            {card.title.slice(0, 1)}
          </span>
        )}
      </span>

      <span className="flex min-w-0 flex-1 flex-col justify-between py-0.5">
        <span>
          <span className="flex items-center gap-1.5">
            <span className="text-[10px] uppercase tracking-[0.16em] text-accent">
              {CONTENT_KIND_LABELS[card.kind]}
            </span>
            {card.pinned && (
              <span className="rounded border border-accent/40 px-1 text-[9.5px] leading-[1.5] text-accent/90">
                置顶
              </span>
            )}
          </span>
          <span className="mt-0.5 block truncate text-[14px] font-medium text-ink">
            {card.title}
          </span>
          <span className="mt-1 line-clamp-2 block text-[12px] leading-[1.6] text-dim">
            {card.summary}
          </span>
        </span>

        <span className="mt-1.5 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 text-[11.5px] text-dim transition-colors group-hover:text-accent">
            <ChevronRight size={13} strokeWidth={1.8} />
            查看
          </span>
          {date && (
            <span className="text-[10.5px] tabular-nums text-dim/70">{date}</span>
          )}
        </span>
      </span>
    </button>
  )
}
