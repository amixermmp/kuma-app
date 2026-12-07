// ── แกนกลางจองออนไลน์ (ฝั่งเซิร์ฟเวอร์) — ใช้ร่วมกันทั้ง Server Actions ของหน้าเว็บ และ public API เดิม ──
// หน้าที่: resolve สาขาจาก slug, ค้นรถว่าง+คิดราคา, ยืนยันจอง(กักรถ+ร่างใบจอง), ตรวจสลิป→แปลงเป็นใบจอง
// ตรรกะทั้งหมดอยู่ที่เดียว (ไม่เขียนซ้ำในแต่ละ route)

import type { SupabaseClient } from '@supabase/supabase-js'
import { searchBikes } from '@/lib/bikeSearch'
import { calcRentQuote, calendarDays, calcExcessHours, calcOvertimeCharge } from '@/lib/pricing'
import { verifySlip } from '@/lib/slipok'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>

export const MAX_WEB_DAYS = 7
const HOLD_TTL_MINUTES = 10

export type WebDeliveryConfig = {
  enabled: boolean
  fee: number
  radiusKm: number
  shopLat: number | null
  shopLng: number | null
}

export type WebBranch = {
  branchId: string
  name: string
  enabled: boolean
  fee: number
  promptpayReady: boolean
  qrImageUrl: string | null
  address: string | null
  delivery: WebDeliveryConfig
}

// ระยะทางเส้นตรง (กม.) ระหว่าง 2 พิกัด — Haversine (ใช้วัดว่าจุดส่งอยู่ในรัศมีบริการไหม)
export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(a))
}

export type WebBike = {
  id: string
  brand: string
  model: string
  color: string | null
  year: number | null
  daily_rate: number
  days: number
  total: number
  promo_applied: boolean
}

// จองระดับ "รุ่น" (ลูกค้าเห็นแค่รุ่น ไม่เจาะจงคัน — พนักงานกำหนดคันจริงตอนส่งรถ)
// freeBikeIds = คันว่างจริงของรุ่นในช่วงนี้ (ใช้ตอน hold แอบหยิบมาล็อก 1 คันด้วยแกน atomic เดิม)
export type WebModel = {
  brand: string
  model: string
  daily_rate: number
  days: number
  baseTotal: number      // ค่าเช่ารายวันล้วน (ยังไม่รวมล่วงเวลา)
  excessHours: number    // ชั่วโมงเกินจากขอบเขตวันเต็ม
  overtime: number       // ค่าล่วงเวลาที่คิดได้จาก excessHours
  total: number          // ราคาจริง = baseTotal + overtime
  promo_applied: boolean
  availableCount: number
  freeBikeIds: string[]
}

// เลขใบจอง รูปแบบเดียวกับฝั่งพนักงาน (KMyymmdd-xxxx)
function genRef() {
  const d = new Date()
  const yy = String(d.getFullYear()).slice(-2)
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  const rnd = Math.floor(Math.random() * 9000) + 1000
  return `KM${yy}${mm}${dd}-${rnd}`
}

// ── resolve สาขาจาก web_slug (เช่น 'bangsaen') ──
export async function resolveWebBranch(admin: Admin, slug: string): Promise<WebBranch | null> {
  const { data } = await admin
    .from('branch_settings')
    .select('branch_id, web_booking_enabled, web_booking_fee, promptpay_id, web_qr_url, receipt_address, delivery_enabled, delivery_fee, delivery_radius_km, shop_lat, shop_lng')
    .eq('web_slug', slug)
    .maybeSingle()
  if (!data?.branch_id) return null
  const { data: br } = await admin.from('branches').select('name').eq('id', data.branch_id).maybeSingle()
  const shopLat = data.shop_lat != null ? Number(data.shop_lat) : null
  const shopLng = data.shop_lng != null ? Number(data.shop_lng) : null
  return {
    branchId: data.branch_id,
    name: br?.name ?? '',
    enabled: data.web_booking_enabled === true,
    fee: Number(data.web_booking_fee ?? 49),
    promptpayReady: !!(data.promptpay_id || data.web_qr_url),
    qrImageUrl: data.web_qr_url ?? null,
    address: data.receipt_address ?? null,
    delivery: {
      // เปิดบริการส่งเฉพาะเมื่อ "เปิดสวิตช์ + มีพิกัดร้าน" (ไม่งั้นวัดระยะไม่ได้)
      enabled: data.delivery_enabled === true && shopLat != null && shopLng != null,
      fee: Number(data.delivery_fee ?? 0),
      radiusKm: Number(data.delivery_radius_km ?? 0),
      shopLat,
      shopLng,
    },
  }
}

// ── ค้นรถว่าง + คิดราคาตามช่วงเวลา (ใช้ตัวคิดเงินตัวเดียวกับหน้าส่งรถ) ──
// คืนผลเป็น "รุ่น" (จัดกลุ่มจากคันว่าง): ลูกค้าเลือกรุ่น ราคา=คันถูกสุดในรุ่น, availableCount=จำนวนคันว่างจริง
export type SearchResult =
  | { ok: true; models: WebModel[]; days: number }
  | { ok: false; error: 'invalid_dates' | 'too_long' | 'booking_disabled' }

export async function searchAvailableForWeb(admin: Admin, branchId: string, from: string, to: string): Promise<SearchResult> {
  if (isNaN(Date.parse(from)) || isNaN(Date.parse(to)) || Date.parse(from) >= Date.parse(to)) {
    return { ok: false, error: 'invalid_dates' }
  }
  const days = calendarDays(new Date(from), new Date(to))
  if (days > MAX_WEB_DAYS) return { ok: false, error: 'too_long' }

  const { bikes } = await searchBikes(admin, [branchId], from, to)
  const units: WebBike[] = bikes
    .filter(b => b.available)
    .map(b => {
      const mcr = b.monthly_rate ?? b.daily_rate * 30
      const q = calcRentQuote(new Date(from), days, b.daily_rate, mcr, b.promo_pay_days ?? 5)
      return {
        id: b.id,
        brand: b.brand,
        model: b.model,
        color: b.color ?? null,
        year: b.year ?? null,
        daily_rate: b.daily_rate,
        days,
        total: q.total,
        promo_applied: !q.isLong && !!q.shortResult && q.shortResult.calcDays < days,
      }
    })

  // จัดกลุ่มตามรุ่น (brand+model) — ราคาตัวแทน = คันถูกสุด, เก็บ id คันว่างทุกคันไว้หยิบตอน hold
  const groups = new Map<string, WebModel>()
  for (const u of units) {
    const key = `${u.brand}__${u.model}`
    const g = groups.get(key)
    if (!g) {
      groups.set(key, {
        brand: u.brand, model: u.model,
        daily_rate: u.daily_rate, days,
        baseTotal: u.total, excessHours: 0, overtime: 0, total: u.total,
        promo_applied: u.promo_applied,
        availableCount: 1, freeBikeIds: [u.id],
      })
    } else {
      g.availableCount += 1
      g.freeBikeIds.push(u.id)
      // เทียบด้วยค่าเช่าวันล้วน (คันถูกสุดในรุ่น) — ค่าล่วงเวลาผันตามเรทเดียวกัน จึงถูกสุดตามกัน
      if (u.total < g.baseTotal) { g.baseTotal = u.total; g.daily_rate = u.daily_rate; g.promo_applied = u.promo_applied }
    }
  }
  // คิดค่าล่วงเวลาระดับรุ่น (สูตรเดียวกับหน้าเสิร์ชพนักงาน) — ชั่วโมงเกินเท่ากันทุกคัน, ค่าล่วงเวลาผันตามเรทตัวแทน
  const excessHours = days > 0 ? calcExcessHours(new Date(from), new Date(to), days) : 0
  const models = Array.from(groups.values())
  for (const m of models) {
    m.excessHours = excessHours
    m.overtime = calcOvertimeCharge(excessHours, m.daily_rate)
    m.total = m.baseTotal + m.overtime
  }
  models.sort((a, b) => a.total - b.total)
  return { ok: true, models, days }
}

// ── ยืนยันจอง: เช็กว่างครั้งสุดท้าย + กักรถ 10 นาที + เก็บร่างใบจอง (atomic) → คืน QR + เลขจอง ──
export type HoldCustomer = { name: string; phone: string; province?: string | null; note?: string | null; email?: string | null }
export type CreateHoldResult =
  | { ok: true; ref: string; hold_id: string; expires_at: string; fee: number; qr_url: string }
  | { ok: false; status: number; error: string }

// บริการรับ-ส่งถึงที่ (ลูกค้าปักหมุด 1 จุด เลือกส่ง/รับคืน ได้อิสระ) — ค่าบริการเก็บหน้างาน
export type WebDeliveryInput = {
  dropoff: boolean   // ส่งรถไปให้ที่จุดนี้
  pickup: boolean    // มารับรถคืนที่จุดนี้
  lat: number
  lng: number
  placeName: string
}

export async function createWebHold(admin: Admin, p: {
  branchId: string
  brand: string
  model: string
  from: string
  to: string
  customer: HoldCustomer
  delivery?: WebDeliveryInput | null
  lineUserId?: string | null
  lang?: string
  origin: string
  acceptedTerms?: boolean
}): Promise<CreateHoldResult> {
  if (isNaN(Date.parse(p.from)) || isNaN(Date.parse(p.to)) || Date.parse(p.from) >= Date.parse(p.to)) {
    return { ok: false, status: 400, error: 'invalid_dates' }
  }
  if (p.acceptedTerms !== true) return { ok: false, status: 400, error: 'terms_not_accepted' }
  if (!p.brand || !p.model) return { ok: false, status: 400, error: 'invalid_request' }
  if (!p.customer?.name || p.customer.name.trim().length < 2 ||
      !p.customer?.phone || p.customer.phone.replace(/\D/g, '').length < 9) {
    return { ok: false, status: 400, error: 'invalid_customer' }
  }
  const days = calendarDays(new Date(p.from), new Date(p.to))
  if (days > MAX_WEB_DAYS) return { ok: false, status: 400, error: 'too_long' }

  const { data: settings } = await admin
    .from('branch_settings')
    .select('web_booking_enabled, promptpay_id, web_booking_fee, web_qr_url, delivery_enabled, delivery_fee, delivery_radius_km, shop_lat, shop_lng')
    .eq('branch_id', p.branchId)
    .maybeSingle()
  if (settings?.web_booking_enabled !== true) return { ok: false, status: 403, error: 'booking_disabled' }
  if (!settings.promptpay_id && !settings.web_qr_url) return { ok: false, status: 503, error: 'promptpay_not_set' }
  const fee = Number(settings.web_booking_fee ?? 49)

  // ── บริการรับ-ส่งถึงที่: ตรวจสิทธิ์ + ระยะ (เซิร์ฟเวอร์ตัดสินเอง ไม่เชื่อค่าจากเบราว์เซอร์) ──
  let deliveryPayload: {
    type: 'offsite'; lat: number; lng: number; place_name: string | null
    dropoff: boolean; pickup: boolean; distance_km: number; fee: number
  } | null = null
  if (p.delivery && (p.delivery.dropoff || p.delivery.pickup)) {
    const shopLat = settings.shop_lat != null ? Number(settings.shop_lat) : null
    const shopLng = settings.shop_lng != null ? Number(settings.shop_lng) : null
    if (settings.delivery_enabled !== true || shopLat == null || shopLng == null) {
      return { ok: false, status: 400, error: 'delivery_disabled' }
    }
    const lat = Number(p.delivery.lat)
    const lng = Number(p.delivery.lng)
    if (!isFinite(lat) || !isFinite(lng) || (lat === 0 && lng === 0)) {
      return { ok: false, status: 400, error: 'delivery_no_pin' }
    }
    const radiusKm = Number(settings.delivery_radius_km ?? 0)
    const dist = distanceKm(shopLat, shopLng, lat, lng)
    if (radiusKm > 0 && dist > radiusKm) return { ok: false, status: 400, error: 'delivery_out_of_range' }
    const unitFee = Number(settings.delivery_fee ?? 0)
    const totalFee = (p.delivery.dropoff ? unitFee : 0) + (p.delivery.pickup ? unitFee : 0)
    deliveryPayload = {
      type: 'offsite', lat, lng,
      place_name: p.delivery.placeName ? String(p.delivery.placeName).trim().slice(0, 200) : null,
      dropoff: !!p.delivery.dropoff, pickup: !!p.delivery.pickup,
      distance_km: Math.round(dist * 100) / 100, fee: totalFee,
    }
  }

  // เช็กว่างครั้งสุดท้าย + ดึงราคา/รุ่นที่ผ่านตัวค้นหา (resolved rate ตรงกับที่โชว์ลูกค้า)
  const search = await searchAvailableForWeb(admin, p.branchId, p.from, p.to)
  if (!search.ok) return { ok: false, status: 400, error: search.error }
  const group = search.models.find(m => m.brand === p.brand && m.model === p.model)
  if (!group || group.freeBikeIds.length === 0) return { ok: false, status: 409, error: 'MODEL_FULL' }

  // ใบจองสุดท้ายเป็นระดับ "รุ่น" (ไม่ผูกคัน) — เก็บรุ่น+ราคาไว้ให้พนักงานกำหนดคันจริงตอนส่งรถ
  const payload = {
    customer: {
      name: p.customer.name.trim(),
      phone: p.customer.phone.trim(),
      email: p.customer.email?.trim() || null,
      province: p.customer.province?.trim() || null,
      id_card_url: null,
      license_url: null,
      note: p.customer.note ? String(p.customer.note).slice(0, 500) : null,
    },
    bike: { brand: group.brand, model: group.model },
    quote: {
      rate_type: 'daily',
      daily_rate: group.daily_rate,
      monthly_rate: null,
      total_days: group.days,
      base_amount: group.baseTotal,
      excess_hours: group.excessHours,
      overtime_amount: group.overtime,
      total_amount: group.total,
    },
    delivery: deliveryPayload,
    terms: { accepted: true, accepted_at: new Date().toISOString(), version: 'bangsaen-contract-2026-12' },
    lang: p.lang || 'th',
    booking_fee: fee,
  }

  // แอบหยิบคันว่าง 1 คันในรุ่นมาล็อกด้วยแกน atomic เดิม (FOR UPDATE บนคัน) — ล็อกชั่วคราวช่วงจ่ายเงิน
  // ถ้าคันนั้นโดนแย่งจังหวะนั้น วนไปคันถัดไปในรุ่น; ใบจองจริงจะไม่ผูกคันนี้ (แปลงเป็นระดับรุ่น)
  const pFrom = new Date(p.from).toISOString()
  const pTo = new Date(p.to).toISOString()
  for (const bikeId of group.freeBikeIds) {
    for (let refAttempt = 0; refAttempt < 4; refAttempt++) {
      const ref = genRef()
      const { data, error } = await admin.rpc('create_booking_hold', {
        p_bike_id: bikeId,
        p_from: pFrom,
        p_to: pTo,
        p_ttl_minutes: HOLD_TTL_MINUTES,
        p_ref: ref,
        p_payload: payload,
        p_line_user_id: p.lineUserId ?? null,
      })
      if (error) {
        if (error.code === '23505') continue // ref ซ้ำ สุ่มใหม่ (คันเดิม)
        console.error('[booking/service] create_booking_hold error:', JSON.stringify(error))
        return { ok: false, status: 500, error: 'confirm_failed' }
      }
      if (!data?.ok) break // คันนี้ถูกแย่ง/ไม่ว่าง → ลองคันถัดไปในรุ่น
      return {
        ok: true,
        ref,
        hold_id: data.hold_id,
        expires_at: data.expires_at,
        fee,
        // ถ้าสาขาตั้งรูป QR ไว้ (เช่น KShop) ใช้รูปนั้น; ไม่งั้นสร้าง QR พร้อมเพย์ระบุยอดอัตโนมัติ
        qr_url: settings.web_qr_url || `${p.origin}/api/line/qr?branch=${p.branchId}&amount=${fee}`,
      }
    }
  }
  // ทุกคันในรุ่นถูกแย่งหมดจังหวะนี้
  return { ok: false, status: 409, error: 'MODEL_FULL' }
}

// ── ตรวจสอบการจอง (ลูกค้าค้นด้วยเลขจอง + เบอร์ ต้องตรงทั้งคู่ — กันคนอื่นแอบดู) ──
export type BookingLookup = {
  ref: string
  status: 'confirmed' | 'cancelled' | 'completed' | 'other'
  statusLabel: string
  brand: string | null
  model: string | null
  start: string
  end: string
  totalDays: number
  total: number
  baseTotal: number | null   // ค่าเช่าวันล้วน (ถ้ามี breakdown ในใบจอง)
  excessHours: number        // ชั่วโมงล่วงเวลา
  overtime: number           // ค่าล่วงเวลา
  dailyRate: number | null
  feePaid: number
  deliveryType: 'shop' | 'offsite'
  deliveryPlace: string | null
  deliveryFee: number | null
}
export type LookupResult =
  | { ok: true; booking: BookingLookup }
  | { ok: false; error: 'not_found' | 'invalid_request' }

export async function lookupWebBooking(admin: Admin, branchId: string, ref: string, phone: string): Promise<LookupResult> {
  const cleanRef = (ref ?? '').trim()
  const digits = (phone ?? '').replace(/\D/g, '')
  if (cleanRef.length < 4 || digits.length < 9) return { ok: false, error: 'invalid_request' }

  const { data } = await admin
    .from('bookings')
    .select('booking_ref, status, requested_brand, requested_model, start_datetime, end_datetime, total_days, total_amount, booking_fee_paid, delivery_type, delivery_address, customer_phone, web_payload')
    .eq('branch_id', branchId)
    .eq('booking_ref', cleanRef)
    .eq('source', 'web')
    .maybeSingle()

  // ต้องตรงทั้งเลขจอง + เบอร์ ไม่งั้นตอบ not_found เหมือนกันหมด (ไม่บอกใบ้ว่าเลขจองมีจริง)
  if (!data || (data.customer_phone ?? '').replace(/\D/g, '') !== digits) {
    return { ok: false, error: 'not_found' }
  }

  const st = String(data.status ?? '')
  const status: BookingLookup['status'] =
    st === 'confirmed' ? 'confirmed' : st === 'cancelled' ? 'cancelled' : st === 'completed' ? 'completed' : 'other'
  const statusLabel =
    status === 'confirmed' ? 'จองสำเร็จ — รอรับรถ'
    : status === 'cancelled' ? 'ยกเลิกแล้ว'
    : status === 'completed' ? 'รับรถแล้ว'
    : 'อยู่ระหว่างดำเนินการ'
  const deliveryFee = data.web_payload?.delivery?.fee != null ? Number(data.web_payload.delivery.fee) : null
  const q = data.web_payload?.quote ?? null
  const overtime = q?.overtime_amount != null ? Number(q.overtime_amount) : 0
  const excessHours = q?.excess_hours != null ? Number(q.excess_hours) : 0
  const baseTotal = q?.base_amount != null ? Number(q.base_amount) : null
  const dailyRate = q?.daily_rate != null ? Number(q.daily_rate) : null

  return {
    ok: true,
    booking: {
      ref: data.booking_ref,
      status, statusLabel,
      brand: data.requested_brand ?? null,
      model: data.requested_model ?? null,
      start: data.start_datetime,
      end: data.end_datetime,
      totalDays: Number(data.total_days ?? 0),
      total: Number(data.total_amount ?? 0),
      baseTotal, excessHours, overtime, dailyRate,
      feePaid: Number(data.booking_fee_paid ?? 0),
      deliveryType: data.delivery_type === 'offsite' ? 'offsite' : 'shop',
      deliveryPlace: data.delivery_type === 'offsite' ? (data.delivery_address ?? null) : null,
      deliveryFee,
    },
  }
}

// ── ตรวจสลิป (SlipOK) → แปลง hold เป็นใบจองจริง ──
export type SlipResult =
  | { ok: true; booking_ref: string; booking_id?: string; already: boolean }
  | { ok: false; status: number; error: string; delay?: number | null; code?: number }

export async function submitWebSlip(admin: Admin, ref: string, slipBase64: string): Promise<SlipResult> {
  // โหลด hold เพื่อรู้สาขา + ค่าจอง (ถ้า ref ไม่มี hold แล้ว อาจถูกแปลงไปก่อน → ให้ RPC ตัดสิน idempotent)
  const { data: hold } = await admin
    .from('booking_holds')
    .select('branch_id')
    .eq('ref', ref)
    .maybeSingle()

  let fee = 49
  if (hold?.branch_id) {
    const { data: settings } = await admin
      .from('branch_settings')
      .select('web_booking_enabled, web_booking_fee')
      .eq('branch_id', hold.branch_id)
      .maybeSingle()
    if (settings?.web_booking_enabled !== true) return { ok: false, status: 403, error: 'booking_disabled' }
    fee = Number(settings.web_booking_fee ?? 49)
  }

  const slip = await verifySlip(slipBase64, fee)

  if (!slip.ok) {
    const code = slip.code
    switch (code) {
      case 1013: return { ok: false, status: 400, error: 'amount_mismatch' }
      case 1012: {
        if (slip.transRef) {
          const { data: existing } = await admin
            .from('bookings')
            .select('id, booking_ref')
            .eq('slip_trans_ref', slip.transRef)
            .maybeSingle()
          if (existing && existing.booking_ref === ref) {
            return { ok: true, booking_ref: ref, booking_id: existing.id, already: true }
          }
        }
        return { ok: false, status: 409, error: 'duplicate_slip' }
      }
      case 1010: return { ok: false, status: 400, error: 'bank_delay', delay: slip.delay ?? null }
      case 1005:
      case 1006: return { ok: false, status: 400, error: 'bad_image' }
      case 1007:
      case 1008:
      case 1011: return { ok: false, status: 400, error: 'not_payment_slip' }
      case 1014:
        console.error('[booking/service] 1014 wrong receiver — ตรวจบัญชีที่ผูกใน SlipOK LIFF', { ref })
        return { ok: false, status: 400, error: 'wrong_receiver' }
      case 1002:
        console.error('[booking/service] 1002 bad api key — ตรวจ SLIPOK_API_KEY', { ref })
        return { ok: false, status: 500, error: 'slip_config_error' }
      case 1003:
      case 1004:
      case 1015:
        console.error('[booking/service] quota/package problem', { code, ref })
        return { ok: false, status: 503, error: 'slip_quota' }
      case null:
        console.error('[booking/service] slipok unreachable:', slip.message, { ref })
        return { ok: false, status: 502, error: slip.message }
      default:
        console.error('[booking/service] slipok error:', code, slip.message, { ref })
        return { ok: false, status: 400, error: 'slip_failed', code: code ?? undefined }
    }
  }

  const { data: conv, error: convErr } = await admin.rpc('convert_hold_to_model_booking', {
    p_ref: ref,
    p_trans_ref: slip.transRef,
    p_fee: fee,
  })
  if (convErr) {
    console.error('[booking/service] convert rpc error:', JSON.stringify(convErr), { ref })
    return { ok: false, status: 500, error: 'convert_failed' }
  }
  if (!conv?.ok) {
    if (conv?.error === 'BIKE_TAKEN') {
      console.error('[booking/service] PAID BUT BIKE_TAKEN — ต้องคืนค่าจอง', { ref, transRef: slip.transRef, fee })
      return { ok: false, status: 409, error: 'bike_taken_after_pay' }
    }
    return { ok: false, status: 409, error: conv?.error ?? 'convert_failed' }
  }
  return { ok: true, booking_ref: ref, booking_id: conv.booking_id, already: conv.already === true }
}
