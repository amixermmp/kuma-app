import type { SupabaseClient } from '@supabase/supabase-js'

export const BUFFER_MS = 3 * 3_600_000 // เว้น 3 ชม. ทั้งก่อนรับและหลังคืน

// สวิตช์รวม: กักรถ + หมดอายุ 10 นาที + นับถอยหลัง ระหว่างพนักงานทำสัญญา
// ปิดอยู่ (false): จองออนไลน์ยังไม่เปิดรับจองจริง การกักรถจึงไม่ได้กันอะไร มีแต่ทำให้พนักงานทำสัญญา
//   ไม่ทัน 10 นาทีแล้วงานค้างเด้งออก/รถหลุด → ปิดทุกสาขา (เซฟ/กู้งานค้างยังทำงานปกติทุกสาขา)
// เปิดคืนตอนออนไลน์เปิดรับจอง: ตั้งเป็น true → กลับมากักเฉพาะสาขาที่ web_booking_enabled=true
export const DRAFT_HOLD_ENABLED = false

/**
 * รถที่ "ไม่ว่าง" จากสัญญาเช่า (ตัวกลาง — ทุกจุดที่เช็ครถว่างต้องใช้ตัวนี้)
 *
 * กติกา:
 *  1. สัญญา active/extended = รถยังอยู่ข้างนอก (ยังไม่กดจบสัญญา)
 *  2. ถ้า "เกินกำหนดแล้วแต่ยังไม่คืน" → ไม่ว่างเสมอ ไม่ว่าค้นหาช่วงไหน
 *     (ห้ามให้จอง/ส่งรถทับ จนกว่าจะกดจบสัญญา — ลูกค้าอาจจ่ายช้า/ยังไม่คืน)
 *  3. ถ้ายังไม่เกินกำหนด → ไม่ว่างเฉพาะเมื่อช่วงเช่าทับหน้าต่างค้นหา (รวม buffer 3 ชม.)
 *  4. รายเดือน active = ไม่ว่างเสมอ
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function getBusyBikeIds(supabase: SupabaseClient<any, any, any>, windowStartIso: string, windowEndIso: string): Promise<Set<string>> {
  const bufferStart = new Date(new Date(windowStartIso).getTime() - BUFFER_MS).toISOString()
  const bufferEnd = new Date(new Date(windowEndIso).getTime() + BUFFER_MS).toISOString()
  const nowIso = new Date().toISOString()
  // งานค้างทำสัญญา (พนักงานกำลังเปิดฟอร์มทำสัญญาคันนี้ ยังไม่กดส่ง) ถือว่า "ไม่ว่าง" ด้วย — กักคิวไม่ให้
  // โผล่ว่างที่อื่น (ค้นหา/จ่ายงาน/เว็บ) กันจองแทรกคันที่กำลังทำ · เอาเฉพาะที่ยังไม่หมดอายุ (นิ่ง < 10 นาที)
  const DRAFT_TTL_MS = 10 * 60 * 1000
  const draftCutoff = new Date(Date.now() - DRAFT_TTL_MS).toISOString()

  const [{ data: rentals }, { data: monthlies }, { data: drafts }, { data: holds }, { data: holdBranches }] = await Promise.all([
    supabase.from('rentals')
      .select('bike_id, start_datetime, expected_end_datetime')
      .in('status', ['active', 'extended']),
    supabase.from('monthly_rentals')
      .select('bike_id')
      .eq('status', 'active'),
    supabase.from('contract_drafts')
      .select('bike_id, branch_id')
      .gt('last_active_at', draftCutoff),
    // ล็อกรถจองออนไลน์ (ลูกค้ากดยืนยันจอง รอจ่ายค่าจอง) — กักคิวเหมือนงานค้าง แต่ผูกช่วงเวลา
    supabase.from('booking_holds')
      .select('bike_id, start_datetime, end_datetime')
      .gt('expires_at', nowIso),
    // สาขาที่เปิดจองออนไลน์เท่านั้นที่ต้องกักรถระหว่างทำสัญญา (กันเว็บจองแทรก)
    // ปิดด้วยสวิตช์รวม DRAFT_HOLD_ENABLED ตอนนี้ → ไม่ดึง (holdBranchIds ว่าง = ไม่กักทุกสาขา)
    DRAFT_HOLD_ENABLED
      ? supabase.from('branch_settings').select('branch_id').eq('web_booking_enabled', true)
      : Promise.resolve({ data: [] as { branch_id: string }[] }),
  ])

  const holdBranchIds = new Set((holdBranches ?? []).map(b => b.branch_id))

  const busy = new Set<string>()
  for (const r of rentals ?? []) {
    const overdue = r.expected_end_datetime <= nowIso
    const overlaps = r.start_datetime < bufferEnd && r.expected_end_datetime > bufferStart
    if (overdue || overlaps) busy.add(r.bike_id)
  }
  for (const m of monthlies ?? []) busy.add(m.bike_id)
  for (const d of drafts ?? []) { if (holdBranchIds.has(d.branch_id)) busy.add(d.bike_id) }
  for (const h of holds ?? []) {
    if (h.start_datetime < bufferEnd && h.end_datetime > bufferStart) busy.add(h.bike_id)
  }
  return busy
}

// รถที่มีงานค้างทำสัญญาอยู่ตอนนี้ (นิ่ง < 10 นาที) — ใช้โชว์เหตุผล "กำลังทำสัญญาอยู่" แยกจากเช่า/จอง
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function getInProgressDraftBikeIds(supabase: SupabaseClient<any, any, any>): Promise<Set<string>> {
  if (!DRAFT_HOLD_ENABLED) return new Set<string>()  // ปิดกักรถทุกสาขา (ออนไลน์ยังไม่เปิดรับจอง)
  const draftCutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString()
  const [{ data }, { data: holdBranches }] = await Promise.all([
    supabase.from('contract_drafts').select('bike_id, branch_id').gt('last_active_at', draftCutoff),
    // เฉพาะสาขาที่เปิดจองออนไลน์เท่านั้นที่ถือว่า "กำลังทำสัญญา = กักรถ" (ให้ตรงกับ getBusyBikeIds)
    supabase.from('branch_settings').select('branch_id').eq('web_booking_enabled', true),
  ])
  const holdBranchIds = new Set((holdBranches ?? []).map(b => b.branch_id))
  return new Set((data ?? []).filter(d => holdBranchIds.has(d.branch_id)).map(d => d.bike_id))
}

// รถที่ถูกล็อกจากการจองออนไลน์ (hold ยังไม่หมดอายุ) ที่ช่วงเวลาทับ [from, to] — โชว์เหตุผล "กำลังจองออนไลน์"
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function getActiveHoldBikeIds(supabase: SupabaseClient<any, any, any>, fromIso: string, toIso: string): Promise<Set<string>> {
  const bufferStart = new Date(new Date(fromIso).getTime() - BUFFER_MS).toISOString()
  const bufferEnd = new Date(new Date(toIso).getTime() + BUFFER_MS).toISOString()
  const { data } = await supabase.from('booking_holds')
    .select('bike_id, start_datetime, end_datetime')
    .gt('expires_at', new Date().toISOString())
  const held = new Set<string>()
  for (const h of data ?? []) {
    if (h.start_datetime < bufferEnd && h.end_datetime > bufferStart) held.add(h.bike_id)
  }
  return held
}

// สถานะรถที่ห้ามปล่อยเช่า/จองเสมอ
export const UNRENTABLE_STATUSES = ['repair', 'maintenance', 'locked', 'retired', 'inactive']

/**
 * รถคันนี้มี "สัญญาอื่น" ค้างอยู่ไหม (รายวัน active/extended หรือรายเดือน active)
 * ใช้เป็น guard ก่อนสร้างสัญญาใหม่/สลับรถ — กันสัญญาซ้อนคันเดียวกัน
 * ใช้ตอนปิดสัญญาด้วย (return / monthly-end route) เพื่อเช็คก่อนคืนสถานะรถเป็น available — ต้อง
 * ส่ง excludeRentalId/excludeMonthlyRentalId เป็นสัญญาที่กำลังปิดเสมอ กันเคสยิงคำขอปิดสัญญาซ้อนกัน (multi-tab/double-submit)
 * แล้ว query นี้ไปเจอสัญญาตัวเองที่ยังไม่ commit สถานะปิดของอีกคำขอ กลายเป็นเข้าใจผิดว่ายังมีสัญญาเปิดอยู่
 * (ไม่สนสถานะรถ เพราะสถานะอาจค้าง/ไม่ตรงจริง — ดูจากสัญญาเป็นหลัก)
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function hasOpenContract(supabase: SupabaseClient<any, any, any>, bikeId: string, excludeRentalId?: string, excludeMonthlyRentalId?: string): Promise<boolean> {
  let rentalQuery = supabase.from('rentals').select('id').eq('bike_id', bikeId).in('status', ['active', 'extended'])
  if (excludeRentalId) rentalQuery = rentalQuery.neq('id', excludeRentalId)

  let monthlyQuery = supabase.from('monthly_rentals').select('id').eq('bike_id', bikeId).eq('status', 'active')
  if (excludeMonthlyRentalId) monthlyQuery = monthlyQuery.neq('id', excludeMonthlyRentalId)

  const [{ data: openRental }, { data: openMonthly }] = await Promise.all([
    rentalQuery.limit(1).maybeSingle(),
    monthlyQuery.limit(1).maybeSingle(),
  ])
  return Boolean(openRental || openMonthly)
}
