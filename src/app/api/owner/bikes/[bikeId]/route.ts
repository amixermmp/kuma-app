import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { writeLog } from '@/lib/log'
import { recalcNeverDoneRoutines } from '@/lib/routines'
import { getBranchModelPricing } from '@/lib/bikeCatalog'
import { syncMonthlyRentalRate } from '@/lib/monthlyRate'

export async function PUT(request: Request, { params }: { params: Promise<{ bikeId: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { bikeId } = await params
  const body = await request.json()

  // Whitelist allowed fields
  const allowed = ['license_plate', 'brand', 'model', 'year', 'color', 'daily_rate', 'monthly_rate', 'deposit_amount', 'odometer', 'notes', 'status', 'branch_id', 'photo_url', 'lessor_profile_id']
  const update: Record<string, unknown> = {}
  for (const key of allowed) {
    if (key in body) update[key] = body[key]
  }

  if (Object.keys(update).length === 0) {
    return NextResponse.json({ error: 'ไม่มีข้อมูลให้อัพเดท' }, { status: 400 })
  }

  const admin = createAdminClient()

  // กันปลดสถานะ "ซ่อม" ตรงๆ ทั้งที่ใบซ่อมยังเปิดค้าง — ต้องปิดงานผ่าน "ซ่อมเสร็จ" (บันทึกค่าซ่อม/ไมล์) เท่านั้น
  // (ฟอร์มแก้ข้อมูลรถไม่ได้ส่ง status มา — กันไว้เผื่อยิง API ตรง/มีปุ่มสถานะในอนาคต ไม่ให้ใบซ่อมหลุดค้างแบบ bikes.status ไม่ตรงกับใบซ่อม)
  if ('status' in update && update.status !== 'repair') {
    const { data: curBike } = await admin.from('bikes').select('status').eq('id', bikeId).single()
    if (curBike?.status === 'repair') {
      const { data: openRepair } = await admin.from('repairs').select('id').eq('bike_id', bikeId).eq('status', 'in_progress').maybeSingle()
      if (openRepair) {
        return NextResponse.json({ error: 'รถคันนี้มีใบซ่อมเปิดค้างอยู่ — กด "ซ่อมเสร็จ" เพื่อปิดงานก่อน ถึงจะเปลี่ยนสถานะได้' }, { status: 409 })
      }
    }
  }

  // ย้ายสาขารถที่ยังติดซ่อมค้างอยู่ — ย้ายใบซ่อมที่เปิดค้างตามไปสาขาใหม่ด้วย (กันใบซ่อมค้างมองไม่เห็นที่สาขาไหนเลย)
  // สถานะ "ซ่อม" คงไว้ตามเดิม — ย้ายสาขา = เปลี่ยนที่อยู่รถ ไม่ใช่ซ่อมเสร็จ ต้องกด "ซ่อมเสร็จ" (บันทึกค่าซ่อม/ไมล์) ถึงจะปล่อยเช่าได้
  // (เดิมปลดเป็น available อัตโนมัติ ทำให้รถติดซ่อมหลุดไปปล่อยเช่าทั้งที่ใบซ่อมยังเปิดค้าง)
  let movedRepairId: string | null = null
  if ('branch_id' in update) {
    const { data: prevBike } = await admin.from('bikes').select('branch_id, status').eq('id', bikeId).single()
    if (prevBike && prevBike.branch_id !== update.branch_id && prevBike.status === 'repair') {
      const { data: openRepair } = await admin.from('repairs').select('id').eq('bike_id', bikeId).eq('status', 'in_progress').maybeSingle()
      if (openRepair) {
        await admin.from('repairs').update({ branch_id: update.branch_id }).eq('id', openRepair.id)
        movedRepairId = openRepair.id
      }
    }
  }

  const { error } = await admin.from('bikes').update(update).eq('id', bikeId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  if ('odometer' in update) {
    await recalcNeverDoneRoutines(admin, bikeId, Number(update.odometer) || 0)
  }

  // ราคาเปลี่ยน (override เองหรือกลับไปตามมาตรฐาน) — sync ไปสัญญารายเดือนที่เช่าอยู่ตอนนี้ทันที
  // ราคาเป็นเรื่องที่โอนเนอร์ตัดสินใจ ไม่ต้องให้พนักงานยืนยันอีกชั้น (มีล็อกกันย้อนหลังงวดที่ครบกำหนดจ่ายไปแล้ว)
  if ('monthly_rate' in update || 'daily_rate' in update) {
    const { data: freshBike } = await admin.from('bikes').select('branch_id, brand, model, monthly_rate').eq('id', bikeId).single()
    if (freshBike) {
      const standard = await getBranchModelPricing(admin, freshBike.branch_id, freshBike.brand, freshBike.model)
      const resolvedMonthly = freshBike.monthly_rate ?? standard.monthlyRate
      if (resolvedMonthly != null) await syncMonthlyRentalRate(admin, bikeId, resolvedMonthly)
    }
  }

  const { data: bike } = await admin.from('bikes').select('license_plate').eq('id', bikeId).single()
  await writeLog({
    actorType: 'owner',
    actorId: user.id,
    actorName: user.email ?? 'Owner',
    action: 'bike_updated',
    description: `แก้ไขข้อมูลรถ ${bike?.license_plate ?? bikeId} — ${Object.keys(update).join(', ')}`
      + (movedRepairId ? ' (ย้ายใบซ่อมค้างไปสาขาใหม่ด้วย — สถานะซ่อมคงเดิม)' : ''),
    metadata: { bikeId, changed: update, movedRepairId },
  })

  return NextResponse.json({ success: true })
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ bikeId: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { bikeId } = await params
  const admin = createAdminClient()

  // Block deletion if bike has active rentals
  const { data: active } = await admin
    .from('rentals')
    .select('id')
    .eq('bike_id', bikeId)
    .in('status', ['active', 'extended'])
    .maybeSingle()

  if (active) {
    return NextResponse.json({ error: 'ไม่สามารถลบรถที่มีการเช่าอยู่' }, { status: 400 })
  }

  // ดึงข้อมูลรถก่อนลบ — ใช้ทั้งเก็บ log และ snapshot ทะเบียน/รุ่นไว้ในสัญญาเช่าเก่า
  const { data: bike } = await admin
    .from('bikes')
    .select('license_plate, brand, model')
    .eq('id', bikeId)
    .single()
  const bikeSnapshot = bike ? `${bike.brand} ${bike.model} (${bike.license_plate})` : null

  // ตัดขาดรถออกจากสัญญาเช่า/ใบเสร็จเก่า แทนการลบทิ้ง — ยอดรายได้ที่เก็บไปแล้วต้องไม่หายไปจากรายงานย้อนหลัง
  // (เดิมลบ rentals/monthly_rentals ทิ้งทั้งคู่กับ rental_payments/monthly_payments ที่ผูกอยู่ กระทบยอดรายได้เก่าโดยไม่ตั้งใจ)
  const detachResults = await Promise.all([
    admin.from('rentals').update({ bike_id: null, deleted_bike_info: bikeSnapshot }).eq('bike_id', bikeId),
    admin.from('monthly_rentals').update({ bike_id: null, deleted_bike_info: bikeSnapshot }).eq('bike_id', bikeId),
  ])
  const detachErr = detachResults.find(r => r.error)
  if (detachErr) {
    console.error('[owner/bikes] detach rentals from bike failed:', bikeId, JSON.stringify(detachErr.error))
    return NextResponse.json({ error: 'ตัดขาดสัญญาเช่าเก่าไม่สำเร็จ — ยกเลิกการลบรถ ลองใหม่อีกครั้ง' }, { status: 500 })
  }

  // ส่วนที่เหลือ (เอกสารรถ/คิวจอง/งานซ่อม/รูทีน) ไม่ใช่ข้อมูลรายได้ ลบทิ้งได้ตรงๆ ไม่กระทบรายงานการเงิน
  const cascadeResults = await Promise.all([
    admin.from('bike_documents').delete().eq('bike_id', bikeId),
    admin.from('bookings').delete().eq('bike_id', bikeId),
    admin.from('repairs').delete().eq('bike_id', bikeId),
    admin.from('bike_routines').delete().eq('bike_id', bikeId),
  ])
  const cascadeErr = cascadeResults.find(r => r.error)
  if (cascadeErr) {
    console.error('[owner/bikes] cascade delete failed:', bikeId, JSON.stringify(cascadeErr.error))
    return NextResponse.json({ error: 'ลบข้อมูลที่เกี่ยวข้องไม่สำเร็จ — ยกเลิกการลบรถ ลองใหม่อีกครั้ง' }, { status: 500 })
  }

  const { error } = await admin.from('bikes').delete().eq('id', bikeId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  await writeLog({
    actorType: 'owner',
    actorId: user.id,
    actorName: user.email ?? 'Owner',
    action: 'bike_deleted',
    description: `ลบรถ ${bike?.license_plate ?? bikeId} (${bike?.brand ?? ''} ${bike?.model ?? ''}) ออกจากระบบถาวร`,
    metadata: { bikeId, license_plate: bike?.license_plate },
  })

  return NextResponse.json({ success: true })
}
