import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { findModelBookingConflict } from '@/lib/bookingConflicts'
import { getPromoPayDays, resolveSingleBikeRate } from '@/lib/bikeCatalog'
import { parseFestivalPeriods } from '@/lib/festival'
import { getEngineOilDue } from '@/lib/engineOilReminder'
import SendCarForm from './SendCarForm'

export const dynamic = 'force-dynamic'

export default async function SendCarPage({
  params,
  searchParams,
}: {
  params: { bikeId: string }
  searchParams: { bookingId?: string; from?: string; to?: string }
}) {
  const cookieStore = await cookies()
  const staffId = cookieStore.get('kuma_staff_id')?.value
  if (!staffId) redirect('/staff/login')

  const supabase = createAdminClient()

  const [{ data: bike }, { data: promotions }] = await Promise.all([
    supabase
      .from('bikes')
      .select('id, license_plate, brand, model, branch_id, daily_rate, monthly_rate, deposit_amount, odometer')
      .eq('id', params.bikeId)
      .single(),
    supabase
      .from('promotions')
      .select('id, code, description, discount_type, discount_value, branch_ids, eligible_models, is_student_promo')
      .eq('is_active', true)
      .order('created_at', { ascending: true }),
  ])

  if (!bike) redirect('/staff/home')

  const resolvedBike = await resolveSingleBikeRate(supabase, bike)

  const { data: branchQr } = await supabase
    .from('branch_settings')
    .select('payment_qr_daily_url, payment_qr_monthly_url, line_qr_url, line_id, whatsapp_qr_url, whatsapp_number, student_promo_university, contact_phone, receipt_phone, document_theme, festival_periods')
    .eq('branch_id', bike.branch_id)
    .maybeSingle()

  // งานค้างทำสัญญาที่เซฟไว้ฝั่ง server (กู้ข้ามเครื่อง/ทำต่อจากคนอื่น) — เอาเฉพาะที่ยังไม่หมดอายุ (นิ่ง < 10 นาที)
  const { data: draftRow } = await supabase
    .from('contract_drafts')
    .select('payload, booking_id, last_active_at')
    .eq('bike_id', params.bikeId)
    .gt('last_active_at', new Date(Date.now() - 10 * 60 * 1000).toISOString())
    .maybeSingle()
  const serverDraft = draftRow?.payload ?? null

  // Pre-fill from booking if coming from assign flow — หรือจากงานค้างที่เคยผูกคิวจองไว้ (ทำต่อจะได้ยังปิดคิวถูก)
  const effectiveBookingId = searchParams.bookingId ?? draftRow?.booking_id ?? null
  let booking = null
  if (effectiveBookingId) {
    const { data } = await supabase
      .from('bookings')
      .select('id, customer_name, customer_phone, customer_hotel, start_datetime, end_datetime, total_days, daily_rate, notes, original_requested_brand, original_requested_model, reassign_reason')
      .eq('id', effectiveBookingId)
      .eq('status', 'confirmed')
      .single()
    booking = data ?? null
  }

  // คิวจองถัดไปของรถคันนี้ (ไม่รวมคิวที่กำลังจะส่งให้ในรอบนี้เอง) — เอาไว้เตือนตอนตั้งเวลาคืน
  let upcomingBookingsQuery = supabase
    .from('bookings')
    .select('id, booking_ref, customer_name, start_datetime')
    .eq('bike_id', params.bikeId)
    .eq('status', 'confirmed')
    .gt('start_datetime', new Date().toISOString())
    .order('start_datetime', { ascending: true })
  if (booking?.id) upcomingBookingsQuery = upcomingBookingsQuery.neq('id', booking.id)

  // คิวจองแบบ "ระบุแค่รุ่น" (bike_id ยังว่าง) ของรุ่น/สาขาเดียวกัน ก็ต้องเผื่อเป็นเพดานคืนรถด้วย —
  // เดิมเช็คแค่คิวที่ปักคันนี้ตรงๆ ทำให้ลากคืนรถเลยจุดที่คิวแบบรุ่นต้องการรถได้แบบไม่มีคำเตือนล่วงหน้า
  // จนกดบันทึกถึงจะโดนเตือน Fast lane ทีเดียว — พนักงานเผื่อเวลาให้ลูกค้าไม่ถูกตั้งแต่ต้น
  let modelBookingsQuery = supabase
    .from('bookings')
    .select('id, booking_ref, customer_name, start_datetime')
    .is('bike_id', null)
    .eq('branch_id', bike.branch_id)
    .eq('requested_brand', bike.brand)
    .eq('requested_model', bike.model)
    .eq('status', 'confirmed')
    .gt('start_datetime', new Date().toISOString())
    .order('start_datetime', { ascending: true })
  if (booking?.id) modelBookingsQuery = modelBookingsQuery.neq('id', booking.id)

  const [{ data: upcomingBookings }, { data: modelBookings }] = await Promise.all([
    upcomingBookingsQuery,
    modelBookingsQuery,
  ])

  // คิวแบบระบุแค่รุ่นไม่ได้แปลว่าต้องได้ "คันนี้" เป๊ะๆ เสมอ — ถ้ารุ่นนี้มีหลายคัน คันอื่นอาจว่างพอรับคิวนั้น
  // แทนได้อยู่แล้ว เอาตัวแรกมาเป็นเพดานตรงๆ (ไม่มองรถคันอื่นในรุ่นเดียวกันเลย) ทำให้เพดานโชว์ต่ำเกินจริง
  // เช็คจริงทีละคิว (จำลองจัดสรรแบบเดียวกับคิวมีปัญหา) หาคิวแรกที่ "คันนี้" ขาดไม่ได้จริงๆ เท่านั้น
  let bindingModelBooking: { id: string; booking_ref: string; customer_name: string; start_datetime: string } | null = null
  if (modelBookings && modelBookings.length > 0) {
    const sendFromIso = new Date().toISOString()
    for (const mb of modelBookings) {
      const conflict = await findModelBookingConflict(
        supabase, bike.branch_id, bike.brand, bike.model, bike.id, sendFromIso, mb.start_datetime,
      )
      if (conflict) { bindingModelBooking = conflict; break }
    }
  }

  const allUpcomingBookings = [...(upcomingBookings ?? []), ...(bindingModelBooking ? [bindingModelBooking] : [])]
    .sort((a, b) => new Date(a.start_datetime).getTime() - new Date(b.start_datetime).getTime())

  const promoPayDays = await getPromoPayDays(supabase, bike.brand, bike.model, bike.branch_id)

  // เลขไมล์ครบรอบน้ำมันเครื่อง — สำหรับบรรทัดเตือนในข้อความสรุป (เช่ายาว)
  const engineOil = await getEngineOilDue(supabase, bike.id)

  return (
    <SendCarForm
      bike={resolvedBike}
      engineDueKm={engineOil.dueKm}
      engineIntervalKm={engineOil.intervalKm}
      staffId={staffId}
      promotions={promotions ?? []}
      prefillBooking={booking}
      serverDraft={serverDraft}
      prefillFrom={searchParams.from}
      prefillTo={searchParams.to}
      upcomingBookings={allUpcomingBookings}
      promoPayDays={promoPayDays}
      festivalPeriods={parseFestivalPeriods(branchQr?.festival_periods)}
      qrDailyUrl={branchQr?.payment_qr_daily_url ?? null}
      qrMonthlyUrl={branchQr?.payment_qr_monthly_url ?? null}
      lineQrUrl={branchQr?.line_qr_url ?? null}
      lineId={branchQr?.line_id ?? null}
      whatsappQrUrl={branchQr?.whatsapp_qr_url ?? null}
      whatsappNumber={branchQr?.whatsapp_number ?? null}
      studentPromoUniversity={branchQr?.student_promo_university ?? null}
      contactPhone={branchQr?.contact_phone || branchQr?.receipt_phone || null}
      documentTheme={branchQr?.document_theme === 'zame' ? 'zame' : 'kuma'}
    />
  )
}
