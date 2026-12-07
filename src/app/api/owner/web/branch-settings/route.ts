import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isUuid } from '@/lib/webApiAuth'

// ตั้งค่าเว็บระดับสาขา: ปิดรายเดือนชั่วคราว + เดือนที่กลับมา (เจ้าของเท่านั้น)
// ฟิลด์ที่ไม่ส่งมา = ไม่แตะค่าเดิม
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => null)
  if (!body || !isUuid(body.branch_id)) {
    return NextResponse.json({ error: 'ข้อมูลไม่ครบ' }, { status: 400 })
  }

  const patch: Record<string, unknown> = {}
  if (typeof body.web_monthly_closed === 'boolean') patch.web_monthly_closed = body.web_monthly_closed
  if (body.web_monthly_back_month !== undefined) {
    const m = body.web_monthly_back_month
    if (m === null) patch.web_monthly_back_month = null
    else if (Number.isInteger(m) && m >= 1 && m <= 12) patch.web_monthly_back_month = m
    else return NextResponse.json({ error: 'เดือนต้องเป็น 1-12' }, { status: 400 })
  }

  // ── ตั้งค่าระบบจองออนไลน์ (โหมดจอง เช่น บางแสน) ──
  if (typeof body.web_booking_enabled === 'boolean') patch.web_booking_enabled = body.web_booking_enabled
  if (typeof body.delivery_enabled === 'boolean') patch.delivery_enabled = body.delivery_enabled
  // ตัวเลขเงิน/ระยะ: ต้องเป็นจำนวน >= 0
  for (const f of ['web_booking_fee', 'delivery_fee', 'delivery_radius_km'] as const) {
    if (body[f] !== undefined) {
      const n = Number(body[f])
      if (!Number.isFinite(n) || n < 0) return NextResponse.json({ error: 'ตัวเลขต้องไม่ติดลบ' }, { status: 400 })
      patch[f] = n
    }
  }
  // พิกัดร้าน (อนุญาตให้ล้างค่าเป็น null ได้)
  for (const f of ['shop_lat', 'shop_lng'] as const) {
    if (body[f] !== undefined) {
      if (body[f] === null || body[f] === '') { patch[f] = null; continue }
      const n = Number(body[f])
      if (!Number.isFinite(n)) return NextResponse.json({ error: 'พิกัดไม่ถูกต้อง' }, { status: 400 })
      patch[f] = n
    }
  }
  // QR / พร้อมเพย์
  if (body.promptpay_id !== undefined) patch.promptpay_id = body.promptpay_id === '' ? null : String(body.promptpay_id).trim()
  if (body.web_qr_url !== undefined) patch.web_qr_url = body.web_qr_url === '' ? null : String(body.web_qr_url)
  // รูปรีวิวบนเว็บจอง (รายการ URL ตามลำดับที่โชว์)
  if (body.web_review_photos !== undefined) {
    const arr = body.web_review_photos
    if (!Array.isArray(arr) || arr.length > 40 || arr.some((u: unknown) => typeof u !== 'string' || u.length > 1000)) {
      return NextResponse.json({ error: 'รูปรีวิวไม่ถูกต้อง (สูงสุด 40 รูป)' }, { status: 400 })
    }
    patch.web_review_photos = arr
  }

  if (Object.keys(patch).length === 0) return NextResponse.json({ error: 'ไม่มีอะไรให้บันทึก' }, { status: 400 })

  const admin = createAdminClient()
  const { data: existing } = await admin.from('branch_settings').select('branch_id').eq('branch_id', body.branch_id).maybeSingle()
  const { error } = existing
    ? await admin.from('branch_settings').update(patch).eq('branch_id', body.branch_id)
    : await admin.from('branch_settings').insert({ branch_id: body.branch_id, ...patch })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}
