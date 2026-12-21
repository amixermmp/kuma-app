// ── ช่วงเทศกาล "ปิดโปร" รายสาขา — เก็บใน branch_settings.festival_periods (jsonb) ──
// กฎ (เจ้าของเลือกข้อ 1): วันเช่าวันไหนก็ตามคาบเกี่ยวช่วงเทศกาล = บล็อกโปรทั้งสัญญา
//   - โปร 7 วันจ่าย 5 (5 แถม 2 / 6 แถม 1) → บังคับ payDays = 7 (จ่ายเต็ม ไม่ฟรีวัน)
//   - ราคานักศึกษา → ใช้ไม่ได้
// ช่วงเทศกาลเก็บเป็นวันปฏิทิน (YYYY-MM-DD) ปลายช่วง "รวม" วันนั้นด้วย (inclusive)

export const FESTIVAL_PAY_DAYS = 7 // จ่ายเต็มทุกวัน ไม่มีวันฟรี

export type FestivalPeriod = { label: string; start: string; end: string }

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const DAY_MS = 86_400_000

// เลขลำดับวัน (นับจาก epoch) ตามวันปฏิทินเวลาไทย — กันเซิร์ฟเวอร์ UTC เพี้ยน 7 ชม.
function bkkDayNum(d: Date): number {
  const b = new Date(d.getTime() + 7 * 3_600_000)
  return Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate()) / DAY_MS
}
function dayNumFromStr(s: string): number | null {
  if (!DATE_RE.test(s)) return null
  const [y, m, d] = s.split('-').map(Number)
  const t = Date.UTC(y, m - 1, d)
  return Number.isNaN(t) ? null : t / DAY_MS
}

// อ่านค่าจาก DB (jsonb) ให้ปลอดภัย — ทิ้งรายการที่รูปแบบไม่ถูก/วันกลับหัว
export function parseFestivalPeriods(raw: unknown): FestivalPeriod[] {
  if (!Array.isArray(raw)) return []
  const out: FestivalPeriod[] = []
  for (const p of raw) {
    if (!p || typeof p !== 'object') continue
    const { label, start, end } = p as Record<string, unknown>
    if (typeof start !== 'string' || typeof end !== 'string') continue
    if (!DATE_RE.test(start) || !DATE_RE.test(end) || end < start) continue
    out.push({ label: typeof label === 'string' ? label : 'เทศกาล', start, end })
  }
  return out
}

// โหลดช่วงเทศกาลของสาขา
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function getBranchFestivalPeriods(admin: any, branchId: string): Promise<FestivalPeriod[]> {
  if (!branchId) return []
  const { data } = await admin
    .from('branch_settings')
    .select('festival_periods')
    .eq('branch_id', branchId)
    .maybeSingle()
  return parseFestivalPeriods(data?.festival_periods)
}

// คืนช่วงเทศกาลแรกที่การเช่าคาบเกี่ยว — null ถ้าไม่ชน
// start = วันเวลารับรถ, totalDays = จำนวนวันเช่า (วันปฏิทิน) → วันเช่าที่ถูกยึดรถ = [startDay, startDay + totalDays - 1]
export function rentalFestivalHit(periods: FestivalPeriod[], start: Date, totalDays: number): FestivalPeriod | null {
  if (!periods.length || totalDays <= 0) return null
  const rs = bkkDayNum(start)
  const re = rs + totalDays - 1
  for (const p of periods) {
    const fs = dayNumFromStr(p.start)
    const fe = dayNumFromStr(p.end)
    if (fs == null || fe == null) continue
    if (rs <= fe && fs <= re) return p // ช่วงเช่า [rs, re] ซ้อนทับ [fs, fe]
  }
  return null
}
