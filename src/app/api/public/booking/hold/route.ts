import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { webApiGuard, isUuid } from '@/lib/webApiAuth'

export const dynamic = 'force-dynamic'

const HOLD_TTL_MINUTES = 10

// ยืนยันจอง (ฝั่งลูกค้า): เช็กว่าง "ครั้งสุดท้าย" + ล็อกรถ 10 นาที แบบ atomic ผ่าน RPC
// ล็อกได้ → คืน hold_id + expires_at (ไปขึ้นหน้าจ่ายค่าจอง) · ล็อกไม่ได้ → BIKE_TAKEN (เว็บเด้ง "ถูกจองไปแล้ว")
export async function POST(request: Request) {
  const denied = webApiGuard(request)
  if (denied) return denied

  const body = await request.json().catch(() => null)
  if (!body || !isUuid(body.branch_id) || !isUuid(body.bike_id)) {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 })
  }
  const from = body.from
  const to = body.to
  if (typeof from !== 'string' || typeof to !== 'string' || isNaN(Date.parse(from)) || isNaN(Date.parse(to)) || Date.parse(from) >= Date.parse(to)) {
    return NextResponse.json({ error: 'invalid_dates' }, { status: 400 })
  }

  const admin = createAdminClient()

  // เปิดจองออนไลน์เฉพาะสาขาที่ติดสวิตช์ + รถต้องอยู่สาขานั้นจริง
  const [{ data: settings }, { data: bike }] = await Promise.all([
    admin.from('branch_settings').select('web_booking_enabled').eq('branch_id', body.branch_id).maybeSingle(),
    admin.from('bikes').select('branch_id').eq('id', body.bike_id).maybeSingle(),
  ])
  if (settings?.web_booking_enabled !== true) {
    return NextResponse.json({ error: 'booking_disabled' }, { status: 403 })
  }
  if (!bike || bike.branch_id !== body.branch_id) {
    return NextResponse.json({ error: 'bike_not_in_branch' }, { status: 400 })
  }

  const { data, error } = await admin.rpc('create_booking_hold', {
    p_bike_id: body.bike_id,
    p_from: new Date(from).toISOString(),
    p_to: new Date(to).toISOString(),
    p_ttl_minutes: HOLD_TTL_MINUTES,
  })
  if (error) {
    console.error('[public/booking/hold] rpc error:', JSON.stringify(error))
    return NextResponse.json({ error: 'hold_failed' }, { status: 500 })
  }

  // RPC คืน jsonb { ok, ... } — ล็อกไม่ได้ให้ status 409 เพื่อให้เว็บแยกเคส "ถูกจองไปแล้ว" ง่าย
  if (!data?.ok) {
    return NextResponse.json({ error: data?.error ?? 'BIKE_TAKEN' }, { status: 409 })
  }
  return NextResponse.json({ hold_id: data.hold_id, expires_at: data.expires_at })
}
