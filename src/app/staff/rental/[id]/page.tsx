import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createAdminClient } from '@/lib/supabase/admin'
import { buildContractSummary, bangkokTodayLocal } from '@/lib/contractSummary'
import { getEngineOilDue } from '@/lib/engineOilReminder'
import { utcToBangkokLocal } from '@/lib/time'
import CopyBlock from '@/components/staff/CopyBlock'
import ContractPublicView from '@/app/contract/[rentalId]/ContractPublicView'

export const dynamic = 'force-dynamic'

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: 'numeric' })
const fmtDateTime = (iso: string) => new Date(iso).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

// หน้ารวม "รายละเอียดการเช่า" — เปิดจากเมนูรถตอนรถกำลังถูกเช่า
// รวม: สรุปการเช่า + ข้อความคัดลอก + ใบเสร็จ (รายการ) + สัญญา (ฝังเต็ม ไม่มีปุ่มปริ้น) — ใช้ได้ทั้งรายวัน/รายเดือน
export default async function RentalDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const staffId = (await cookies()).get('kuma_staff_id')?.value
  if (!staffId) redirect('/staff/login')

  const { id } = await params
  const supabase = createAdminClient()

  const bikeSelect = 'bikes(id, license_plate, brand, model, color, odometer, lessor_profiles(name, id_card_number, signature_data))'
  const custSelect = 'customers(name, phone, workplace)'

  // ลองรายวันก่อน ไม่เจอค่อยรายเดือน (UUID ต่างตารางไม่ชนกัน)
  const { data: daily } = await supabase.from('rentals')
    .select(`id, branch_id, bike_id, status, start_datetime, expected_end_datetime, total_days, daily_rate, total_amount, deposit_amount, deposit_method, payment_method, notes, customer_signature, send_fuel_full, return_type, return_address, return_fee, ${bikeSelect}, ${custSelect}`)
    .eq('id', id).maybeSingle()

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let monthly: any = null
  if (!daily) {
    const { data } = await supabase.from('monthly_rentals')
      .select(`id, branch_id, bike_id, status, start_date, pickup_time, payment_day, monthly_rate, deposit_amount, deposit_method, customer_signature, ${bikeSelect}, ${custSelect}`)
      .eq('id', id).maybeSingle()
    monthly = data
  }

  if (!daily && !monthly) redirect('/staff/home')

  const type: 'daily' | 'monthly' = daily ? 'daily' : 'monthly'
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const r: any = daily ?? monthly
  const bike = Array.isArray(r.bikes) ? r.bikes[0] : r.bikes
  const customer = Array.isArray(r.customers) ? r.customers[0] : r.customers

  const [{ data: branch }, { data: bset }, { data: shop }] = await Promise.all([
    supabase.from('branches').select('name').eq('id', r.branch_id).maybeSingle(),
    supabase.from('branch_settings').select('receipt_shop_name, receipt_address, receipt_phone, receipt_logo_url, document_theme, contact_phone').eq('branch_id', r.branch_id).maybeSingle(),
    supabase.from('shop_settings').select('shop_name, address, phone').limit(1).maybeSingle(),
  ])
  const theme: 'kuma' | 'zame' = bset?.document_theme === 'zame' ? 'zame' : 'kuma'
  const resolvedShop = {
    shop_name: bset?.receipt_shop_name || shop?.shop_name,
    address: bset?.receipt_address || shop?.address,
    phone: bset?.receipt_phone || shop?.phone,
    logo_url: bset?.receipt_logo_url || null,
  }

  // ข้อความสรุปให้ลูกค้า (ตัวเดียวกับหน้าสัญญา/สำเร็จ)
  const oil = bike?.id ? await getEngineOilDue(supabase, bike.id) : { dueKm: null, intervalKm: null }
  const summaryText = buildContractSummary({
    theme, type,
    brand: bike?.brand ?? '', model: bike?.model ?? '', plate: bike?.license_plate ?? '',
    startLocal: type === 'daily' ? utcToBangkokLocal(r.start_datetime) : `${r.start_date}${r.pickup_time ? `T${String(r.pickup_time).slice(0, 5)}` : ''}`,
    endLocal: type === 'daily' ? utcToBangkokLocal(r.expected_end_datetime) : null,
    paymentDay: type === 'monthly' ? r.payment_day : null,
    fuelFull: type === 'daily' ? r.send_fuel_full !== false : true,
    depositAmount: Number(r.deposit_amount ?? 0),
    depositMethod: r.deposit_method === 'id_card' ? 'id_card' : 'cash',
    returnType: type === 'daily' ? r.return_type : null,
    returnAddress: type === 'daily' ? r.return_address : null,
    returnFee: type === 'daily' ? Number(r.return_fee ?? 0) : null,
    emergencyPhone: bset?.contact_phone || bset?.receipt_phone || null,
    todayLocal: bangkokTodayLocal(),
    rentalDays: type === 'daily' ? (r.total_days ?? null) : null,
    odometerNow: bike?.odometer ?? null,
    engineDueKm: oil.dueKm,
    engineIntervalKm: oil.intervalKm,
  })

  // รูปสัญญา (ฝังเต็มด้วย ContractPublicView — ไม่มี nav/ปุ่มปริ้นในตัว) — รายเดือนปรับรูปให้เข้ากับคอมโพเนนต์
  const contractRental = type === 'daily' ? r : {
    ...r,
    start_datetime: r.start_date + 'T00:00:00+07:00',
    expected_end_datetime: null,
    daily_rate: r.monthly_rate,
    total_amount: r.monthly_rate,
    notes: `รายเดือน ชำระทุกวันที่ ${r.payment_day} ของเดือน`,
  }

  // ใบเสร็จ — รายวัน: ทุกครั้งที่จ่าย (รับรถ/ต่อเวลา), รายเดือน: ทุกงวดที่จ่ายแล้ว
  type Receipt = { id: string; label: string; amount: number; when: string | null; href: string }
  let receipts: Receipt[] = []
  if (type === 'daily') {
    const { data: pays } = await supabase.from('rental_payments')
      .select('id, kind, amount, paid_at').eq('rental_id', id).is('voided_at', null).order('paid_at', { ascending: true })
    receipts = (pays ?? []).map(p => ({
      id: p.id,
      label: p.kind === 'rental' ? 'ค่าเช่า (ตอนรับรถ)' : p.kind === 'extension' ? 'ต่อเวลา' : 'ชำระเงิน',
      amount: Number(p.amount ?? 0), when: p.paid_at, href: `/staff/invoice/${p.id}`,
    }))
  } else {
    const { data: pays } = await supabase.from('monthly_payments')
      .select('id, due_date, paid_date, amount').eq('monthly_rental_id', id).is('voided_at', null).not('paid_date', 'is', null).order('due_date', { ascending: true })
    receipts = (pays ?? []).map(p => ({
      id: p.id,
      label: `งวดวันที่ ${fmtDate(p.due_date)}`,
      amount: Number(p.amount ?? 0), when: p.paid_date, href: `/staff/invoice/monthly/${p.id}`,
    }))
  }

  const statusBadge = type === 'monthly'
    ? { bg: '#ede9fe', c: '#7c3aed', t: '🔵 รายเดือน' }
    : r.status === 'returned' ? { bg: '#dcfce7', c: '#16a34a', t: 'คืนแล้ว' }
      : { bg: '#374151', c: '#fff', t: 'กำลังถูกเช่า' }

  const periodText = type === 'daily'
    ? `${fmtDateTime(r.start_datetime)} – ${r.expected_end_datetime ? fmtDateTime(r.expected_end_datetime) : '—'}`
    : `เริ่ม ${fmtDate(r.start_date + 'T00:00:00+07:00')} · ชำระทุกวันที่ ${r.payment_day} ของเดือน`

  const rowStyle: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 14px', background: '#fff', border: '1px solid #e5e7eb', borderRadius: '12px', textDecoration: 'none' }

  return (
    <div className="app-wrap">
      <div className="app-header" style={{ background: '#1e293b' }}>
        <Link href={bike?.id ? `/staff/bikes/${bike.id}/menu` : '/staff/home'} className="app-header-back">←</Link>
        <div>
          <h1>รายละเอียดการเช่า</h1>
          <div className="sub">{bike?.license_plate} {bike?.brand} {bike?.model}</div>
        </div>
      </div>

      <div className="section-pad" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>

        {/* 1. สรุปการเช่า */}
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: '16px', fontWeight: 800, color: '#111827' }}>{customer?.name ?? '— ไม่ระบุชื่อ —'}</div>
              {customer?.phone && <div style={{ fontSize: '13px', color: '#6b7280', marginTop: '2px' }}>📞 {customer.phone}</div>}
            </div>
            <span style={{ background: statusBadge.bg, color: statusBadge.c, border: `1px solid ${statusBadge.c}33`, borderRadius: '20px', padding: '4px 12px', fontSize: '12px', fontWeight: 700, whiteSpace: 'nowrap' }}>{statusBadge.t}</span>
          </div>
          <div style={{ fontSize: '13px', color: '#374151', marginTop: '10px', lineHeight: 1.6 }}>
            <div>🛵 {bike?.license_plate} — {bike?.brand} {bike?.model}</div>
            <div>📆 {periodText}</div>
          </div>
        </div>

        {/* 2. ข้อความคัดลอกส่งลูกค้า */}
        <CopyBlock title="💬 ข้อความสรุปให้ลูกค้า" text={summaryText} note="กดคัดลอกแล้วส่งให้ลูกค้าในแชทได้เลย" />

        {/* 3. ใบเสร็จ */}
        <div className="card">
          <div className="card-title">🧾 ใบเสร็จ</div>
          {receipts.length === 0 ? (
            <div style={{ fontSize: '13px', color: '#9ca3af', padding: '6px 0' }}>ยังไม่มีใบเสร็จ</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {receipts.map(rc => (
                <Link key={rc.id} href={rc.href} style={rowStyle}>
                  <span style={{ fontSize: '22px' }}>🧾</span>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '14px', fontWeight: 700, color: '#111827' }}>{rc.label}</div>
                    <div style={{ fontSize: '12px', color: '#6b7280', marginTop: '1px' }}>
                      ฿{rc.amount.toLocaleString()}{rc.when ? ` · ${fmtDate(rc.when)}` : ''}
                    </div>
                  </div>
                  <span style={{ fontSize: '13px', fontWeight: 700, color: '#1d4ed8', whiteSpace: 'nowrap' }}>เปิด →</span>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* 4. สัญญา (ฝังเต็ม ไม่มีปุ่มปริ้น) */}
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="card-title" style={{ padding: '14px 14px 0' }}>📄 สัญญาเช่า</div>
          <ContractPublicView rental={contractRental} shop={resolvedShop} branchName={branch?.name ?? null} theme={theme} />
        </div>

      </div>
    </div>
  )
}
