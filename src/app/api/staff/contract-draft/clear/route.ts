import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createAdminClient } from '@/lib/supabase/admin'

// ล้างงานค้างทำสัญญาของคันรถ — เรียกตอนกดส่งสำเร็จ หรือกดปุ่ม "ยกเลิกทำสัญญาคันนี้"
export async function POST(request: NextRequest) {
  const cookieStore = await cookies()
  const staffId = cookieStore.get('kuma_staff_id')?.value
  if (!staffId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { bikeId } = await request.json()
  if (!bikeId) return NextResponse.json({ error: 'bikeId required' }, { status: 400 })

  const supabase = createAdminClient()
  await supabase.from('contract_drafts').delete().eq('bike_id', bikeId)

  return NextResponse.json({ success: true })
}
