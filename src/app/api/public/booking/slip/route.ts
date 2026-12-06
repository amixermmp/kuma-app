import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { webApiGuard } from '@/lib/webApiAuth'
import { submitWebSlip } from '@/lib/booking/service'

export const dynamic = 'force-dynamic'

const REF_RE = /^KM\d{6}-\d{4}$/
const MAX_B64 = 14_000_000 // ~10MB รูป

// ตรวจสลิป → แปลง hold เป็นใบจอง (public API — เผื่อเว็บภายนอก; หน้าเว็บในแอปใช้ Server Action แทน)
export async function POST(request: Request) {
  const denied = webApiGuard(request)
  if (denied) return denied

  const body = await request.json().catch(() => null)
  const ref = body?.ref
  const slip = body?.slip_base64
  if (typeof ref !== 'string' || !REF_RE.test(ref)) {
    return NextResponse.json({ error: 'invalid_ref' }, { status: 400 })
  }
  if (typeof slip !== 'string' || slip.length < 100 || slip.length > MAX_B64) {
    return NextResponse.json({ error: 'invalid_slip_image' }, { status: 400 })
  }

  const admin = createAdminClient()
  const r = await submitWebSlip(admin, ref, slip)
  if (!r.ok) {
    return NextResponse.json(
      { error: r.error, ...(r.delay != null ? { delay: r.delay } : {}), ...(r.code ? { code: r.code } : {}) },
      { status: r.status },
    )
  }
  return NextResponse.json({ success: true, booking_ref: r.booking_ref, status: 'confirmed', already: r.already })
}
