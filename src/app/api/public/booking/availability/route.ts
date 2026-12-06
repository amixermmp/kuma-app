import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { webApiGuard, isUuid } from '@/lib/webApiAuth'
import { searchBikes } from '@/lib/bikeSearch'

export const dynamic = 'force-dynamic'

// รถว่างจริงของสาขา (เรียลไทม์) สำหรับเว็บจองออนไลน์ — ผ่านตัวกลางเดียวกับฝั่งพนักงาน (searchBikes)
// เปิดเฉพาะสาขาที่ติดสวิตช์ web_booking_enabled เท่านั้น (นำร่องบางแสน)
export async function GET(request: Request) {
  const denied = webApiGuard(request)
  if (denied) return denied

  const url = new URL(request.url)
  const branchId = url.searchParams.get('branch_id')
  const from = url.searchParams.get('from')
  const to = url.searchParams.get('to')
  if (!isUuid(branchId)) return NextResponse.json({ error: 'invalid_branch' }, { status: 400 })
  if (!from || !to || isNaN(Date.parse(from)) || isNaN(Date.parse(to)) || Date.parse(from) >= Date.parse(to)) {
    return NextResponse.json({ error: 'invalid_dates' }, { status: 400 })
  }

  const admin = createAdminClient()
  const { data: settings } = await admin.from('branch_settings')
    .select('web_booking_enabled').eq('branch_id', branchId).maybeSingle()
  if (settings?.web_booking_enabled !== true) {
    return NextResponse.json({ error: 'booking_disabled' }, { status: 403 })
  }

  const { bikes } = await searchBikes(admin, [branchId], from, to)
  const available = bikes
    .filter(b => b.available)
    .map(b => ({
      id: b.id,
      brand: b.brand,
      model: b.model,
      color: b.color,
      year: b.year,
      daily_rate: b.daily_rate,
      monthly_rate: b.monthly_rate,
      promo_pay_days: b.promo_pay_days,
    }))

  return NextResponse.json({ available })
}
