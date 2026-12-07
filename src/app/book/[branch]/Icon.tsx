import type { CSSProperties } from 'react'

// ── ชุดไอคอนเส้นบางโมเดิร์น (สไตล์ Lucide) — ใช้แทน emoji ทั้งเว็บ, สืบสีจาก currentColor ──
export const ICONS: Record<string, string> = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  bolt: '<path d="M13 2 4.5 13.5H11l-1 8.5L19.5 10.5H13z"/>',
  price: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>',
  shield: '<path d="M12 3 5 6v5c0 4.5 3 7.6 7 9 4-1.4 7-4.5 7-9V6z"/><path d="m9 12 2 2 4-4"/>',
  store: '<path d="M3 9 5 4h14l2 5"/><path d="M4 9v10a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9"/><path d="M3 9a2.2 2.2 0 0 0 4.3 0 2.2 2.2 0 0 0 4.4 0 2.2 2.2 0 0 0 4.3 0 2.2 2.2 0 0 0 4-.1"/><path d="M9 20v-5h6v5"/>',
  scooter: '<circle cx="5.5" cy="16.5" r="2.5"/><circle cx="18" cy="16.5" r="2.5"/><path d="M8 16.5h7"/><path d="M5.5 16.5 7.5 9H12l3 7.5"/><path d="M12 9h4V7h2"/>',
  pin: '<path d="M20 10c0 4.4-8 12-8 12s-8-7.6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  phone: '<path d="M16.5 21A13.5 13.5 0 0 1 3 7.5 2.5 2.5 0 0 1 5.5 5h2A1.5 1.5 0 0 1 9 6.3l.8 3a1.5 1.5 0 0 1-.4 1.5L8.2 11a11 11 0 0 0 4.8 4.8l1.2-1.2a1.5 1.5 0 0 1 1.5-.4l3 .8A1.5 1.5 0 0 1 19.7 16.5v2A2.5 2.5 0 0 1 16.5 21Z"/>',
  line: '<path d="M12 3.5C6.76 3.5 2.5 6.94 2.5 11.18c0 3.8 3.38 6.99 7.95 7.59.31.07.73.2.84.47.1.24.06.62.03.86l-.14.81c-.04.24-.19.94.83.51 1.02-.43 5.48-3.23 7.48-5.53 1.38-1.51 2.04-3.05 2.04-4.71 0-4.24-4.26-7.68-9.5-7.68Z"/>',
  id: '<rect x="2.5" y="5" width="19" height="14" rx="2"/><circle cx="8" cy="11" r="2"/><path d="M4.8 16c.4-1.4 1.6-2.1 3.2-2.1s2.8.7 3.2 2.1"/><path d="M14.5 10h4.5M14.5 13.5h4.5"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.3 2.3 4.7-4.7"/>',
  x: '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>',
  repeat: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
  clip: '<path d="M21 9.5 12.5 18a4.5 4.5 0 0 1-6.36-6.36l8.5-8.5a3 3 0 0 1 4.24 4.24l-8.49 8.49a1.5 1.5 0 0 1-2.12-2.12l7.78-7.78"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5h.01"/>',
  fuel: '<line x1="3" y1="22" x2="15" y2="22"/><line x1="4" y1="9" x2="14" y2="9"/><path d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18"/><path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0V9.8a2 2 0 0 0-.6-1.4L18 5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/>',
  chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
}

// ไอคอนอินไลน์กลางประโยค (ใช้ได้ทุก scope โดยไม่พึ่ง CSS ภายนอก)
export const INLINE_IC: CSSProperties = { verticalAlign: '-0.18em', marginRight: 5, flexShrink: 0 }

export function Icon({ name, size = 20, filled, className, style }: {
  name: keyof typeof ICONS | string; size?: number; filled?: boolean; className?: string; style?: CSSProperties
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"
      fill={filled ? 'currentColor' : 'none'} stroke={filled ? 'none' : 'currentColor'}
      strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"
      className={className} style={{ flexShrink: 0, ...style }}
      dangerouslySetInnerHTML={{ __html: ICONS[name] ?? '' }} />
  )
}
