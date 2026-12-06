import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { webApiGuard } from '@/lib/webApiAuth'
import { verifySlip } from '@/lib/slipok'

export const dynamic = 'force-dynamic'

const REF_RE = /^KM\d{6}-\d{4}$/
const MAX_B64 = 14_000_000 // ~10MB รูป

// ลูกค้าจ่ายค่าจองแล้วแนบสลิป → ตรวจสลิปกับ SlipOK → ถ้าผ่านแปลง hold เป็นใบจองจริง (เข้าคิวรอส่งรถ)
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

  // โหลด hold เพื่อรู้สาขา + เช็กว่ายังไม่หมดอายุ (ถ้า ref ไม่มี hold อาจถูกแปลงไปแล้ว → ให้ RPC ตัดสิน idempotent)
  const { data: hold } = await admin
    .from('booking_holds')
    .select('branch_id, expires_at')
    .eq('ref', ref)
    .maybeSingle()

  let fee = 49
  if (hold?.branch_id) {
    const { data: settings } = await admin
      .from('branch_settings')
      .select('web_booking_enabled, web_booking_fee')
      .eq('branch_id', hold.branch_id)
      .maybeSingle()
    if (settings?.web_booking_enabled !== true) {
      return NextResponse.json({ error: 'booking_disabled' }, { status: 403 })
    }
    fee = Number(settings.web_booking_fee ?? 49)
    if (new Date(hold.expires_at).getTime() <= Date.now()) {
      // หมดอายุ — RPC จะเช็กซ้ำว่ารถยังว่างไหมก่อนแปลง (อาจโดนแย่งไปแล้ว)
    }
  }

  // ตรวจสลิป: SlipOK เช็กยอด (fee) + บัญชีผู้รับ (log:true) + สลิปซ้ำให้
  const slipResult = await verifySlip(slip, fee)

  if (!slipResult.ok) {
    const code = slipResult.code
    switch (code) {
      case 1013:
        return NextResponse.json({ error: 'amount_mismatch', expected: fee }, { status: 400 })
      case 1012: {
        // สลิปซ้ำ — ถ้าใบจองของ ref นี้ถูกสร้างไปแล้ว (double submit) คืนสำเร็จ; ไม่งั้นคือเอาสลิปเก่ามาใช้ซ้ำ
        if (slipResult.transRef) {
          const { data: existing } = await admin
            .from('bookings')
            .select('id, booking_ref')
            .eq('slip_trans_ref', slipResult.transRef)
            .maybeSingle()
          if (existing && existing.booking_ref === ref) {
            return NextResponse.json({ success: true, booking_ref: ref, status: 'confirmed', already: true })
          }
        }
        return NextResponse.json({ error: 'duplicate_slip' }, { status: 409 })
      }
      case 1010:
        return NextResponse.json({ error: 'bank_delay', delay: slipResult.delay ?? null }, { status: 400 })
      case 1006:
      case 1005:
        return NextResponse.json({ error: 'bad_image' }, { status: 400 })
      case 1007:
      case 1008:
      case 1011:
        return NextResponse.json({ error: 'not_payment_slip' }, { status: 400 })
      case 1014:
        console.error('[public/booking/slip] 1014 wrong receiver — ตรวจบัญชีที่ผูกใน SlipOK LIFF ให้ตรงกับ promptpay_id', { ref })
        return NextResponse.json({ error: 'wrong_receiver' }, { status: 400 })
      case 1002:
        console.error('[public/booking/slip] 1002 bad api key — ตรวจ SLIPOK_API_KEY', { ref })
        return NextResponse.json({ error: 'slip_config_error' }, { status: 500 })
      case 1003:
      case 1004:
      case 1015:
        console.error('[public/booking/slip] quota/package problem — ต่อแพ็กเกจ SlipOK', { code, ref })
        return NextResponse.json({ error: 'slip_quota' }, { status: 503 })
      case null:
        console.error('[public/booking/slip] slipok unreachable:', slipResult.message, { ref })
        return NextResponse.json({ error: slipResult.message }, { status: 502 })
      default:
        console.error('[public/booking/slip] slipok error:', code, slipResult.message, { ref })
        return NextResponse.json({ error: 'slip_failed', code }, { status: 400 })
    }
  }

  // สลิปผ่าน → แปลง hold เป็นใบจองจริง (atomic, idempotent)
  const { data: conv, error: convErr } = await admin.rpc('convert_hold_to_booking', {
    p_ref: ref,
    p_trans_ref: slipResult.transRef,
    p_fee: fee,
  })
  if (convErr) {
    console.error('[public/booking/slip] convert rpc error:', JSON.stringify(convErr), { ref })
    return NextResponse.json({ error: 'convert_failed' }, { status: 500 })
  }
  if (!conv?.ok) {
    if (conv?.error === 'BIKE_TAKEN') {
      // จ่ายเงินแล้วแต่รถถูกคว้าไป — เจ้าของต้องคืนเงิน/ติดต่อกลับ (log ให้ตามรอยได้จาก transRef)
      console.error('[public/booking/slip] PAID BUT BIKE_TAKEN — ต้องคืนค่าจอง', { ref, transRef: slipResult.transRef, fee })
      return NextResponse.json({ error: 'bike_taken_after_pay' }, { status: 409 })
    }
    return NextResponse.json({ error: conv?.error ?? 'convert_failed' }, { status: 409 })
  }

  return NextResponse.json({
    success: true,
    booking_ref: ref,
    booking_id: conv.booking_id,
    status: 'confirmed',
    already: conv.already === true,
  })
}
