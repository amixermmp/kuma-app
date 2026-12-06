import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { webApiGuard, isUuid } from '@/lib/webApiAuth'
import { createWebHold } from '@/lib/booking/service'

export const dynamic = 'force-dynamic'

// ยืนยันจอง (public API — เผื่อเว็บภายนอก; หน้าเว็บในแอปใช้ Server Action แทน)
// เช็กว่างครั้งสุดท้าย + กักรถ 10 นาที + เก็บร่างใบจอง (atomic) → คืน QR + เลขจอง
export async function POST(request: Request) {
  const denied = webApiGuard(request)
  if (denied) return denied

  const body = await request.json().catch(() => null)
  if (!body || !isUuid(body.branch_id) || typeof body.brand !== 'string' || typeof body.model !== 'string') {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 })
  }
  const c = body.customer ?? {}

  // บริการรับ-ส่งถึงที่ (ถ้าส่งมา) — เซิร์ฟเวอร์เช็กระยะ/ค่าบริการเองใน createWebHold
  const d = body.delivery
  const delivery =
    d && typeof d === 'object' && (d.dropoff || d.pickup) &&
    typeof d.lat === 'number' && typeof d.lng === 'number'
      ? {
          dropoff: !!d.dropoff,
          pickup: !!d.pickup,
          lat: d.lat,
          lng: d.lng,
          placeName: typeof d.place_name === 'string' ? d.place_name : (typeof d.placeName === 'string' ? d.placeName : ''),
        }
      : null

  const admin = createAdminClient()
  const r = await createWebHold(admin, {
    branchId: body.branch_id,
    brand: body.brand,
    model: body.model,
    from: body.from,
    to: body.to,
    customer: c,
    delivery,
    lineUserId: typeof body.line_user_id === 'string' ? body.line_user_id : null,
    lang: typeof body.lang === 'string' ? body.lang : 'th',
    origin: new URL(request.url).origin,
  })
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status })
  return NextResponse.json({ ref: r.ref, hold_id: r.hold_id, expires_at: r.expires_at, fee: r.fee, qr_url: r.qr_url })
}
