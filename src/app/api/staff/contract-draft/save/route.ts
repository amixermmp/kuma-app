import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createAdminClient } from '@/lib/supabase/admin'

// บันทึก "งานค้างทำสัญญา" ขึ้น server — ผูกกับคันรถ (1 คัน = 1 งานค้าง) เพื่อให้กู้ข้ามเครื่อง +
// ส่งต่อให้พนักงานคนอื่นในสาขาทำต่อได้ และเป็นฐานข้อมูลล็อครถ (กันเว็บจองแทรก) ในอนาคต
export async function POST(request: NextRequest) {
  const cookieStore = await cookies()
  const staffId = cookieStore.get('kuma_staff_id')?.value
  if (!staffId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { bikeId, kind, bookingId, payload } = await request.json()
  if (!bikeId) return NextResponse.json({ error: 'bikeId required' }, { status: 400 })

  const supabase = createAdminClient()
  const now = new Date().toISOString()
  const safeKind = kind === 'monthly' ? 'monthly' : 'daily'

  const { data: existing } = await supabase
    .from('contract_drafts').select('bike_id').eq('bike_id', bikeId).maybeSingle()

  if (existing) {
    // มีงานค้างอยู่แล้ว — อัปเดตข้อมูล + ต่ออายุ (last_active_at) โดยไม่แตะ started_by เดิม (log คนเริ่มไว้)
    await supabase.from('contract_drafts')
      .update({ payload: payload ?? {}, kind: safeKind, booking_id: bookingId ?? null, last_active_at: now })
      .eq('bike_id', bikeId)
  } else {
    const [{ data: bikeRow }, { data: staffRow }] = await Promise.all([
      supabase.from('bikes').select('branch_id').eq('id', bikeId).single(),
      supabase.from('staff').select('name').eq('id', staffId).single(),
    ])
    await supabase.from('contract_drafts').insert({
      bike_id: bikeId,
      branch_id: bikeRow?.branch_id ?? null,
      kind: safeKind,
      booking_id: bookingId ?? null,
      started_by: staffId,
      started_by_name: staffRow?.name ?? null,
      payload: payload ?? {},
      started_at: now,
      last_active_at: now,
    })
  }

  return NextResponse.json({ success: true })
}
