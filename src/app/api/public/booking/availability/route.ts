import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { webApiGuard, isUuid } from '@/lib/webApiAuth'
import { searchAvailableForWeb } from '@/lib/booking/service'

export const dynamic = 'force-dynamic'

// ค้นรถว่างของสาขา (public API — เผื่อเว็บภายนอกในอนาคต; หน้าเว็บในแอปใช้ Server Action แทน)
export async function GET(request: Request) {
  const denied = webApiGuard(request)
  if (denied) return denied

  const url = new URL(request.url)
  const branchId = url.searchParams.get('branch_id')
  const from = url.searchParams.get('from')
  const to = url.searchParams.get('to')
  if (!isUuid(branchId) || !from || !to) {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 })
  }

  const admin = createAdminClient()
  const { data: settings } = await admin
    .from('branch_settings')
    .select('web_booking_enabled')
    .eq('branch_id', branchId)
    .maybeSingle()
  if (settings?.web_booking_enabled !== true) {
    return NextResponse.json({ error: 'booking_disabled' }, { status: 403 })
  }

  const r = await searchAvailableForWeb(admin, branchId, from, to)
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 })
  return NextResponse.json({ available: r.bikes, days: r.days })
}
