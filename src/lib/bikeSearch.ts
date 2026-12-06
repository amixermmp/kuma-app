import type { SupabaseClient } from '@supabase/supabase-js'
import { getBusyBikeIds, getInProgressDraftBikeIds, getActiveHoldBikeIds, BUFFER_MS } from '@/lib/availability'
import { getModelBikeAvailability } from '@/lib/bookingConflicts'
import { getBranchModelPricingMap, resolveBikeRateFromMap } from '@/lib/bikeCatalog'

// ── ค้นหารถว่างช่วง [from, to] — ตัวกลางตัวเดียว ใช้ทั้งหน้าค้นหาของพนักงานและ LINE chatbot
// ให้ผลลัพธ์ตรงกันเสมอ (เดิมบอทเขียนตรรกะแยกเอง เลยตอบไม่ตรงกับแอป) ──

export type PosterData = {
  templateUrl: string
  xMarkUrl: string | null
  hotspots: { models: { brand: string; model: string }[]; xPct: number; yPct: number; widthPct: number; heightPct: number }[]
  extraAvailableModels: { brand: string; model: string }[]
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function searchBikes(supabase: SupabaseClient<any, any, any>, allowedBranchIds: string[] | null, from: string, to: string) {
  let bikesQuery = supabase
    .from('bikes')
    .select('id, branch_id, license_plate, brand, model, color, year, daily_rate, monthly_rate, odometer, status')
    .order('daily_rate', { ascending: true })

  if (allowedBranchIds) {
    bikesQuery = bikesQuery.in('branch_id', allowedBranchIds)
  }

  const { data: bikes } = await bikesQuery

  if (!bikes) return { bikes: [], outOfStockByBranch: {}, posterDataByBranch: {} }

  const nowIso = new Date().toISOString()
  const bufferStart = new Date(new Date(from).getTime() - BUFFER_MS).toISOString()
  const bufferEnd = new Date(new Date(to).getTime() + BUFFER_MS).toISOString()

  // รถไม่ว่างจากสัญญาเช่า — ตัวกลาง เดียวกับทุกจุดในระบบ (กันเกินกำหนดยังไม่คืนหลุดคิว)
  const [busySet, draftHeldSet, holdHeldSet, { data: rentalConflicts }, { data: specificBookings }] = await Promise.all([
    getBusyBikeIds(supabase, from, to),
    getInProgressDraftBikeIds(supabase),
    getActiveHoldBikeIds(supabase, from, to),
    // รายละเอียดสัญญา — ใช้โชว์เหตุผลเท่านั้น ไม่ใช่ตัวตัดสินว่าว่างไหม (busySet ตัดสินแล้ว)
    supabase
      .from('rentals')
      .select('bike_id, start_datetime, expected_end_datetime')
      .in('status', ['active', 'extended']),
    // คิวจองที่เจาะจงคันไปแล้ว (bike_id ระบุแล้ว) — ใช้โชว์เหตุผลรายคัน
    supabase
      .from('bookings')
      .select('bike_id, start_datetime, end_datetime')
      .in('status', ['confirmed'])
      .not('bike_id', 'is', null)
      .lt('start_datetime', bufferEnd)
      .gt('end_datetime', bufferStart),
  ])

  const rentalDetail = new Map<string, { start: string; end: string; overdue: boolean }>()
  for (const r of rentalConflicts ?? []) {
    rentalDetail.set(r.bike_id, {
      start: r.start_datetime,
      end: r.expected_end_datetime,
      overdue: r.expected_end_datetime <= nowIso,
    })
  }

  const bookingMap = new Map<string, { start: string; end: string }>()
  for (const b of specificBookings ?? []) {
    if (!busySet.has(b.bike_id)) bookingMap.set(b.bike_id, { start: b.start_datetime, end: b.end_datetime })
  }

  const fmt = (iso: string) => new Date(iso).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', timeZone: 'Asia/Bangkok' })

  // ราคามาตรฐาน + โปร "จ่ายกี่วัน จาก 7 วัน" ตั้งได้เฉพาะต่อสาขาผ่าน branch_model_pricing — ไม่ตั้งไว้ = ค่ากลาง
  const pricingMap = await getBranchModelPricingMap(supabase)

  const getPromoDays = (branchId: string | null, brand: string, model: string) =>
    pricingMap.get(`${branchId ?? ''}__${brand}__${model}`)?.promoPayDays ?? 5

  // รถที่ว่างทางกายภาพ (ผ่าน repair/locked/rented/ติดจองเจาะจงคันแล้ว) — เอาไปเช็คต่อว่าคิวจองแบบ
  // "ระบุแค่รุ่น" ของรุ่นนั้นกินโควต้าไปกี่คันจริง แบบคิดรวมการต่อคิวในคันเดียวกันได้ (bin packing)
  const physicallyFreeBikes = bikes.filter(bike =>
    bike.status !== 'repair' && bike.status !== 'locked' &&
    !busySet.has(bike.id) && !bookingMap.has(bike.id)
  )
  const modelGroups = new Map<string, { branchId: string; brand: string; model: string }>()
  for (const bike of physicallyFreeBikes) {
    const key = `${bike.branch_id ?? ''}__${bike.brand}__${bike.model}`
    if (!modelGroups.has(key)) modelGroups.set(key, { branchId: bike.branch_id ?? '', brand: bike.brand, model: bike.model })
  }
  const modelFreeIds = new Map<string, Set<string>>()
  await Promise.all(Array.from(modelGroups.entries()).map(async ([key, g]) => {
    const avail = await getModelBikeAvailability(supabase, g.branchId, g.brand, g.model, from, to)
    modelFreeIds.set(key, new Set(avail.freeBikeIds))
  }))

  const bikesWithPromo = bikes.map(b => ({
    ...resolveBikeRateFromMap(b, pricingMap),
    promo_pay_days: getPromoDays(b.branch_id, b.brand, b.model),
  }))

  const result = bikesWithPromo.map(bike => {
    if (bike.status === 'repair') {
      return { ...bike, available: false, conflict_type: 'repair', conflict_reason: 'อยู่ระหว่างซ่อม' }
    }
    if (bike.status === 'locked') {
      return { ...bike, available: false, conflict_type: 'locked', conflict_reason: 'ล็อคไว้' }
    }
    // กำลังทำสัญญาอยู่ (งานค้าง) — กักคิวไว้ ไม่ให้ขึ้นว่าง เช็คก่อนเพราะ busySet รวมคันพวกนี้ด้วยแล้ว
    if (draftHeldSet.has(bike.id) && !rentalDetail.has(bike.id)) {
      return { ...bike, available: false, conflict_type: 'in_progress', conflict_reason: '🛠️ กำลังทำสัญญาอยู่' }
    }
    // ลูกค้ากำลังจองออนไลน์คันนี้ (hold รอจ่ายค่าจอง) — กักไว้เช่นกัน
    if (holdHeldSet.has(bike.id) && !rentalDetail.has(bike.id)) {
      return { ...bike, available: false, conflict_type: 'held', conflict_reason: '🔒 มีลูกค้ากำลังจองออนไลน์' }
    }
    if (busySet.has(bike.id)) {
      const rental = rentalDetail.get(bike.id)
      return {
        ...bike, available: false, conflict_type: 'rented',
        conflict_reason: !rental
          ? 'เช่ารายเดือน'
          : rental.overdue
            ? `⚠️ เกินกำหนด ยังไม่คืน (กำหนดเดิม ${fmt(rental.end)})`
            : `มีการเช่า ${fmt(rental.start)}–${fmt(rental.end)}`,
      }
    }
    const booking = bookingMap.get(bike.id)
    if (booking) {
      return {
        ...bike, available: false, conflict_type: 'booked',
        conflict_reason: `ติดจอง ${fmt(booking.start)}–${fmt(booking.end)}`,
      }
    }
    const modelKey = `${bike.branch_id ?? ''}__${bike.brand}__${bike.model}`
    const freeSet = modelFreeIds.get(modelKey)
    if (!freeSet?.has(bike.id)) {
      return { ...bike, available: false, conflict_type: 'booked', conflict_reason: 'ถูกจองไว้แล้ว (รอกำหนดคัน)' }
    }
    return { ...bike, available: true, conflict_type: null }
  })

  // หารุ่นที่ "หมดจริง" ต่อสาขาในช่วงเวลานี้ — ส่งกลับไปให้หน้าเว็บกากบาททับโปสเตอร์ต้นฉบับเอง (ไม่ต้องมีรูปสำเร็จรูปเก็บไว้)
  const branchIds = Array.from(new Set(result.map(b => b.branch_id).filter((id): id is string => !!id)))
  const outOfStockByBranch: Record<string, string[]> = {}
  const modelHasAvailableByBranch: Record<string, Map<string, boolean>> = {}
  for (const branchId of branchIds) {
    const modelHasAvailable = new Map<string, boolean>()
    for (const b of result) {
      if (b.branch_id !== branchId) continue
      const key = `${b.brand}||${b.model}`
      modelHasAvailable.set(key, (modelHasAvailable.get(key) ?? false) || b.available)
    }
    modelHasAvailableByBranch[branchId] = modelHasAvailable
    outOfStockByBranch[branchId] = Array.from(modelHasAvailable.entries())
      .filter(([, hasAvail]) => !hasAvail).map(([key]) => key)
  }

  const posterDataByBranch: Record<string, PosterData | null> = {}
  if (branchIds.length > 0) {
    const [{ data: branchSettings }, { data: hotspots }] = await Promise.all([
      supabase.from('branch_settings').select('branch_id, poster_template_url, poster_x_mark_url').in('branch_id', branchIds),
      supabase.from('poster_hotspots').select('branch_id, x_pct, y_pct, width_pct, height_pct, poster_hotspot_models(brand, model)').in('branch_id', branchIds),
    ])
    for (const branchId of branchIds) {
      const settings = (branchSettings ?? []).find(b => b.branch_id === branchId)
      if (!settings?.poster_template_url) { posterDataByBranch[branchId] = null; continue }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const branchHotspots = (hotspots ?? []).filter((h: any) => h.branch_id === branchId) as any[]
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const hotspotModelKeys = new Set(branchHotspots.flatMap(h => h.poster_hotspot_models.map((m: any) => `${m.brand}||${m.model}`)))
      // รุ่นที่ตั้งป้ายไว้แต่สาขานี้ไม่มีรถรุ่นนั้นเลย (เช่นย้ายรถไปสาขาอื่น/ยังไม่ซื้อมา) — ถือว่าหมดเหมือนกัน จะได้ไม่ต้องคอยแก้ป้ายเองทุกครั้งที่สลับรถ
      const branchModelKeys = modelHasAvailableByBranch[branchId] ?? new Map<string, boolean>()
      for (const key of Array.from(hotspotModelKeys)) {
        if (!branchModelKeys.has(key)) outOfStockByBranch[branchId].push(key)
      }
      // รุ่นที่ไม่มีบนป้าย (เช่นมีน้อย/ติดรายเดือนตลอด เลยไม่เคยทำป้ายไว้) แต่ตอนนี้ว่างจริง — แจ้งเป็นข้อความเสริมแทนการขึ้นบนรูป
      const extraAvailableModels = Array.from(branchModelKeys.entries())
        .filter(([key, hasAvail]) => hasAvail && !hotspotModelKeys.has(key))
        .map(([key]) => { const [brand, model] = key.split('||'); return { brand, model } })
      posterDataByBranch[branchId] = {
        templateUrl: settings.poster_template_url,
        xMarkUrl: settings.poster_x_mark_url ?? null,
        hotspots: branchHotspots.map(h => ({
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          models: h.poster_hotspot_models.map((m: any) => ({ brand: m.brand, model: m.model })),
          xPct: h.x_pct, yPct: h.y_pct, widthPct: h.width_pct, heightPct: h.height_pct,
        })),
        extraAvailableModels,
      }
    }
  }

  return { bikes: result, outOfStockByBranch, posterDataByBranch }
}
