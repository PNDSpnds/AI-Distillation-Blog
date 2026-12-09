import type { ReactNode } from 'react'

interface PageHeaderProps {
  /** 小引题，例如「内容库」「关于」 */
  eyebrow: string
  title: string
  description?: ReactNode
  /** 右侧操作区，例如「订阅 RSS」 */
  actions?: ReactNode
}

/**
 * 三个栏目共用的页头。
 *
 * 以前每页自己写一个 sticky 顶栏，里面放「← 回到对话」——因为那时候侧栏跟着页面一起消失了。
 * 侧栏常驻之后，这个返回按钮就没有存在必要了：页头只负责说明"这是哪、这里有什么"。
 */
export function PageHeader({ eyebrow, title, description, actions }: PageHeaderProps) {
  return (
    <header className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-[11px] uppercase tracking-[0.22em] text-dim">
          <span className="h-1.5 w-1.5 rounded-full bg-accent" />
          {eyebrow}
        </p>
        <h1 className="mt-3 font-serif text-[26px] font-medium leading-[1.3] tracking-[-0.01em] text-ink md:text-[32px]">
          {title}
        </h1>
        {description && (
          <p className="mt-2.5 max-w-[560px] text-[13px] leading-[1.85] text-dim">{description}</p>
        )}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  )
}
