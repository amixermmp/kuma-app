import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { parseFestivalPeriods } from '@/lib/festival'

// บันทึกช่วงเทศกาล "ปิดโปร" รายสาขา (branch_settings.festival_periods) —
// ช่วงที่ตั้งไว้ วันเช่าแตะเมื่อไหร่ ระบบคิดราคาเต็ม (ไม่ฟรีวัน + ไม่มีราคานักศึกษา) ทุกช่องทาง
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { branch_id, festival_periods } = await request.json()
  if (!branch_id) return NextResponse.json({ error: 'Missing branch' }, { status: 400 })

  // ล้างให้เหลือเฉพาะรายการที่รูปแบบถูกต้อง (YYYY-MM-DD, end >= start) ก่อนเก็บ
  const clean = parseFestivalPeriods(festival_periods)

  const admin = createAdminClient()
  const { data: existing } = await admin
    .from('branch_settings')
    .select('branch_id')
    .eq('branch_id', branch_id)
    .maybeSingle()

  const { error } = existing
    ? await admin.from('branch_settings').update({ festival_periods: clean }).eq('branch_id', branch_id)
    : await admin.from('branch_settings').insert({ branch_id, festival_periods: clean })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true, festival_periods: clean })
}
