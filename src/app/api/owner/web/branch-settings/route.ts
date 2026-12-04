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
  if (Object.keys(patch).length === 0) return NextResponse.json({ error: 'ไม่มีอะไรให้บันทึก' }, { status: 400 })

  const admin = createAdminClient()
  const { data: existing } = await admin.from('branch_settings').select('branch_id').eq('branch_id', body.branch_id).maybeSingle()
  const { error } = existing
    ? await admin.from('branch_settings').update(patch).eq('branch_id', body.branch_id)
    : await admin.from('branch_settings').insert({ branch_id: body.branch_id, ...patch })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}
