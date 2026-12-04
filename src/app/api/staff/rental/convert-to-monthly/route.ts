import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createAdminClient } from '@/lib/supabase/admin'
import { writeLog } from '@/lib/log'
import { findModelBookingConflict } from '@/lib/bookingConflicts'
import { isThaiIdNumber } from '@/lib/customer'
import { checkCardGate, type CardChoice } from '@/lib/dailySwitch'

// แปลงสัญญารายวันที่กำลังเช่าอยู่ ให้เป็นสัญญารายเดือน (ลูกค้าเช่าสั้นทดลองก่อนแล้วโอนรายเดือนเพิ่มมา)
// ปิดสัญญารายวันเดิม (ไม่แตะยอด rental_payments ที่เก็บไปแล้ว — ยึดตามกฎบัญชี "รายได้ตามวันที่เก็บจริง")
// เปิดสัญญารายเดือนใหม่ให้รถ/ลูกค้าคันเดิม ใช้รูปบัตร+ลายเซ็นจากสัญญารายวันเดิม ไม่ต้องถ่าย/เซ็นซ้ำ
export async function POST(request: NextRequest) {
  const cookieStore = await cookies()
  const staffId = cookieStore.get('kuma_staff_id')?.value
  if (!staffId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { rentalId, monthlyRate, paymentDay, depositAmount, paymentMethod, overrideBookingConflict, cardChoice, confirmKeepCard } = await request.json()

  if (!rentalId || !monthlyRate || !paymentDay || depositAmount == null || !paymentMethod) {
    return NextResponse.json({ error: 'ข้อมูลไม่ครบ' }, { status: 400 })
  }

  const supabase = createAdminClient()

  const { data: rental, error: rentalErr } = await supabase
    .from('rentals')
    .select('id, bike_id, customer_id, branch_id, start_datetime, deposit_method, send_photos, customer_signature, bikes(brand, model), customers(name, phone, id_card_number)')
    .eq('id', rentalId)
    .in('status', ['active', 'extended'])
    .single()

  if (rentalErr || !rental) return NextResponse.json({ error: 'ไม่พบสัญญารายวันที่ active' }, { status: 404 })

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const bike = Array.isArray((rental as any).bikes) ? (rental as any).bikes[0] : (rental as any).bikes
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const customer = Array.isArray((rental as any).customers) ? (rental as any).customers[0] : (rental as any).customers

  // นโยบายร้าน: บัตรไทยต้องโอนเงินเท่านั้น จ่ายเงินสดได้เฉพาะต่างชาติ (พาสปอร์ต)
  if (paymentMethod === 'cash' && isThaiIdNumber(customer?.id_card_number ?? '')) {
    return NextResponse.json({ error: 'บัตรประชาชนไทย — จ่ายเงินสดไม่ได้ ต้องโอนเงินเท่านั้น' }, { status: 400 })
  }

  // สัญญารายเดือนวางบัตรแทนมัดจำไม่ได้ — ถ้าสัญญารายวันเดิมวางบัตรไว้ ต้องเลือกเปลี่ยนเป็นเงินสด หรือผู้จัดการยืนยันคงบัตร
  // (เดิมไม่ส่งต่อวิธีมัดจำ สัญญาเดือนใหม่จะกลายเป็นเงินสดทั้งที่บัตรยังอยู่ที่ร้าน ไม่มีป้ายเตือนคืนบัตร)
  let cardMode: CardChoice | null = null
  if (rental.deposit_method === 'id_card') {
    const gate = checkCardGate({ cardChoice, confirmKeepCard })
    if ('error' in gate) return NextResponse.json({ error: gate.error }, { status: 400 })
    cardMode = gate.mode
  }
  const keepCard = cardMode === 'keep_card'

  const bikeId = rental.bike_id
  const branchId = rental.branch_id
  const nowIso = new Date().toISOString()

  // กันแปลงเป็นรายเดือนแล้วไปชนคิวจองของลูกค้าคนอื่น — สัญญารายเดือนไม่มีวันสิ้นสุดตายตัว
  const { data: conflictBookings } = await supabase
    .from('bookings')
    .select('id, booking_ref, customer_name, start_datetime')
    .eq('bike_id', bikeId)
    .eq('status', 'confirmed')
    .gt('end_datetime', nowIso)
    .order('start_datetime', { ascending: true })
  let conflict = (conflictBookings ?? [])[0]
  if (conflict && !overrideBookingConflict) {
    return NextResponse.json({
      error: `แปลงเป็นรายเดือนจะไปชนคิวจอง ${conflict.booking_ref} (คุณ${conflict.customer_name} รับรถ ${new Date(conflict.start_datetime).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}) — ใช้ Fast lane เพื่อยืนยันทำต่อได้ (คิวนั้นจะยังไม่ถูกยกเลิก จะไปโผล่ในคิวมีปัญหาให้จัดการแทน)`,
      conflictBookingId: conflict.id,
    }, { status: 409 })
  }

  if (!conflict && bike?.brand && bike?.model) {
    const farFuture = new Date(Date.now() + 365 * 86_400_000).toISOString()
    const modelConflict = await findModelBookingConflict(
      supabase, branchId, bike.brand, bike.model, bikeId, nowIso, farFuture,
    )
    if (modelConflict && !overrideBookingConflict) {
      return NextResponse.json({
        error: `แปลงเป็นรายเดือนจะทำให้รุ่น ${bike.brand} ${bike.model} ไม่พอสำหรับคิวจอง ${modelConflict.booking_ref} (คุณ${modelConflict.customer_name} รับรถ ${new Date(modelConflict.start_datetime).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}) — ใช้ Fast lane เพื่อยืนยันทำต่อได้ (คิวนั้นจะยังไม่ถูกยกเลิก จะไปโผล่ในคิวมีปัญหาให้จัดการแทน)`,
        conflictBookingId: modelConflict.id,
      }, { status: 409 })
    }
    if (modelConflict) conflict = modelConflict
  }

  // ยกรูปบัตร/ลายเซ็นจากสัญญารายวันเดิมมาใช้ต่อ — ลูกค้าคนเดิม ไม่ต้องถ่าย/เซ็นซ้ำ
  const dailyPhotos = (rental.send_photos ?? {}) as Record<string, string>
  const sendPhotos = Array.isArray(dailyPhotos)
    ? dailyPhotos
    : Object.entries(dailyPhotos).filter(([, url]) => url).map(([label, url]) => ({ label, url }))

  const todayStr = new Date().toISOString().split('T')[0]

  const { data: monthlyRental, error: mErr } = await supabase
    .from('monthly_rentals')
    .insert({
      branch_id: branchId,
      bike_id: bikeId,
      customer_id: rental.customer_id,
      staff_id: staffId,
      start_date: todayStr,
      // เวลารับรถเดิมจากสัญญารายวัน (เวลาไทย) — ยกมาไว้ใช้เป็นเวลาคืนตอนสลับกลับเป็นรายวัน
      pickup_time: rental.start_datetime ? new Date(new Date(rental.start_datetime).getTime() + 7 * 3_600_000).toISOString().slice(11, 16) : null,
      payment_day: paymentDay,
      monthly_rate: monthlyRate,
      deposit_amount: keepCard ? 0 : depositAmount,
      deposit_method: keepCard ? 'id_card' : 'cash',
      status: 'active',
      send_photos: sendPhotos,
      customer_signature: rental.customer_signature ?? null,
      ...(conflict && overrideBookingConflict ? { fast_lane: true } : {}),
    })
    .select('id')
    .single()

  if (mErr || !monthlyRental) {
    return NextResponse.json({ error: mErr?.message ?? 'สร้างสัญญารายเดือนไม่สำเร็จ' }, { status: 500 })
  }

  // ปิดสัญญารายวันเดิม — ไม่แตะยอดที่เก็บไปแล้ว (rental_payments เดิมยังเป็นรายได้ตามวันที่เก็บจริง)
  const { error: closeErr } = await supabase.from('rentals').update({ status: 'converted' }).eq('id', rentalId)
  if (closeErr) console.error('[convert-to-monthly] close old rental failed:', rentalId, JSON.stringify(closeErr))

  // เซ็ตรถเป็น 'rented' ให้ตรงกับการสร้างสัญญารายเดือนใหม่ปกติ (monthly/create) — ถ้าสัญญารายวันเดิมติ๊ก "ล็อครถ"
  // ไว้ (status=locked) ต้องรีเซ็ต ไม่งั้นรถค้าง locked ทั้งที่เป็นรายเดือนแล้ว (ไปโผล่ในยอดล็อค + ข้อมูลไม่สม่ำเสมอ)
  const { error: bikeStatusErr } = await supabase.from('bikes').update({ status: 'rented' }).eq('id', bikeId)
  if (bikeStatusErr) console.error('[convert-to-monthly] bike status reset failed:', bikeId, JSON.stringify(bikeStatusErr))

  // บันทึกงวดแรกของรายเดือน (ลูกค้าโอนมาแล้วตอนขอแปลง)
  const start = new Date(todayStr)
  const offset = paymentDay < start.getDate() ? 1 : 0
  const firstDue = new Date(start)
  firstDue.setMonth(firstDue.getMonth() + offset)
  const daysInMonth = new Date(firstDue.getFullYear(), firstDue.getMonth() + 1, 0).getDate()
  firstDue.setDate(Math.min(paymentDay, daysInMonth))
  const firstDueDateStr = firstDue.toISOString().split('T')[0]

  const { error: firstPaymentErr } = await supabase.from('monthly_payments').insert({
    monthly_rental_id: monthlyRental.id,
    due_date: firstDueDateStr,
    paid_date: todayStr,
    amount: monthlyRate,
    payment_method: paymentMethod,
    status: 'paid',
  })
  if (firstPaymentErr) console.error('[convert-to-monthly] first payment insert failed:', JSON.stringify(firstPaymentErr))

  const { data: staffRow } = await supabase.from('staff').select('name').eq('id', staffId).single()
  const staffName = staffRow?.name ?? staffId

  await writeLog({
    actorType: 'staff',
    actorId: staffId,
    actorName: staffName,
    action: 'rental_converted_to_monthly',
    description: `แปลงสัญญารายวัน → รายเดือน — ลูกค้า ${customer?.name ?? '—'} (${customer?.phone ?? '—'}) — ฿${Number(monthlyRate).toLocaleString()}/เดือน` +
      (cardMode === 'cash' ? ' 🪪 เปลี่ยนมัดจำจากบัตรเป็นเงินสด (คืนบัตรลูกค้า)' : '') +
      (keepCard ? ' 🪪 ผู้จัดการยืนยันให้คงบัตรไว้เป็นมัดจำต่อ (ข้อยกเว้น)' : '') +
      (conflict && overrideBookingConflict ? ` ⚡ Fast lane ทับคิวจอง ${conflict.booking_ref}` : ''),
    metadata: {
      oldRentalId: rentalId, newMonthlyRentalId: monthlyRental.id, bikeId, monthlyRate, depositAmount: keepCard ? 0 : depositAmount,
      ...(cardMode ? { cardAction: cardMode } : {}),
      fastLaneOverBookingId: conflict && overrideBookingConflict ? conflict.id : null,
    },
  })

  return NextResponse.json({
    success: true,
    monthlyRentalId: monthlyRental.id,
    fastLaneConflictId: conflict && overrideBookingConflict ? conflict.id : null,
  })
}
