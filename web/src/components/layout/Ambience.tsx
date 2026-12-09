/**
 * 全站氛围层。
 *
 * 以前那团暖光是写在 EmptyState 里的：一开口说话，空状态淡出，背景就只剩一片纯色，
 * 三个页面看起来像三个不同的网站。现在它属于外壳，按栏目换位置和强度，
 * 页面切换时背景连着，只是光挪了个地方。
 */
export type AmbienceVariant = 'chat' | 'contents' | 'guestbook' | 'about' | 'article' | 'missing'

interface Glow {
  className: string
}

const GLOWS: Record<AmbienceVariant, Glow[]> = {
  // 对话：光在问候语后面，弱一点，别抢输入框
  chat: [
    { className: 'left-1/2 top-[14%] h-[420px] w-[760px] -translate-x-1/2 opacity-[0.55]' },
    { className: 'right-[-6%] bottom-[-18%] h-[360px] w-[420px] opacity-[0.22]' },
  ],
  // 内容库：光在右上，给卡片一个"进来过"的入口感
  contents: [
    { className: 'right-[-10%] top-[-16%] h-[460px] w-[640px] opacity-[0.5]' },
    { className: 'left-[-14%] bottom-[-24%] h-[420px] w-[520px] opacity-[0.26]' },
  ],
  // 留言：光偏左下，像一盏台灯照在"写字的地方"，跟内容库的右上入口感区分开
  guestbook: [
    { className: 'left-[-8%] top-[8%] h-[480px] w-[620px] opacity-[0.52]' },
    { className: 'right-[-12%] bottom-[-20%] h-[380px] w-[480px] opacity-[0.24]' },
  ],
  // 关于：一条横光带铺在标题区，长文字才不会浮在空处
  about: [
    { className: 'left-1/2 top-[-22%] h-[520px] w-[900px] -translate-x-1/2 opacity-[0.6]' },
    { className: 'left-[4%] bottom-[-30%] h-[420px] w-[560px] opacity-[0.22]' },
  ],
  // 文章：阅读区要安静，只留头顶一层很淡的暖色
  article: [
    { className: 'left-1/2 top-[-24%] h-[420px] w-[760px] -translate-x-1/2 opacity-[0.4]' },
  ],
  missing: [
    { className: 'left-1/2 top-[22%] h-[420px] w-[620px] -translate-x-1/2 opacity-[0.3]' },
  ],
}

export function Ambience({ variant }: { variant: AmbienceVariant }) {
  return (
    <div className="ambience" aria-hidden="true">
      {GLOWS[variant].map((glow, index) => (
        <div key={index} className={`ambience-glow ${glow.className}`} />
      ))}
    </div>
  )
}
