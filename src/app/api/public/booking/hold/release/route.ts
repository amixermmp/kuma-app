import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { webApiGuard, isUuid } from '@/lib/webApiAuth'

export const dynamic = 'force-dynamic'

// ปล่อยล็อกก่อนหมดเวลา — ลูกค้ากดยกเลิก/ออกจากหน้าจ่ายเงิน → รถกลับมาว่างทันที ไม่ต้องรอ 10 นาที
export async function POST(request: Request) {
  const denied = webApiGuard(request)
  if (denied) return denied

  const body = await request.json().catch(() => null)
  if (!body || !isUuid(body.hold_id)) {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 })
  }

  const admin = createAdminClient()
  await admin.from('booking_holds').delete().eq('id', body.hold_id)
  return NextResponse.json({ ok: true })
}
