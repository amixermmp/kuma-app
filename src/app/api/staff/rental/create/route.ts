import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createAdminClient } from '@/lib/supabase/admin'
import { writeLog } from '@/lib/log'
import { getStaffOwnBranchId } from '@/lib/staffBranch'
import { hasOpenContract } from '@/lib/availability'
import { findModelBookingConflict } from '@/lib/bookingConflicts'
import { recalcNeverDoneRoutines } from '@/lib/routines'
import { checkBlacklist } from '@/lib/blacklist'
import { isRealPhone, isThaiIdNumber } from '@/lib/customer'
import { queueMarketingPhoto } from '@/lib/marketingPhotos'

export async function POST(request: NextRequest) {
  const cookieStore = await cookies()
  const staffId = cookieStore.get('kuma_staff_id')?.value
  if (!staffId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const BRANCH_ID = await getStaffOwnBranchId(staffId)
  const body = await request.json()
  const {
    bikeId, customer, startDatetime, endDatetime,
    dailyRate, totalDays, totalAmount, depositAmount, depositMethod, isForeignNoPhone,
    discount, paymentMethod, fuelFull, odometer, photos, signature, lockBike,
    excludeBookingId, overrideBookingConflict,
    slipCustomerName, slipNameMismatchConfirmed,
    returnType, returnAddress, returnFee,
    sendType, sendAddress, sendFee,
  } = body

  if (!bikeId || !customer?.name || (!isForeignNoPhone && !customer?.phone) || !startDatetime || !endDatetime) {
    return NextResponse.json({ error: 'ข้อมูลไม่ครบ' }, { status: 400 })
  }
  if (!customer?.idCardNumber) {
    return NextResponse.json({ error: 'กรุณากรอกเลขบัตรประชาชน/พาสปอร์ต' }, { status: 400 })
  }
  // นโยบายร้าน: บัตรไทยต้องโอนเงินเท่านั้น จ่ายเงินสดได้เฉพาะต่างชาติ (พาสปอร์ต) — เช็คซ้ำฝั่งเซิร์ฟเวอร์
  if (paymentMethod === 'cash' && isThaiIdNumber(customer.idCardNumber)) {
    return NextResponse.json({ error: 'บัตรประชาชนไทย — จ่ายเงินสดไม่ได้ ต้องโอนเงินเท่านั้น' }, { status: 400 })
  }

  // หลักฐานที่พักไม่บังคับอีกต่อไป — ถ้าลูกค้าไม่มีจะเก็บมัดจำ 500 แทน แต่ถ้าแนบมาต้องมีรูปจริง
  const REQUIRED_PHOTO_LABELS: Record<string, string> = {
    id_card: 'รูปบัตรประชาชน/พาสปอร์ต', selfie: 'รูปคู่บัตรประชาชน',
    with_bike: 'รูปคู่รถ', payment: 'หลักฐานการชำระเงิน',
  }
  const missingPhotos = Object.keys(REQUIRED_PHOTO_LABELS).filter(k => !photos?.[k])
  if (missingPhotos.length > 0) {
    return NextResponse.json({ error: `กรุณาแนบ${missingPhotos.map(k => REQUIRED_PHOTO_LABELS[k]).join(', ')}` }, { status: 400 })
  }
  // มีส่วนลด (ราคานักศึกษา) ต้องแนบรูปบัตรนิสิต/นักศึกษาด้วยเสมอ — เช็คซ้ำฝั่งเซิร์ฟเวอร์ ไม่พึ่งแค่หน้าเว็บ
  if ((discount ?? 0) > 0 && !photos?.student_id_card) {
    return NextResponse.json({ error: 'ใช้สิทธิราคานักศึกษา — กรุณาแนบรูปบัตรนิสิต/นักศึกษาด้วย' }, { status: 400 })
  }
  // วางบัตรแทนมัดจำใช้ได้แค่เช่าสั้น (<7 วัน) — เช็คซ้ำฝั่งเซิร์ฟเวอร์ ไม่พึ่งแค่ปุ่ม disabled หน้าเว็บ
  if (depositMethod === 'id_card' && Number(totalDays) >= 7) {
    return NextResponse.json({ error: 'เช่า 7 วันขึ้นไป วางบัตรแทนมัดจำไม่ได้ ต้องเก็บเป็นเงินสด/โอน' }, { status: 400 })
  }

  const supabase = createAdminClient()

  // Guard: กันสัญญาซ้อน — รถที่ยังมีสัญญาค้าง (ยังไม่กดจบ) ห้ามส่งซ้ำ
  if (await hasOpenContract(supabase, bikeId)) {
    return NextResponse.json({ error: 'รถคันนี้ยังมีสัญญาค้างอยู่ (ยังไม่ได้กดจบสัญญา) — ปิดสัญญาเดิมก่อนจึงจะส่งรถได้' }, { status: 409 })
  }

  // Guard: กันส่งรถทับลูกค้าที่กำลังจองออนไลน์คันนี้อยู่ (hold ยังไม่หมดอายุ + ช่วงเวลาทับ) — Fast lane ข้ามได้
  if (!overrideBookingConflict) {
    const { data: activeHold } = await supabase
      .from('booking_holds')
      .select('id')
      .eq('bike_id', bikeId)
      .gt('expires_at', new Date().toISOString())
      .lt('start_datetime', new Date(endDatetime).toISOString())
      .gt('end_datetime', new Date(startDatetime).toISOString())
      .limit(1).maybeSingle()
    if (activeHold) {
      return NextResponse.json({ error: 'รถคันนี้มีลูกค้ากำลังจองออนไลน์อยู่ (ล็อกไว้ชั่วคราว) — รอสักครู่ หรือใช้ Fast lane เพื่อยืนยันทำต่อ' }, { status: 409 })
    }
  }

  // กันส่งรถทับคิวจองของลูกค้าคนอื่นแบบไม่รู้ตัว (ไม่นับคิวที่กำลังจะปิดจากการส่งรถครั้งนี้เอง)
  let conflictQuery = supabase
    .from('bookings')
    .select('id, booking_ref, customer_name, start_datetime')
    .eq('bike_id', bikeId)
    .eq('status', 'confirmed')
    .lt('start_datetime', new Date(endDatetime).toISOString())
    .gt('end_datetime', new Date(startDatetime).toISOString())
  if (excludeBookingId) conflictQuery = conflictQuery.neq('id', excludeBookingId)
  const { data: conflictBookings } = await conflictQuery
  let conflict = (conflictBookings ?? [])[0]
  if (conflict && !overrideBookingConflict) {
    return NextResponse.json({
      error: `ส่งรถนี้จะไปชนคิวจอง ${conflict.booking_ref} (คุณ${conflict.customer_name} รับรถ ${new Date(conflict.start_datetime).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}) — ใช้ Fast lane เพื่อยืนยันทำต่อได้ (คิวนั้นจะยังไม่ถูกยกเลิก จะไปโผล่ในคิวมีปัญหาให้จัดการแทน)`,
      conflictBookingId: conflict.id,
    }, { status: 409 })
  }

  // กันเอารถคันนี้ไปแล้วทำให้คิวจองแบบ "ระบุแค่รุ่น ไม่เจาะจงคัน" ของรุ่นเดียวกันขาดรถแบบไม่รู้ตัว
  // (เดิมเช็คแค่ชนคิวที่เจาะจงคันนี้ตรงๆ เท่านั้น ไม่เคยเช็คผลกระทบต่อคิวจองแบบรุ่น)
  if (!conflict) {
    const { data: bikeRow } = await supabase.from('bikes').select('brand, model').eq('id', bikeId).single()
    if (bikeRow) {
      const modelConflict = await findModelBookingConflict(
        supabase, BRANCH_ID, bikeRow.brand, bikeRow.model, bikeId, startDatetime, endDatetime,
      )
      if (modelConflict && !overrideBookingConflict) {
        return NextResponse.json({
          error: `เอารถคันนี้ไปจะทำให้รุ่น ${bikeRow.brand} ${bikeRow.model} ไม่พอสำหรับคิวจอง ${modelConflict.booking_ref} (คุณ${modelConflict.customer_name} รับรถ ${new Date(modelConflict.start_datetime).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}) — ใช้ Fast lane เพื่อยืนยันทำต่อได้ (คิวนั้นจะยังไม่ถูกยกเลิก จะไปโผล่ในคิวมีปัญหาให้จัดการแทน)`,
          conflictBookingId: modelConflict.id,
        }, { status: 409 })
      }
      if (modelConflict) conflict = modelConflict
    }
  }

  // กันชั้นสุดท้าย — คนติดบัญชีดำของร้าน ทำสัญญาไม่ได้ (เช็คทั้งชื่อ/เบอร์/เลขบัตร กันเคสเปลี่ยนชื่อ)
  const blHit = await checkBlacklist(supabase, { name: customer.name, phone: customer.phone, idCardNumber: customer.idCardNumber })
  if (blHit) {
    return NextResponse.json({
      error: `⛔ ${blHit.name} ติดบัญชีแบล็คลิสต์ของร้าน ไม่สามารถเช่าได้${blHit.reason ? ` (${blHit.reason})` : ''}`,
    }, { status: 403 })
  }

  // Find or create customer — match ด้วยเบอร์โทรเฉพาะเบอร์ที่ดูจริง (>= 9 หลัก) เท่านั้น กันลูกค้าที่ไม่มี
  // เบอร์จริงพิมพ์ "," หรือ "-" ผ่าน required field เฉยๆ แล้วไปจับคู่ทับลูกค้าคนอื่นที่ทำแบบเดียวกัน
  let customerId: string
  const { data: existing } = isRealPhone(customer.phone)
    ? await supabase
        .from('customers')
        .select('id')
        .eq('phone', customer.phone)
        .eq('branch_id', BRANCH_ID)
        .maybeSingle()
    : { data: null }

  if (existing) {
    customerId = existing.id
    await supabase
      .from('customers')
      .update({ name: customer.name, workplace: customer.hotel || null, id_card_number: customer.idCardNumber, alt_contact: customer.altContact || null })
      .eq('id', customerId)
  } else {
    const { data: newCust, error: custErr } = await supabase
      .from('customers')
      .insert({ branch_id: BRANCH_ID, name: customer.name, phone: customer.phone || null, workplace: customer.hotel || null, id_card_number: customer.idCardNumber, alt_contact: customer.altContact || null })
      .select('id')
      .single()
    if (custErr || !newCust) return NextResponse.json({ error: 'สร้างข้อมูลลูกค้าไม่สำเร็จ' }, { status: 500 })
    customerId = newCust.id
  }

  // Create rental
  const { data: rental, error: rentalErr } = await supabase
    .from('rentals')
    .insert({
      branch_id: BRANCH_ID,
      bike_id: bikeId,
      customer_id: customerId,
      staff_id: staffId,
      start_datetime: new Date(startDatetime).toISOString(),
      expected_end_datetime: new Date(endDatetime).toISOString(),
      daily_rate: dailyRate,
      total_days: totalDays,
      total_amount: totalAmount,
      deposit_amount: depositAmount || 0,
      deposit_method: depositMethod === 'id_card' ? 'id_card' : 'cash',
      discount: discount || 0,
      payment_method: paymentMethod,
      paid_amount: totalAmount,
      status: 'active',
      notes: `น้ำมัน ${fuelFull ? 'เต็ม' : 'ไม่เต็ม'} • ไมล์ ${odometer}`,
      send_odometer: parseInt(odometer) || 0,
      send_fuel_full: fuelFull ?? true,
      send_photos: photos ?? {},
      customer_signature: signature ?? null,
      return_type: returnType ?? null,
      return_address: returnType === 'offsite' ? (returnAddress || null) : null,
      return_fee: returnType === 'offsite' ? (returnFee || 0) : 0,
      send_type: sendType ?? null,
      send_address: sendType === 'offsite' ? (sendAddress || null) : null,
      send_fee: sendType === 'offsite' ? (sendFee || 0) : 0,
    })
    .select('id')
    .single()

  if (rentalErr || !rental) {
    return NextResponse.json({ error: 'บันทึกการเช่าไม่สำเร็จ' }, { status: 500 })
  }

  // คัดลอกรูปคู่รถเข้าคิวโปรโมท (best-effort ไม่ block การส่งรถ)
  // ติดป้ายสาขาตามที่รถอยู่ตอนส่งรถ (ไม่ใช่สาขาประจำของพนักงาน) — รูปจะอยู่กับสถานที่ที่ถ่ายจริง และไม่ย้ายตามเมื่อรถถูกย้ายสาขาทีหลัง
  const { data: bikeNow } = await supabase.from('bikes').select('branch_id').eq('id', bikeId).single()
  await queueMarketingPhoto(supabase, bikeNow?.branch_id ?? BRANCH_ID, rental.id, 'daily', photos?.with_bike)

  // ลงสมุดรายรับ — ค่าเช่า + ค่าบริการนอกสถานที่ (ต้นทาง/ปลายทางที่ยืนยันแล้ว) เก็บตอนส่งรถทั้งหมด (best-effort ไม่ block การส่งรถ)
  const confirmedSendFee = sendType === 'offsite' ? (Number(sendFee) || 0) : 0
  const confirmedReturnFee = returnType === 'offsite' ? (Number(returnFee) || 0) : 0
  const { data: payment, error: paymentErr } = await supabase.from('rental_payments').insert({
    rental_id: rental.id,
    branch_id: BRANCH_ID,
    staff_id: staffId,
    kind: 'rental',
    amount: (totalAmount ?? 0) + confirmedSendFee + confirmedReturnFee,
    paid_at: new Date(startDatetime).toISOString(),
  }).select('id').single()
  if (paymentErr) console.error('[rental/create] rental payment insert failed:', rental.id, JSON.stringify(paymentErr))

  // ปิดคิวจองที่กำลังเติมเต็มด้วยสัญญานี้ (ถ้ามาจากการจอง) — คิวจองอื่นที่ชนช่วงเวลานี้ (ถ้ามี — ต้องผ่าน
  // Fast lane override มาแล้วเท่านั้นถึงมาถึงจุดนี้ได้) จะไม่ถูกยกเลิก ปล่อยให้ยัง confirmed อยู่
  // ระบบคิวมีปัญหาจะจับได้เองว่าชนกับสัญญานี้ ให้ staff ไปจัดการต่อ (โทร/หารถแทน) แทนที่จะหายไปเงียบๆ
  if (excludeBookingId) {
    await supabase.from('bookings').update({ status: 'completed' }).eq('id', excludeBookingId).eq('status', 'confirmed')
  }
  if (conflict && overrideBookingConflict) {
    await supabase.from('rentals').update({ fast_lane: true }).eq('id', rental.id)
  }

  // Update bike status + odometer
  const newOdometer = parseInt(odometer) || 0
  const { error: bikeErr } = await supabase
    .from('bikes')
    .update({ status: lockBike ? 'locked' : 'rented', odometer: newOdometer })
    .eq('id', bikeId)

  if (bikeErr) {
    console.error('[rental/create] bike update error:', JSON.stringify(bikeErr))
  }

  // Recalculate next_due_km for never-done routines (prevents false alerts
  // when a bike is first sent with a high odometer value)
  await recalcNeverDoneRoutines(supabase, bikeId, newOdometer)

  // Lookup staff name for log
  const { data: staffRow } = await supabase.from('staff').select('name').eq('id', staffId).single()
  const staffName = staffRow?.name ?? staffId

  await writeLog({
    actorType: 'staff',
    actorId: staffId,
    actorName: staffName,
    action: 'rental_created',
    description: `ส่งรถให้ลูกค้า ${customer.name} (${customer.phone}) — ฿${totalAmount?.toLocaleString() ?? 0} / ${totalDays} วัน` +
      (conflict && overrideBookingConflict ? ` ⚡ Fast lane ทับคิวจอง ${conflict.booking_ref}` : '') +
      (slipNameMismatchConfirmed ? ` ⚡ ยืนยันชื่อสลิปไม่ตรงบัตร — บัตร "${customer.name}" ผู้โอน "${slipCustomerName}"` : ''),
    metadata: {
      rentalId: rental.id, bikeId, customerId, totalAmount, totalDays,
      fastLaneOverBookingId: conflict && overrideBookingConflict ? conflict.id : null,
      slipNameMismatch: slipNameMismatchConfirmed ? { idName: customer.name, slipName: slipCustomerName } : null,
    },
  })

  return NextResponse.json({ success: true, rentalId: rental.id, paymentId: payment?.id ?? null })
}
