import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { webApiGuard, isUuid } from '@/lib/webApiAuth'

export const dynamic = 'force-dynamic'

const HOLD_TTL_MINUTES = 10

// เลขใบจอง รูปแบบเดียวกับฝั่งพนักงาน (KMyymmdd-xxxx)
function genRef() {
  const d = new Date()
  const yy = String(d.getFullYear()).slice(-2)
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  const rnd = Math.floor(Math.random() * 9000) + 1000
  return `KM${yy}${mm}${dd}-${rnd}`
}

// ยืนยันจอง (ฝั่งลูกค้า): เช็กว่างครั้งสุดท้าย + กักรถ 10 นาที + เก็บร่างใบจอง (ลูกค้า/เอกสาร) ในช็อตเดียว (atomic)
// คืน QR พร้อมเพย์ยอดค่าจอง + เลขจอง + เวลาหมดอายุ → เว็บเอาไปขึ้นหน้าจ่ายเงิน
export async function POST(request: Request) {
  const denied = webApiGuard(request)
  if (denied) return denied

  const body = await request.json().catch(() => null)
  if (!body || !isUuid(body.branch_id) || !isUuid(body.bike_id)) {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 })
  }
  const { from, to } = body
  if (typeof from !== 'string' || typeof to !== 'string' || isNaN(Date.parse(from)) || isNaN(Date.parse(to)) || Date.parse(from) >= Date.parse(to)) {
    return NextResponse.json({ error: 'invalid_dates' }, { status: 400 })
  }
  const customer = body.customer
  if (!customer || typeof customer.name !== 'string' || customer.name.trim().length < 2 ||
      typeof customer.phone !== 'string' || customer.phone.replace(/\D/g, '').length < 9) {
    return NextResponse.json({ error: 'invalid_customer' }, { status: 400 })
  }

  const admin = createAdminClient()
  const [{ data: settings }, { data: bike }] = await Promise.all([
    admin.from('branch_settings').select('web_booking_enabled, promptpay_id, web_booking_fee').eq('branch_id', body.branch_id).maybeSingle(),
    admin.from('bikes').select('branch_id, brand, model').eq('id', body.bike_id).maybeSingle(),
  ])
  if (settings?.web_booking_enabled !== true) return NextResponse.json({ error: 'booking_disabled' }, { status: 403 })
  if (!settings.promptpay_id) return NextResponse.json({ error: 'promptpay_not_set' }, { status: 503 })
  if (!bike || bike.branch_id !== body.branch_id) return NextResponse.json({ error: 'bike_not_in_branch' }, { status: 400 })

  const fee = Number(settings.web_booking_fee ?? 49)
  const lineUserId = typeof body.line_user_id === 'string' ? body.line_user_id : null

  // ราคาที่เว็บโชว์ลูกค้า (เก็บไว้เป็นยอดประมาณการบนใบจอง — พนักงานคิดยอดจริงอีกทีตอนทำสัญญา)
  const q = body.quote
  const num = (v: unknown) => (typeof v === 'number' && isFinite(v) && v >= 0 ? v : null)
  const quote = q && typeof q === 'object' ? {
    rate_type: q.rate_type === 'monthly' ? 'monthly' : 'daily',
    daily_rate: num(q.daily_rate),
    monthly_rate: num(q.monthly_rate),
    total_days: num(q.total_days),
    total_amount: num(q.total_amount),
  } : null

  const payload = {
    customer: {
      name: String(customer.name).trim(),
      phone: String(customer.phone).trim(),
      email: typeof customer.email === 'string' ? customer.email.trim() : null,
      province: typeof customer.province === 'string' ? customer.province.trim() : null,
      id_card_url: typeof customer.id_card_url === 'string' ? customer.id_card_url : null,
      license_url: typeof customer.license_url === 'string' ? customer.license_url : null,
      note: typeof customer.note === 'string' ? customer.note.slice(0, 500) : null,
    },
    bike: { brand: bike.brand, model: bike.model },
    quote,
    lang: typeof body.lang === 'string' ? body.lang : 'th',
    booking_fee: fee,
  }

  // กักรถ + เก็บร่างใบจอง (atomic) — เลข ref ชนกันให้สุ่มใหม่
  for (let attempt = 0; attempt < 6; attempt++) {
    const ref = genRef()
    const { data, error } = await admin.rpc('create_booking_hold', {
      p_bike_id: body.bike_id,
      p_from: new Date(from).toISOString(),
      p_to: new Date(to).toISOString(),
      p_ttl_minutes: HOLD_TTL_MINUTES,
      p_ref: ref,
      p_payload: payload,
      p_line_user_id: lineUserId,
    })
    if (error) {
      if (error.code === '23505') continue // ref ซ้ำ สุ่มใหม่
      console.error('[public/booking/confirm] rpc error:', JSON.stringify(error))
      return NextResponse.json({ error: 'confirm_failed' }, { status: 500 })
    }
    if (!data?.ok) return NextResponse.json({ error: data?.error ?? 'BIKE_TAKEN' }, { status: 409 })

    const origin = new URL(request.url).origin
    return NextResponse.json({
      ref,
      hold_id: data.hold_id,
      expires_at: data.expires_at,
      fee,
      qr_url: `${origin}/api/line/qr?branch=${body.branch_id}&amount=${fee}`,
    })
  }
  return NextResponse.json({ error: 'confirm_failed' }, { status: 500 })
}
