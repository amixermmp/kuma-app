'use client'

import { useState, useCallback, useEffect, useRef } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import PhotoUpload from '@/components/PhotoUpload'
import SignaturePad from '@/components/SignaturePad'
import { calcShortPrice, calcLongPrice, calendarDays, calcExcessHours, calcOvertimeCharge } from '@/lib/pricing'
import { rentalFestivalHit, FESTIVAL_PAY_DAYS, type FestivalPeriod } from '@/lib/festival'
import { isThaiIdNumber, idAndSlipNameMatch } from '@/lib/customer'
import CopyBlock from '@/components/staff/CopyBlock'
import { buildContractSummary, bangkokTodayLocal } from '@/lib/contractSummary'

// ── Step title with visible step number ─────────────────────────────────────
function StepTitle({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <div className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
      <span style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        width: '32px', height: '32px', borderRadius: '50%', flexShrink: 0,
        background: '#dc2626', color: '#fff', fontSize: '15px', fontWeight: 800,
      }}>{n}</span>
      {children}
    </div>
  )
}

// ── Forced yes/no choice (บังคับกดเลือกก่อนเสมอ กันช่องว่างเฉยๆ ที่ทำให้พนักงานงงว่าต้องทำอะไร) ──
function YesNoToggle({ value, onYes, onNo, yesLabel, noLabel, disabledYes }: {
  value: boolean | null; onYes: () => void; onNo: () => void; yesLabel: string; noLabel: string
  disabledYes?: boolean
}) {
  return (
    <div style={{ display: 'flex', gap: '8px' }}>
      <button type="button" onClick={onYes} disabled={disabledYes} style={{
        flex: 1, padding: '10px', borderRadius: '10px',
        border: `2px solid ${value === true ? '#dc2626' : '#e5e7eb'}`,
        background: value === true ? '#fef2f2' : disabledYes ? '#f9fafb' : '#fff',
        color: disabledYes ? '#d1d5db' : value === true ? '#dc2626' : '#6b7280',
        fontWeight: 700, fontSize: '14px', cursor: disabledYes ? 'not-allowed' : 'pointer', fontFamily: 'inherit',
        opacity: disabledYes ? 0.6 : 1,
      }}>{yesLabel}</button>
      <button type="button" onClick={onNo} style={{
        flex: 1, padding: '10px', borderRadius: '10px',
        border: `2px solid ${value === false ? '#374151' : '#e5e7eb'}`,
        background: value === false ? '#f1f5f9' : '#fff',
        color: value === false ? '#111827' : '#6b7280',
        fontWeight: 700, fontSize: '14px', cursor: 'pointer', fontFamily: 'inherit',
      }}>{noLabel}</button>
    </div>
  )
}

// ── Talking-point script box ─────────────────────────────────────────────────
function ScriptBox({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      background: '#fef2f2', border: '1.5px solid #fca5a5', borderRadius: '10px',
      padding: '10px 12px', marginBottom: '12px',
    }}>
      <div style={{ fontSize: '11px', color: '#991b1b', fontWeight: 700, marginBottom: '4px', letterSpacing: '0.3px' }}>
        💬 พูดว่า
      </div>
      <div style={{ fontSize: '14px', color: '#7f1d1d', lineHeight: 1.5 }}>
        {children}
      </div>
    </div>
  )
}

// ── Success screen ───────────────────────────────────────────────────────────
function SuccessScreen({ rentalId, paymentId, type, bikeId, fastLaneConflictId, fuelFull }: { rentalId: string; paymentId: string | null; type: 'daily' | 'monthly'; bikeId: string; fastLaneConflictId?: string | null; fuelFull: boolean }) {
  const invoiceHref = type === 'daily'
    ? `/staff/invoice/${paymentId}`
    : `/staff/invoice/monthly/${paymentId}`

  // ข้อความสรุปให้ลูกค้า — ดึงจากสัญญาที่บันทึกแล้ว (ตรงกับที่บันทึกจริงเสมอ แม้พนักงานแก้วัน-เวลาในฟอร์มก่อนกดบันทึก)
  const [summary, setSummary] = useState<string | null>(null)
  const [summaryError, setSummaryError] = useState('')
  useEffect(() => {
    let cancelled = false
    const q = `type=${type}&id=${rentalId}${type === 'monthly' ? `&fuelFull=${fuelFull ? 1 : 0}` : ''}`
    fetch(`/api/staff/contract-summary?${q}`)
      .then(async r => ({ ok: r.ok, data: await r.json().catch(() => ({})) }))
      .then(({ ok, data }) => {
        if (cancelled) return
        if (ok && data.text) setSummary(data.text)
        else setSummaryError(data.error ?? 'โหลดข้อความสรุปไม่สำเร็จ')
      })
      .catch(() => { if (!cancelled) setSummaryError('โหลดข้อความสรุปไม่สำเร็จ ลองเปิดหน้าสัญญาแทนได้') })
    return () => { cancelled = true }
  }, [type, rentalId, fuelFull])

  return (
    <div className="app-wrap">
      <div className="app-header" style={{ background: 'linear-gradient(135deg,#16a34a,#15803d)' }}>
        <Link href="/staff/home" className="app-header-back">←</Link>
        <div><h1>ส่งรถสำเร็จ ✅</h1><div className="sub">บันทึกการเช่าเรียบร้อยแล้ว</div></div>
      </div>
      <div className="section-pad" style={{ textAlign: 'center', paddingTop: '40px' }}>
        <div style={{ fontSize: '64px', marginBottom: '16px' }}>🛵</div>
        <div style={{ fontSize: '18px', fontWeight: 800, color: '#16a34a', marginBottom: '8px' }}>ส่งรถให้ลูกค้าสำเร็จ!</div>
        <div style={{ fontSize: '13px', color: '#6b7280', marginBottom: '32px' }}>
          {type === 'daily' ? 'สัญญาเช่ารายวัน' : 'สัญญาเช่ารายเดือน'}ถูกบันทึกแล้ว
        </div>
        <div style={{ margin: '-12px -12px 20px' }}>
          <CopyBlock title="💬 ข้อความสรุปให้ลูกค้า" text={summary} loading={!summary && !summaryError} error={summaryError}
            note="กดคัดลอกแล้วส่งให้ลูกค้าในแชทได้เลย" />
        </div>
        {fastLaneConflictId && (
          <Link href={`/staff/assign/${fastLaneConflictId}`} style={{
            display: 'block', width: '100%', background: '#fef2f2', color: '#dc2626',
            border: '1.5px solid #dc2626', borderRadius: '12px', padding: '16px', fontSize: '15px', fontWeight: 700,
            textDecoration: 'none', marginBottom: '12px',
          }}>
            ⚡ ใช้ Fast lane ทับคิวจองไว้ — กดจัดรถแทนให้ลูกค้าที่โดนชนตอนนี้
          </Link>
        )}
        <Link href={`/staff/contract/${rentalId}`} style={{
          display: 'block', width: '100%', background: '#111827', color: '#fff',
          borderRadius: '12px', padding: '16px', fontSize: '16px', fontWeight: 700,
          textDecoration: 'none', marginBottom: '12px',
        }}>
          📄 ดูสัญญา / ส่งให้ลูกค้า
        </Link>
        {paymentId && (
          <Link href={invoiceHref} style={{
            display: 'block', width: '100%', background: '#1e293b', color: '#fff',
            borderRadius: '12px', padding: '16px', fontSize: '16px', fontWeight: 700,
            textDecoration: 'none', marginBottom: '12px',
          }}>
            🧾 ออกใบเสร็จรับเงิน
          </Link>
        )}
        <Link href="/staff/home" style={{
          display: 'block', width: '100%', background: '#f3f4f6', color: '#374151',
          borderRadius: '12px', padding: '16px', fontSize: '16px', fontWeight: 700,
          textDecoration: 'none', marginBottom: '12px',
        }}>
          🏠 กลับหน้าหลัก
        </Link>
        <Link href={`/staff/bikes/${bikeId}/menu`} style={{
          display: 'block', fontSize: '13px', color: '#9ca3af', textDecoration: 'none', marginTop: '8px',
        }}>
          ← กลับเมนูรถ
        </Link>
      </div>
    </div>
  )
}

// ── Types ────────────────────────────────────────────────────────────────────
type Bike = {
  id: string
  license_plate: string
  brand: string
  model: string
  branch_id: string
  daily_rate: number
  monthly_rate: number | null
  deposit_amount: number
  odometer: number
}

type PrefillBooking = {
  id: string
  customer_name: string
  customer_phone: string
  customer_hotel: string | null
  start_datetime: string
  end_datetime: string
  total_days: number
  daily_rate: number | null
  notes: string | null
  original_requested_brand: string | null
  original_requested_model: string | null
  reassign_reason: string | null
} | null

type UpcomingBooking = {
  id: string
  booking_ref: string
  customer_name: string
  start_datetime: string
}

type Promotion = {
  id: string
  code: string | null
  description: string | null
  discount_type: string
  discount_value: number
  branch_ids: string[] | null
  eligible_models: { brand: string; model: string }[] | null
  is_student_promo: boolean
}

type Props = {
  bike: Bike
  staffId: string
  promotions: Promotion[]
  prefillBooking?: PrefillBooking
  serverDraft?: DraftData | null        // งานค้างที่เซฟไว้ฝั่ง server (กู้ข้ามเครื่อง/ทำต่อจากคนอื่น)
  prefillFrom?: string  // datetime-local Bangkok format e.g. "2026-07-01T10:00"
  prefillTo?: string
  upcomingBookings?: UpcomingBooking[]
  promoPayDays?: number
  festivalPeriods?: FestivalPeriod[]    // ช่วงเทศกาลปิดโปรของสาขานี้ (จาก branch_settings)
  qrDailyUrl?: string | null
  qrMonthlyUrl?: string | null
  lineQrUrl?: string | null
  lineId?: string | null
  whatsappQrUrl?: string | null
  whatsappNumber?: string | null
  studentPromoUniversity?: string | null
  contactPhone?: string | null          // เบอร์ติดต่อของสาขา — ใช้เป็นเบอร์ฉุกเฉินในข้อความสรุปให้ลูกค้า
  documentTheme?: 'kuma' | 'zame'       // ZAME ข้อความสรุปเป็นสองภาษา
  engineDueKm?: number | null           // เลขไมล์ครบรอบน้ำมันเครื่อง — บรรทัดเตือนในข้อความสรุป (เช่ายาว)
  engineIntervalKm?: number | null
}

type PhotoState = {
  id_card: string
  selfie: string
  with_bike: string
  damage: string
  payment: string
  student_id_card: string
  accommodation_proof: string
}

// ── Draft persistence ─────────────────────────────────────────────────────────
type DraftData = {
  customerName: string; customerPhone: string; customerHotel: string
  startDate: string; endDate: string; startTime: string; endTime: string
  studentPromo: boolean; contractType: 'onetime' | 'monthly'; mMonthlyRate: string
  odometer: string; fuelFull: boolean; paymentMethod: 'cash' | 'transfer'
  depositAmount: string; lockBike: boolean | null; signature: string | null
  photos: PhotoState
  isStudent: boolean | null; hasAccommodationProof: boolean | null; depositMethod: 'cash' | 'id_card'
  studentUniversityAffiliation: 'affiliated' | 'other' | null
  isForeignNoPhone: boolean; altContact: string
  returnFee: string; sendType: 'shop' | 'offsite' | null; sendAddress: string; sendFee: string
}
function getDraft(key: string): DraftData | null {
  if (typeof window === 'undefined') return null
  try { return JSON.parse(sessionStorage.getItem(key) || 'null') } catch { return null }
}
function saveDraft(key: string, data: DraftData) {
  try { sessionStorage.setItem(key, JSON.stringify(data)) } catch {}
}
function clearDraft(key: string) {
  try { sessionStorage.removeItem(key) } catch {}
}

// ── Helpers ──────────────────────────────────────────────────────────────────
function todayLocal() {
  const d = new Date()
  const p = (n: number) => n.toString().padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function dateIn(days: number) {
  const d = new Date()
  d.setDate(d.getDate() + days)
  const p = (n: number) => n.toString().padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function nowTime() {
  // ปัดนาทีขึ้นเป็นช่วง 15 นาที (00/15/30/45) เสมอ ไม่ปัดลง — ให้ตรงกับตัวเลือกนาทีที่มีจริง
  const d = new Date()
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0)
  return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`
}

// prefillBooking.start_datetime/end_datetime เป็น UTC ISO string จากฐานข้อมูล — ต้องแปลงเป็นเวลาไทย
// ก่อนใช้ ห้าม .split('T') ตรงๆ (ค่าดิบเป็น UTC ไม่ใช่เวลาไทย จะเพี้ยน 7 ชม.)
function bkkDatePart(iso: string): string {
  return new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' })
}
function bkkTimePart(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', hour12: false })
}

// ── Component ────────────────────────────────────────────────────────────────
export default function SendCarForm({ bike, staffId, promotions, prefillBooking, serverDraft = null, prefillFrom, prefillTo, upcomingBookings, promoPayDays = 5, festivalPeriods = [], qrDailyUrl, qrMonthlyUrl, lineQrUrl, lineId, whatsappQrUrl, whatsappNumber, studentPromoUniversity, contactPhone, documentTheme = 'kuma', engineDueKm = null, engineIntervalKm = null }: Props) {
  const DRAFT_KEY = `send_draft_${bike.id}`
  const [showWhatsapp, setShowWhatsapp] = useState(false)

  // โหลดงานค้าง: server draft (กู้ข้ามเครื่อง/ทำต่อจากคนอื่น) มาก่อนเสมอ → ไม่งั้นใช้ของในเครื่อง (เฉพาะ walk-in)
  const router = useRouter()
  const [draft] = useState<DraftData | null>(() => serverDraft ?? (prefillBooking ? null : getDraft(`send_draft_${bike.id}`)))

  // ── Customer ──────────────────────────────────────────────────────────────
  const [customerName,  setCustomerName]  = useState(draft?.customerName  ?? prefillBooking?.customer_name  ?? '')
  const [customerPhone, setCustomerPhone] = useState(draft?.customerPhone ?? prefillBooking?.customer_phone ?? '')
  const [customerHotel, setCustomerHotel] = useState(draft?.customerHotel ?? prefillBooking?.customer_hotel ?? '')
  const [isForeignNoPhone, setIsForeignNoPhone] = useState(draft?.isForeignNoPhone ?? false)
  const [altContact, setAltContact] = useState(draft?.altContact ?? '')

  // ── จุดคืนรถ (optional, รายวันเท่านั้น) ให้พนักงานกะอื่นรู้ว่าต้องไปรับคืนที่ไหน ──
  const [returnType,    setReturnType]    = useState<'shop' | 'offsite' | null>(null)
  const [returnAddress, setReturnAddress] = useState('')
  const [returnFee,     setReturnFee]     = useState(draft?.returnFee ?? '70')

  // ── ต้นทาง (จุดที่ทำสัญญา/ส่งรถ) — รู้แน่นอนตั้งแต่ตอนนี้ เก็บเงินได้เลยไม่ต้องรอ ──
  const [sendType,    setSendType]    = useState<'shop' | 'offsite' | null>(draft?.sendType ?? null)
  const [sendAddress, setSendAddress] = useState(draft?.sendAddress ?? '')
  const [sendFee,     setSendFee]     = useState(draft?.sendFee ?? '70')

  // ── Dates ─────────────────────────────────────────────────────────────────
  // วันเวลารับรถ = "ตอนนี้" เสมอ (ไม่ใช้เวลาที่จองไว้เดิม) — ตามนโยบายเริ่มนับสัญญาจากเวลามารับจริง
  // ไม่ว่าจะมาก่อน/ตรง/หลังเวลาที่จองไว้ (ถ้าใช้เวลาจองเดิมตอนลูกค้ามาสาย จะคำนวณ arrivalDeltaMs
  // ด้านล่างผิด กลายเป็น 0 ทั้งที่มาสายจริง ทำให้เพดานคืนรถขยับตามเวลาจริงไม่ถูกต้อง)
  const [startDate, setStartDate] = useState(() => {
    if (draft?.startDate) return draft.startDate
    if (prefillFrom) return prefillFrom.split('T')[0]
    return todayLocal()
  })
  const [endDate, setEndDate] = useState(() => {
    if (draft?.endDate) return draft.endDate
    if (prefillBooking?.end_datetime) return bkkDatePart(prefillBooking.end_datetime)
    if (prefillTo) return prefillTo.split('T')[0]
    return dateIn(1)
  })
  const [startTime, setStartTime] = useState(() => {
    if (draft?.startTime) return draft.startTime
    if (prefillFrom?.includes('T')) return prefillFrom.split('T')[1].slice(0, 5)
    return nowTime()
  })
  // เวลาคืน — แยกอิสระจากเวลารับ (ค่าเริ่มต้น = เวลารับ เผื่อไม่ได้ปรับ) รองรับเช่าแบบวันเดย์ทริป
  // และกันเวลาคืนเลื่อนตามเวลารับจริงถ้าลูกค้ามาสาย (ต่อยอดจากที่คุยกันไว้)
  const [endTime, setEndTime] = useState(() => {
    if (draft?.endTime) return draft.endTime
    if (prefillTo?.includes('T')) return prefillTo.split('T')[1].slice(0, 5)
    if (prefillBooking?.end_datetime) return bkkTimePart(prefillBooking.end_datetime)
    return nowTime()
  })
  // ── Promo ─────────────────────────────────────────────────────────────────
  const [studentPromo, setStudentPromo] = useState(draft?.studentPromo ?? false)
  const [studentUniversityAffiliation, setStudentUniversityAffiliation] = useState<'affiliated' | 'other' | null>(draft?.studentUniversityAffiliation ?? null)

  // ── Deposit decision (บังคับกดเลือกก่อนเสมอ กันพนักงานงงว่าต้องแนบรูปมั่วแทน) ──
  const [isStudent, setIsStudent] = useState<boolean | null>(draft?.isStudent ?? null)
  const [hasAccommodationProof, setHasAccommodationProof] = useState<boolean | null>(draft?.hasAccommodationProof ?? null)
  const [depositMethod, setDepositMethod] = useState<'cash' | 'id_card'>(draft?.depositMethod ?? 'cash')

  // ── Long-rental contract type ─────────────────────────────────────────────
  const [contractType,  setContractType]  = useState<'onetime' | 'monthly'>(draft?.contractType ?? 'monthly')
  const [mMonthlyRate,  setMMonthlyRate]  = useState(draft?.mMonthlyRate ?? String(bike.monthly_rate ?? ''))

  // ── Bike condition ────────────────────────────────────────────────────────
  // เลขไมล์ตอนส่งรถ — ไม่ให้พนักงานกรอกเองแล้ว ใช้เลขไมล์ล่าสุดของรถที่ระบบรู้อยู่แล้วตรงๆ (จากตอนคืนครั้งก่อน)
  const [odometer] = useState(draft?.odometer ?? String(bike.odometer ?? ''))
  const [fuelFull, setFuelFull] = useState(draft?.fuelFull ?? true)

  // ── Payment ───────────────────────────────────────────────────────────────
  const [paymentMethod,  setPaymentMethod]  = useState<'cash' | 'transfer'>(draft?.paymentMethod ?? 'cash')
  const [depositAmount,  setDepositAmount]  = useState(draft?.depositAmount ?? String(bike.deposit_amount ?? 0))

  // ── Photos ────────────────────────────────────────────────────────────────
  const [photos, setPhotos] = useState<PhotoState>(draft?.photos ?? {
    id_card: '', selfie: '', with_bike: '', damage: '', payment: '', student_id_card: '', accommodation_proof: '',
  })

  // ── Lock (daily only; monthly = auto-locked) ──────────────────────────────
  const [lockBike,   setLockBike]   = useState<boolean | null>(draft?.lockBike ?? null)
  const [lockError,  setLockError]  = useState(false)
  // ช่องที่ยังไม่กรอก — กดบันทึกแล้วเลื่อนจอไปที่ช่องนั้นให้เลย + ขอบแดงกะพริบ + ข้อความลอยบนจอ
  // (เดิมข้อความเตือนอยู่ล่างสุดใต้ฟอร์มยาว พนักงานมองไม่เห็น คิดว่ากดบันทึกแล้วเสร็จ เดินไปทำอย่างอื่น สัญญาค้าง)
  const [missingToast, setMissingToast] = useState('')
  const failAt = (targetId: string, msg: string) => {
    setError(msg)
    setMissingToast(msg)
    setTimeout(() => setMissingToast(t => (t === msg ? '' : t)), 4000)
    const el = document.getElementById(targetId)
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    const prevOutline = el.style.outline, prevOffset = el.style.outlineOffset, prevRadius = el.style.borderRadius
    el.style.outline = '3px solid #dc2626'
    el.style.outlineOffset = '4px'
    el.style.borderRadius = el.style.borderRadius || '10px'
    setTimeout(() => { el.style.outline = prevOutline; el.style.outlineOffset = prevOffset; el.style.borderRadius = prevRadius }, 2500)
  }

  // ── Signature ─────────────────────────────────────────────────────────────
  const [signature,    setSignature]    = useState<string | null>(draft?.signature ?? null)
  const [showSignPad,  setShowSignPad]  = useState(false)

  // ── Auto-save draft ───────────────────────────────────────────────────────
  // Keep a ref to latest form data for immediate saves (avoids stale closure)
  const latestDraft = useRef<DraftData>({
    customerName, customerPhone, customerHotel, startDate, endDate, startTime, endTime,
    studentPromo, contractType, mMonthlyRate, odometer, fuelFull, paymentMethod,
    depositAmount, lockBike, signature, photos, isStudent, hasAccommodationProof, depositMethod,
    studentUniversityAffiliation, isForeignNoPhone, altContact,
    returnFee, sendType, sendAddress, sendFee,
  })
  latestDraft.current = {
    customerName, customerPhone, customerHotel, startDate, endDate, startTime, endTime,
    studentPromo, contractType, mMonthlyRate, odometer, fuelFull, paymentMethod,
    depositAmount, lockBike, signature, photos, isStudent, hasAccommodationProof, depositMethod,
    studentUniversityAffiliation, isForeignNoPhone, altContact,
    returnFee, sendType, sendAddress, sendFee,
  }

  // เซฟงานค้างขึ้น server (debounce ~2s) — ทำทุกกรณีรวมมาจากคิวจอง เพื่อกู้ข้ามเครื่อง/ส่งต่อให้คนอื่นทำต่อ
  // + เป็นฐานล็อครถในอนาคต · ต่ออายุ last_active_at ไปในตัวทุกครั้งที่มีการแก้ไข
  const serverSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isMonthlyRef = useRef(false)  // โหมดจริง (เช่ายาว+เลือกรายเดือน) อัปเดตทุก render ด้านล่าง — ใช้ตั้ง kind ให้ตรง
  const postServerDraft = useCallback((immediate = false) => {
    const run = () => {
      fetch('/api/staff/contract-draft/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bikeId: bike.id,
          kind: isMonthlyRef.current ? 'monthly' : 'daily',
          bookingId: prefillBooking?.id ?? null,
          payload: latestDraft.current,
        }),
      }).catch(() => {/* non-critical */})
    }
    if (serverSaveTimer.current) clearTimeout(serverSaveTimer.current)
    if (immediate) run()
    else serverSaveTimer.current = setTimeout(run, 2000)
  }, [bike.id, prefillBooking])

  const clearServerDraft = useCallback(() => {
    if (serverSaveTimer.current) clearTimeout(serverSaveTimer.current)
    fetch('/api/staff/contract-draft/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bikeId: bike.id }),
    }).catch(() => {/* non-critical */})
  }, [bike.id])

  // ยกเลิกการทำสัญญาคันนี้ — ล้างงานค้าง (ปล่อยคันคืน) แทนที่จะแค่กดออกจากหน้าแล้วทิ้งค้างไว้
  const handleAbandon = () => {
    if (!confirm('ยกเลิกการทำสัญญาคันนี้?\nงานค้าง/ข้อมูลที่กรอกไว้จะถูกล้าง')) return
    clearServerDraft()
    clearDraft(DRAFT_KEY)
    router.push('/staff/home')
  }

  // จับจอง (claim) คันนี้ทันทีที่เปิดฟอร์ม — คันจะได้โผล่ในรายการ "ทำต่อ" และ (อนาคต) หายจากเว็บจองทันที
  useEffect(() => {
    postServerDraft(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // เขียนร่างแบบ debounce — รอหยุดพิมพ์ 600ms ค่อยเซฟครั้งเดียว ไม่เขียน localStorage (ซึ่ง synchronous + มีลายเซ็น base64
  // ก้อนใหญ่) ทุกตัวอักษร เดิมเขียนทุกครั้งที่แตะ/พิมพ์ = บล็อก main thread บน iPhone จนปุ่มกดแล้วหน่วง
  const draftSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    postServerDraft() // งานค้างฝั่ง server — ทำทุกกรณี (รวมมาจากคิวจอง)
    if (prefillBooking) return
    if (draftSaveTimer.current) clearTimeout(draftSaveTimer.current)
    draftSaveTimer.current = setTimeout(() => saveDraft(DRAFT_KEY, latestDraft.current), 600)
    return () => { if (draftSaveTimer.current) clearTimeout(draftSaveTimer.current) }
  }, [DRAFT_KEY, customerName, customerPhone, customerHotel, startDate, endDate, startTime, endTime,
      studentPromo, contractType, mMonthlyRate, odometer, fuelFull, paymentMethod,
      depositAmount, lockBike, signature, photos, prefillBooking, isStudent, hasAccommodationProof, depositMethod,
      studentUniversityAffiliation, isForeignNoPhone, altContact,
      returnFee, sendType, sendAddress, sendFee, postServerDraft])

  // Save signature immediately (don't wait for effect — avoids race on tab switch)
  const handleSaveSignature = useCallback((sig: string) => {
    setSignature(sig)
    if (!prefillBooking) saveDraft(DRAFT_KEY, { ...latestDraft.current, signature: sig })
  }, [DRAFT_KEY, prefillBooking])

  // ── UI ────────────────────────────────────────────────────────────────────
  const [loading,         setLoading]         = useState(false)
  const [error,           setError]           = useState('')
  const [createdRentalId, setCreatedRentalId] = useState<string | null>(null)
  const [createdPaymentId, setCreatedPaymentId] = useState<string | null>(null)
  const [createdType,     setCreatedType]     = useState<'daily' | 'monthly'>('daily')
  const [fastLaneConflictId, setFastLaneConflictId] = useState<string | null>(null)
  const [ocrLoading,      setOcrLoading]      = useState(false)
  const [ocrDone,         setOcrDone]         = useState(false)
  const [ocrError,        setOcrError]        = useState('')
  const [idCardNumber,    setIdCardNumber]    = useState('')

  // ── ชื่อผู้โอนในสลิป vs ชื่อบัตรประชาชน — กันสวมรอยใช้บัตรคนอื่นโอนเงินแทน ──────
  const [slipOcrLoading,       setSlipOcrLoading]       = useState(false)
  const [slipOcrName,          setSlipOcrName]          = useState('')
  const [slipMismatchConfirmed, setSlipMismatchConfirmed] = useState(false)

  // บัตรไทย 13 หลัก = บังคับโอนอย่างเดียว (นโยบายร้าน) ต่างชาติ/พาสปอร์ตเลือกเงินสดได้
  const isThaiId = isThaiIdNumber(idCardNumber)
  const slipNameMismatch = slipOcrName !== '' && !idAndSlipNameMatch(customerName, slipOcrName)

  useEffect(() => {
    if (isThaiId && paymentMethod === 'cash') setPaymentMethod('transfer')
  }, [isThaiId, paymentMethod])

  const folder = `send/${bike.id}`

  const setPhoto = useCallback((key: keyof PhotoState) => (url: string) =>
    setPhotos(prev => ({ ...prev, [key]: url })), [])
  const clearPhoto = useCallback((key: keyof PhotoState) => () =>
    setPhotos(prev => ({ ...prev, [key]: '' })), [])

  // OCR บัตรประชาชน — auto-fill ชื่อลูกค้า
  // อ่านบัตรทุกครั้งแม้มีชื่ออยู่แล้ว (เช่น ชื่อจากใบจอง) — เพราะชื่อในใบจองอาจเป็นชื่อเล่น
  // หรือคนละคนกับที่มารับจริง (เพื่อนจองให้) ต้องยึดชื่อตามบัตรจริงเพื่อเช็คแบล็คลิสต์ให้ตรงคน
  const handleIdCardUpload = useCallback(async (url: string) => {
    setPhoto('id_card')(url)
    setOcrLoading(true)
    setOcrDone(false)
    setOcrError('')
    try {
      const res = await fetch('/api/staff/ocr-id', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageUrl: url }),
      })
      const data = await res.json()
      if (data.idCardNumber) setIdCardNumber(data.idCardNumber)
      if (data.name) {
        setCustomerName(data.name)
        setOcrDone(true)
        checkBlacklist(data.name, customerPhone, data.idCardNumber ?? '')
      } else if (data.error) {
        setOcrError(`OCR: ${data.detail ?? data.error}`)
      } else {
        setOcrError('อ่านชื่อไม่ได้ — กรอกเองคับ')
      }
      if (!data.idCardNumber) {
        setOcrError(prev => prev || 'อ่านเลขบัตรไม่ได้ — กรอกเองด้านล่าง')
      }
    } catch (e) {
      setOcrError(`OCR error: ${String(e)}`)
    } finally {
      setOcrLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerName, customerPhone, setPhoto])

  // OCR สลิปโอนเงิน — อ่านชื่อผู้โอนมาเทียบกับชื่อบัตรประชาชน กันสวมรอยใช้บัตรคนอื่นแล้วให้คนอื่นโอนแทน
  const handlePaymentSlipUpload = useCallback(async (url: string) => {
    setPhoto('payment')(url)
    setSlipOcrName('')
    setSlipMismatchConfirmed(false)
    setSlipOcrLoading(true)
    try {
      const res = await fetch('/api/staff/ocr-slip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageUrl: url }),
      })
      const data = await res.json()
      if (data.name) setSlipOcrName(data.name)
    } catch {
      // อ่านสลิปไม่สำเร็จ — ไม่ต้องเตือน แค่เทียบชื่อไม่ได้เฉยๆ ไม่บล็อกเพราะ OCR ล้มเหลว
    } finally {
      setSlipOcrLoading(false)
    }
  }, [setPhoto])

  // ชื่อบัตร/ชื่อสลิปเปลี่ยน (เช่นแก้ชื่อ หรืออัปโหลดสลิปใหม่) — ต้องยืนยันสวมรอยใหม่เสมอ ไม่ค้างจากรอบก่อน
  useEffect(() => {
    setSlipMismatchConfirmed(false)
  }, [customerName, slipOcrName])

  // ── Derived ───────────────────────────────────────────────────────────────
  const startDt    = new Date(`${startDate}T${startTime}:00`)
  const endDt      = new Date(`${endDate}T${endTime}:00`)
  const validDates = startDate && endDate && endDt > startDt

  // Duration — นับเป็นวันปฏิทิน (ไม่สนเวลารับ-คืนเป๊ะ) ขั้นต่ำ 1 วัน — รองรับเช่าคืนวันเดียวกัน (เดย์ทริป)
  // เศษชั่วโมงที่เกินขอบเขตวันตรงนี้ถูกรวมเข้าราคาที่เก็บล่วงหน้าไปแล้ว (ดู overtimeEstimate ด้านล่าง)
  // ถ้าคืนช้ากว่าที่ตกลงไว้อีก ค่อยคิดค่าล่วงเวลาเพิ่มตอนรับคืนจริงแยกต่างหาก
  const totalDays      = validDates ? calendarDays(startDt, endDt) : 0
  const billingDays    = totalDays

  // เพดานเวลาคืนรถสูงสุด (Max Return Time) — คำนวณสดจากคิวจองถัดไปของรถคันนี้ (เผื่อ buffer
  // 3 ชม. เตรียมรถ/ทำความสะอาด) บังคับใช้ทุกกรณีที่มีคิวถัดไป ไม่ว่าลูกค้าจะมาเลท/ตรง/ก่อนเวลา
  // หรือขอต่อรองเวลาคืนหน้างานแค่ไหนก็ตาม ห้ามให้กำหนดคืนเกินเพดานนี้เด็ดขาด
  const BOOKING_BUFFER_MS = 3 * 3_600_000
  const nextBooking = upcomingBookings && upcomingBookings.length > 0 ? upcomingBookings[0] : null
  const maxReturnMs = nextBooking ? new Date(nextBooking.start_datetime).getTime() - BOOKING_BUFFER_MS : null

  // ── นโยบายรับรถตามนัด: มาสาย/มาก่อน/มาตรงเวลา (เทียบกับใบจองเดิม) ──────────────
  // มาสาย → ขยายกำหนดคืนชดเชยเวลาที่มาสาย (ยังใช้ได้เต็ม 24 ชม. ตามที่จองไว้)
  // มาก่อนเวลา → เลื่อนกำหนดคืนเร็วขึ้นเท่ากัน (นับต่อเนื่อง 24 ชม. จากเวลาที่มารับจริง)
  // ทั้งสองกรณีจะถูกตัดไม่ให้เกินเพดาน maxReturnMs ด้านบนเสมอ
  const scheduledStartMs = prefillBooking ? new Date(prefillBooking.start_datetime).getTime() : null
  const scheduledEndMs = prefillBooking ? new Date(prefillBooking.end_datetime).getTime() : null
  const arrivalDeltaMs = scheduledStartMs != null ? startDt.getTime() - scheduledStartMs : 0

  // ปลดล็อกเพดานด้วยมือ — สำหรับดีลใหญ่ที่ตั้งใจรับทั้งที่ชนคิวถัดไป (Fast lane)
  // เพดานยังเป็นค่าเริ่มต้นเสมอ ต้องกดปลดล็อกก่อนถึงจะพิมพ์/เลื่อนเกินได้ กันพนักงานเผลอลากเกินตอนต่อรองปกติ
  const [maxReturnUnlocked, setMaxReturnUnlocked] = useState(false)

  useEffect(() => {
    if (scheduledStartMs == null || scheduledEndMs == null) return
    let targetMs = scheduledEndMs + arrivalDeltaMs
    if (!maxReturnUnlocked && maxReturnMs != null && targetMs > maxReturnMs) targetMs = maxReturnMs
    const d = new Date(targetMs)
    const p = (n: number) => String(n).padStart(2, '0')
    setEndDate(`${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`)
    setEndTime(`${p(d.getHours())}:${p(d.getMinutes())}`)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startDate, startTime])

  // ตัดกำหนดคืนกลับลงมาทันทีถ้าพนักงานเลือก/ระบบเสนอเกินเพดาน — เว้นแต่ปลดล็อกไว้แล้ว (Fast lane)
  useEffect(() => {
    if (maxReturnUnlocked) return
    if (maxReturnMs == null) return
    if (endDt.getTime() > maxReturnMs) {
      const d = new Date(maxReturnMs)
      const p = (n: number) => String(n).padStart(2, '0')
      setEndDate(`${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`)
      setEndTime(`${p(d.getHours())}:${p(d.getMinutes())}`)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endDate, endTime, maxReturnMs, maxReturnUnlocked])

  const atMaxReturnCap = maxReturnMs != null && !maxReturnUnlocked && Math.abs(endDt.getTime() - maxReturnMs) < 60_000

  // For long rental pricing
  const billingEndDt   = new Date(startDt.getTime() + billingDays * 86_400_000)

  const isLongRental      = totalDays >= 30
  const isMonthlyContract = isLongRental && contractType === 'monthly'
  isMonthlyRef.current = isMonthlyContract  // ให้ server draft บันทึก kind ตรงกับโหมดจริง (ไม่ใช่ contractType ดิบที่ default เป็น monthly)

  // ราคาฐาน: คิดราคาที่ถูกกว่าเสมอระหว่างใบจองเดิมกับคันที่ส่งจริง (กันลูกค้าโดนเก็บแพงกว่าที่ตกลงไว้
  // เวลาระบบเปลี่ยนรุ่นให้ตอนแก้คิวมีปัญหา) — รายรับจะได้ตรงกับที่ตกลงไว้จริง ไม่เพี้ยน
  const bookingRate = prefillBooking?.daily_rate ? Number(prefillBooking.daily_rate) : null
  const isUpgradePrice = bookingRate != null && bookingRate < bike.daily_rate
  const isCheaperActualPrice = bookingRate != null && bookingRate > bike.daily_rate
  const baseDailyRate = isUpgradePrice ? bookingRate! : bike.daily_rate

  // ── ช่วงเทศกาลปิดโปร (กฎข้อ 1: วันเช่าแตะช่วงเทศกาล = บล็อกโปรทั้งสัญญา) ──
  const festivalHit = validDates ? rentalFestivalHit(festivalPeriods, startDt, totalDays) : null
  const effectivePayDays = festivalHit ? FESTIVAL_PAY_DAYS : promoPayDays  // เทศกาล = จ่ายเต็ม ไม่ฟรีวัน

  // โปรราคานักศึกษา — owner ตั้งค่าเองว่าสาขา/รุ่นไหนร่วมรายการ (ว่าง = ทุกสาขา/ทุกรุ่น) และลดกี่บาท/วัน
  // ช่วงเทศกาลปิดโปร → ใช้ราคานักศึกษาไม่ได้ (ซ่อนปุ่ม + ไม่ถามมหาลัย + คิดราคาเต็ม)
  const studentPromoConfig = promotions.find(p => p.is_student_promo)
  const studentPromoEligible = !festivalHit && !!studentPromoConfig &&
    (!studentPromoConfig.branch_ids || studentPromoConfig.branch_ids.length === 0 || studentPromoConfig.branch_ids.includes(bike.branch_id)) &&
    (!studentPromoConfig.eligible_models || studentPromoConfig.eligible_models.length === 0 ||
      studentPromoConfig.eligible_models.some(m => m.brand === bike.brand && m.model === bike.model))
  const studentDiscountPerDay = studentPromoConfig?.discount_value ?? 0

  // ถามเพิ่มว่าเป็นนักศึกษามหาลัยที่สาขากำหนดไหม เฉพาะตอนสาขาตั้งชื่อมหาลัยไว้ + รุ่นนี้มีโปรนักศึกษาจริง —
  // กันไม่ต้องย้อนไปกดเลือกโปรซ้ำที่ step 3 (เดิมต้องเปิดรูปบัตรมาเช็คเองว่าใช่มหาลัยที่กำหนดไหม)
  const showUniversityQuestion = isStudent === true && studentPromoEligible && !!studentPromoUniversity

  // มัดจำตามเงื่อนไข — นักศึกษาฟรีทุกกรณี (ไม่จำกัดสถาบัน) / เช่า ≥7 วันหรือรายเดือน = 1,000 / เช่าสั้นไม่มีหลักฐานที่พัก = 500
  // ใช้ isMonthlyContract (ไม่ใช่ contractType เปล่าๆ) — contractType ค่าเริ่มต้นเป็น 'monthly' เสมอแม้เช่าแค่วันเดียว
  // ที่ยังไม่ได้กดสลับเป็นรายวัน ถ้าเช็คแค่ contractType จะพลาดเข้าเกณฑ์ 1,000 ทั้งที่เช่าสั้น
  const isLongTermDeposit = isMonthlyContract || totalDays >= 7
  const calculatedDeposit = isStudent
    ? 0
    : isLongTermDeposit
      ? 1000
      : (hasAccommodationProof ? 0 : 500)
  const depositReason = isStudent
    ? 'นักศึกษา — ฟรีมัดจำ'
    : isLongTermDeposit
      ? 'เช่า 7 วันขึ้นไป/รายเดือน'
      : hasAccommodationProof
        ? 'มีหลักฐานที่พัก'
        : 'ไม่มีหลักฐานที่พัก'

  // วางบัตรแทนมัดจำใช้ได้แค่เช่าสั้น (<7 วัน) ไม่ใช่นักศึกษา — ถ้าเผลอเลือกไว้ก่อนหน้าแล้วเงื่อนไขเปลี่ยน ดีดกลับเป็นเงินสดอัตโนมัติ
  useEffect(() => {
    if ((isLongTermDeposit || isStudent) && depositMethod === 'id_card') setDepositMethod('cash')
  }, [isLongTermDeposit, isStudent, depositMethod])

  // เลิกเป็นนักศึกษาแล้ว หรือย้ายไปคันที่ไม่ถามคำถามมหาลัยแล้ว — เคลียร์คำตอบทิ้ง กันค้างข้ามเคส
  useEffect(() => {
    if (!showUniversityQuestion && studentUniversityAffiliation !== null) setStudentUniversityAffiliation(null)
  }, [showUniversityQuestion, studentUniversityAffiliation])

  // เลิกติ๊กต่างชาติไม่มีเบอร์ไทยแล้ว — เคลียร์ช่องทางติดต่อสำรองทิ้ง กันค้างส่งไปทั้งที่ไม่ได้ใช้
  useEffect(() => {
    if (!isForeignNoPhone && altContact) setAltContact('')
  }, [isForeignNoPhone, altContact])

  // ตอบคำถามมหาลัยแล้ว ผูกโปรอัตโนมัติตามคำตอบ — มหาลัยที่กำหนด = เปิดโปรทันที, อื่นๆ = ราคาปกติ ไม่ต้องไป step 3 อีก
  useEffect(() => {
    if (studentUniversityAffiliation === 'affiliated' && !studentPromo) setStudentPromo(true)
    if (studentUniversityAffiliation === 'other' && studentPromo) setStudentPromo(false)
  }, [studentUniversityAffiliation, studentPromo])

  // อัพเดทช่องมัดจำอัตโนมัติตามเงื่อนไข — พนักงานยังแก้เองทับได้ถ้าจำเป็น (แค่กันไม่ต้องคิดเองจากศูนย์)
  useEffect(() => {
    setDepositAmount(depositMethod === 'id_card' ? '0' : String(calculatedDeposit))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStudent, hasAccommodationProof, isLongTermDeposit, depositMethod])

  const ndr = studentPromo && studentPromoEligible ? baseDailyRate - studentDiscountPerDay : baseDailyRate
  const mcr = parseFloat(mMonthlyRate) || bike.monthly_rate || bike.daily_rate * 30

  const longResult  = isLongRental && totalDays > 0 ? calcLongPrice(startDt, billingEndDt, ndr, mcr, effectivePayDays) : null
  const shortResult = !isLongRental ? calcShortPrice(totalDays, ndr, mcr, effectivePayDays) : null

  const daysTotal  = isLongRental ? (longResult?.total ?? 0) : (shortResult?.total ?? 0)

  // Discount = difference from non-student price (for record-keeping) — เทียบแค่ราคาฐาน ไม่รวมล่วงเวลา
  const normalDaysTotal = isLongRental
    ? (calcLongPrice(startDt, billingEndDt, baseDailyRate, mcr, effectivePayDays)?.total ?? 0)
    : calcShortPrice(totalDays, baseDailyRate, mcr, effectivePayDays).total
  const discount = studentPromo ? Math.max(0, normalDaysTotal - daysTotal) : 0

  // เศษชั่วโมงเกินขอบเขตวันที่คิดราคาไปแล้ว — เก็บล่วงหน้าไปเลยตอนส่งรถ (ไม่เกี่ยวกับสัญญารายเดือน)
  const excessHours = !isMonthlyContract && totalDays > 0 ? calcExcessHours(startDt, endDt, totalDays) : 0
  const overtimeEstimate = calcOvertimeCharge(excessHours, baseDailyRate)
  const totalAmount = isMonthlyContract ? mcr : daysTotal + overtimeEstimate

  // ค่าบริการนอกสถานที่ — ต้นทางรู้แน่นอนตอนนี้เก็บได้เลย, ปลายทางเก็บเฉพาะกรณีลูกค้ายืนยันแล้วเท่านั้น
  // (เลือก "คืนที่ร้าน" หรือยังไม่เลือกอะไร ถือว่ายังไม่ฟันธง ไปถามจริงอีกทีตอนไปรับคืน ไม่เก็บเงินตรงนี้)
  const sendFeeAmount = sendType === 'offsite' ? (parseFloat(sendFee) || 0) : 0
  const returnFeeAmount = returnType === 'offsite' ? (parseFloat(returnFee) || 0) : 0
  const grandTotalToday = totalAmount + (parseFloat(depositAmount) || 0) + sendFeeAmount + returnFeeAmount

  // สคริปต์พูดกับลูกค้า — ทวนวันคืน/เวลาคืนให้พนักงานอ่านตรงๆ ได้เลย
  const endDateThaiFmt = endDate
    ? new Date(endDate + 'T00:00:00').toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: 'numeric' })
    : '—'

  // Payment day for monthly = same day as start date
  const paymentDay = startDate
    ? new Date(startDate + 'T12:00:00').getDate()
    : 1

  // ข้อความสรุปให้ลูกค้า (สร้างสดจากค่าในฟอร์ม พนักงานแก้ตรงไหนข้อความเปลี่ยนตาม) กับข้อความช่องทางติดต่อร้าน
  const summaryText = startDate && startTime && (isMonthlyContract || (endDate && endTime))
    ? buildContractSummary({
        theme: documentTheme, type: isMonthlyContract ? 'monthly' : 'daily',
        brand: bike.brand, model: bike.model, plate: bike.license_plate,
        startLocal: `${startDate}T${startTime}`, endLocal: isMonthlyContract ? null : `${endDate}T${endTime}`,
        paymentDay: isMonthlyContract ? paymentDay : null, fuelFull,
        depositAmount: parseFloat(depositAmount) || 0, depositMethod,
        returnType: isMonthlyContract ? null : returnType, returnAddress, returnFee: returnFeeAmount,
        emergencyPhone: contactPhone, todayLocal: bangkokTodayLocal(),
        rentalDays: isMonthlyContract || !endDate
          ? null
          : Math.round((new Date(endDate + 'T00:00:00').getTime() - new Date(startDate + 'T00:00:00').getTime()) / 86_400_000),
        odometerNow: Number(odometer) || bike.odometer || null,
        engineDueKm, engineIntervalKm,
      })
    : null

  // ── Blacklist check — เช็คชื่อ/เบอร์กับบัญชีดำของร้าน ──────────────────────
  const [blacklistHit, setBlacklistHit] = useState<{ name: string; reason: string | null } | null>(null)
  const checkBlacklist = useCallback(async (name: string, phone: string, idCard?: string) => {
    if (!name.trim() && phone.replace(/\D/g, '').length < 9 && !idCard?.trim()) return
    try {
      const params = new URLSearchParams()
      if (name.trim()) params.set('name', name.trim())
      if (phone.trim()) params.set('phone', phone.trim())
      if (idCard?.trim()) params.set('idCardNumber', idCard.trim())
      const res = await fetch(`/api/staff/blacklist/check?${params}`)
      const data = await res.json()
      setBlacklistHit(data.blacklisted ? data.hit : null)
    } catch { /* silent */ }
  }, [])

  // ── Customer lookup ───────────────────────────────────────────────────────
  const lookupCustomer = useCallback(async (phone: string) => {
    if (phone.replace(/\D/g, '').length < 9) return
    try {
      const res = await fetch(`/api/staff/customer/lookup?phone=${encodeURIComponent(phone)}`)
      const { customer } = await res.json()
      if (customer) {
        setCustomerName(customer.name)
        setCustomerHotel(customer.workplace ?? '')
      }
      checkBlacklist(customer?.name ?? '', phone)
    } catch { /* silent */ }
  }, [checkBlacklist])

  // ── Submit ────────────────────────────────────────────────────────────────
  const handleSubmit = async () => {
    if (sendType === null) { failAt('sec-sendType', 'กรุณาเลือกว่าสัญญานี้เกิดที่ไหน'); return }
    if (!customerName.trim())  { failAt('field-name', 'กรุณาใส่ชื่อลูกค้า'); return }
    if (!isForeignNoPhone && !customerPhone.trim()) { failAt('field-phone', 'กรุณาใส่เบอร์โทร'); return }
    if (!idCardNumber.trim())  { failAt('field-idcard', 'กรุณากรอกเลขบัตรประชาชน/พาสปอร์ต (อ่านจากบัตรอัตโนมัติไม่ได้ ต้องกรอกเอง)'); return }
    if (isStudent === null) { failAt('field-student', 'กรุณาเลือกว่าลูกค้าเป็นนักศึกษาหรือไม่'); return }
    if (isStudent && !photos.student_id_card) { failAt('photo-student_id_card', 'กรุณาแนบรูปบัตรนิสิต/นักศึกษาด้วย'); return }
    if (showUniversityQuestion && studentUniversityAffiliation === null) { failAt('field-university', `กรุณาเลือกว่าเป็นนักศึกษา ${studentPromoUniversity} หรือมหาลัยอื่นๆ`); return }
    if (hasAccommodationProof === null) { failAt('field-accommodation', 'กรุณาเลือกว่ามีหลักฐานที่พักหรือไม่'); return }
    if (hasAccommodationProof && !photos.accommodation_proof) { failAt('photo-accommodation_proof', 'กรุณาแนบหลักฐานที่พัก/โรงแรม'); return }
    if (blacklistHit) { failAt('field-name', `⛔ ${blacklistHit.name} ติดบัญชีแบล็คลิสต์ของร้าน ไม่สามารถเช่าได้`); return }
    if (studentPromo && studentPromoEligible && !photos.student_id_card) {
      failAt('photo-student_id_card', 'ใช้สิทธิราคานักศึกษา — กรุณาแนบรูปบัตรนิสิต/นักศึกษาด้วย'); return
    }
    if (!validDates)           { failAt('sec-dates', 'กรุณาเลือกช่วงวันเช่าให้ถูกต้อง'); return }
    if (paymentMethod === 'cash' && isThaiId) { failAt('field-paymethod', 'บัตรประชาชนไทย — จ่ายเงินสดไม่ได้ ต้องโอนเงินเท่านั้น'); return }

    // รูปบังคับ 4 อย่าง — บอกให้ชัดว่าขาดรูปไหน แล้วเลื่อนจอไปที่ช่องนั้นเลย กันพนักงานงงว่า "ครบแล้ว" ทั้งที่ฟอร์มยาวจนมองข้ามไปจุดใดจุดหนึ่ง
    const REQUIRED_PHOTO_LABELS: Record<string, string> = {
      id_card: 'รูปบัตรประชาชน/พาสปอร์ต', selfie: 'รูปคู่บัตรประชาชน',
      with_bike: 'รูปคู่รถ', payment: 'หลักฐานการชำระเงิน',
    }
    const missingPhotoKey = Object.keys(REQUIRED_PHOTO_LABELS).find(k => !photos[k as keyof PhotoState])
    if (missingPhotoKey) {
      failAt(`photo-${missingPhotoKey}`, `กรุณาแนบ${REQUIRED_PHOTO_LABELS[missingPhotoKey]}ด้วย`)
      return
    }

    // ชื่อผู้โอนในสลิปไม่ตรงกับบัตรประชาชน — บล็อกไว้ก่อน ต้องกดยืนยันแบบ Fast lane ถึงผ่านได้
    // (ระบบจะบันทึก log ไว้เป็นหลักฐานว่าใครยืนยันข้ามเมื่อไหร่)
    let slipMismatchOverridden = slipMismatchConfirmed
    if (paymentMethod === 'transfer' && slipNameMismatch && !slipMismatchOverridden) {
      const ok = confirm(
        `⚡ ชื่อในสลิปไม่ตรงกับบัตรประชาชน\n\n` +
        `บัตรประชาชน: ${customerName}\nผู้โอนเงิน: ${slipOcrName}\n\n` +
        `ยืนยันว่าตรวจสอบแล้วว่าเป็นเจ้าของบัตรตัวจริง (Fast lane — ระบบจะบันทึกไว้)?`
      )
      if (!ok) { setError('กรุณาตรวจสอบชื่อผู้โอนกับลูกค้าก่อนดำเนินการต่อ'); return }
      slipMismatchOverridden = true
      setSlipMismatchConfirmed(true)
    }

    // Lock is required for daily/onetime
    if (!isMonthlyContract && lockBike === null) {
      setLockError(true)
      failAt('lockSection', 'กรุณาเลือกว่าจะล็อครถหรือไม่')
      return
    }
    setLockError(false)
    setError('')
    setLoading(true)

    try {
      if (isMonthlyContract) {
        if (!mMonthlyRate || parseFloat(mMonthlyRate) <= 0) {
          failAt('field-monthly-rate', 'กรุณาใส่ราคาเช่าต่อเดือน')
          setLoading(false)
          return
        }
        const sendMonthlyPayload = (overrideBookingConflict: boolean) => fetch('/api/staff/monthly/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            bikeId: bike.id,
            staffId,
            customer: {
              name: customerName.trim(),
              phone: customerPhone.trim(),
              address: customerHotel.trim(),
              idCardNumber: idCardNumber.trim(),
              altContact: altContact.trim() || null,
            },
            startDate,
            paymentDay,
            monthlyRate:   parseFloat(mMonthlyRate),
            depositAmount: parseFloat(depositAmount) || 0,
            depositMethod,
            isForeignNoPhone,
            sendType,
            sendAddress: sendType === 'offsite' ? sendAddress.trim() : null,
            sendFee: sendFeeAmount,
            odometer:      odometer || '0',
            fuelFull,
            paymentMethod,
            photos,
            signature: signature ?? null,
            overrideBookingConflict,
            excludeBookingId: prefillBooking?.id ?? null,
            slipCustomerName: slipOcrName || null,
            slipNameMismatchConfirmed: slipNameMismatch && slipMismatchOverridden,
          }),
        })
        let res = await sendMonthlyPayload(false)
        let data = await res.json()
        // ชนคิวจองของลูกค้าคนอื่น — เสนอ Fast lane ให้ยืนยันทำต่อได้ (คิวนั้นจะไม่ถูกยกเลิก จะไปโผล่ในคิวมีปัญหาแทน)
        if (!res.ok && data.conflictBookingId) {
          const ok = confirm(`⚡ ${data.error}\n\nยืนยันใช้ Fast lane ทำต่อไหม?`)
          if (!ok) { return }
          res = await sendMonthlyPayload(true)
          data = await res.json()
        }
        if (!res.ok) { setError(data.error || 'เกิดข้อผิดพลาด'); return }
        clearDraft(DRAFT_KEY)
        clearServerDraft()
        setCreatedType('monthly')
        setFastLaneConflictId(data.fastLaneConflictId ?? null)
        setCreatedRentalId(data.rentalId ?? data.id ?? null)
        setCreatedPaymentId(data.paymentId ?? null)

      } else {
        const startDatetime = `${startDate}T${startTime}:00+07:00`
        const endDatetime   = `${endDate}T${endTime}:00+07:00`
        const sendPayload = (overrideBookingConflict: boolean) => fetch('/api/staff/rental/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            bikeId: bike.id,
            staffId,
            customer: {
              name:  customerName.trim(),
              phone: customerPhone.trim(),
              hotel: customerHotel.trim(),
              idCardNumber: idCardNumber.trim(),
              altContact: altContact.trim() || null,
            },
            startDatetime,
            endDatetime,
            dailyRate:     bike.daily_rate,
            totalDays,
            totalAmount,
            depositAmount: parseFloat(depositAmount) || 0,
            depositMethod,
            isForeignNoPhone,
            discount,
            paymentMethod,
            fuelFull,
            odometer:      odometer || '0',
            photos,
            signature: signature ?? null,
            lockBike:  lockBike ?? false,
            excludeBookingId: prefillBooking?.id ?? null,
            slipCustomerName: slipOcrName || null,
            slipNameMismatchConfirmed: slipNameMismatch && slipMismatchOverridden,
            returnType,
            returnAddress: returnType === 'offsite' ? returnAddress.trim() : null,
            returnFee: returnFeeAmount,
            sendType,
            sendAddress: sendType === 'offsite' ? sendAddress.trim() : null,
            sendFee: sendFeeAmount,
            overrideBookingConflict,
          }),
        })
        let res = await sendPayload(false)
        let data = await res.json()
        // ชนคิวจองของลูกค้าคนอื่น — เสนอ Fast lane ให้ยืนยันทำต่อได้ (คิวนั้นจะไม่ถูกยกเลิก จะไปโผล่ในคิวมีปัญหาแทน)
        let fastLaneConflictId: string | null = null
        if (!res.ok && data.conflictBookingId) {
          const ok = confirm(`⚡ ${data.error}\n\nยืนยันใช้ Fast lane ทำต่อไหม?`)
          if (!ok) { return }
          fastLaneConflictId = data.conflictBookingId
          res = await sendPayload(true)
          data = await res.json()
        }
        if (!res.ok) { setError(data.error || 'เกิดข้อผิดพลาด'); return }
        clearDraft(DRAFT_KEY)
        clearServerDraft()
        setCreatedType('daily')
        setCreatedRentalId(data.rentalId ?? data.id ?? null)
        setCreatedPaymentId(data.paymentId ?? null)
        setFastLaneConflictId(fastLaneConflictId)
        // คิวจองถูกปิดเป็น completed ฝั่ง server (rental/create) แล้ว — ไม่ต้องยิง booking/close ซ้ำ
      }
      // ล้าง client router cache ให้คิวจอง/งานค้างสดเมื่อย้อนกลับไป (กันคิวที่ส่งไปแล้วโผล่ค้าง)
      router.refresh()
    } catch {
      setError('เกิดข้อผิดพลาด ลองอีกครั้ง')
    } finally {
      setLoading(false)
    }
  }

  // ── Success ───────────────────────────────────────────────────────────────
  if (createdRentalId) {
    return <SuccessScreen rentalId={createdRentalId} paymentId={createdPaymentId} type={createdType} bikeId={bike.id} fastLaneConflictId={fastLaneConflictId} fuelFull={fuelFull} />
  }

  const headerBg = isMonthlyContract
    ? 'linear-gradient(135deg,#7c3aed,#111827)'
    : 'linear-gradient(135deg,#111827,#374151)'

  const freeWeeks = Math.floor(billingDays / 7)

  return (
    <div className="app-wrap">

      {missingToast && (
        <div role="alert" onClick={() => setMissingToast('')} style={{
          position: 'fixed', top: 12, left: 12, right: 12, zIndex: 1000, maxWidth: 520, margin: '0 auto',
          background: '#dc2626', color: '#fff', borderRadius: 12, padding: '12px 14px',
          fontSize: 15, fontWeight: 700, boxShadow: '0 6px 20px rgba(0,0,0,.25)', cursor: 'pointer',
        }}>
          ⚠️ ยังบันทึกไม่ได้ — {missingToast}
        </div>
      )}

      {/* Header */}
      <div className="app-header" style={{ background: headerBg }}>
        <Link href={`/staff/bikes/${bike.id}/menu`} className="app-header-back">←</Link>
        <div style={{ flex: 1 }}>
          <h1>ส่งรถ 🛵</h1>
          <div className="sub">{bike.license_plate} {bike.brand} {bike.model}</div>
        </div>
        <button type="button" onClick={handleAbandon} style={{
          background: 'rgba(255,255,255,.15)', color: '#fff', border: 'none', borderRadius: 8,
          padding: '6px 10px', fontSize: 12, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer',
          whiteSpace: 'nowrap',
        }}>
          ยกเลิกคันนี้
        </button>
      </div>

      <div className="section-pad">

        {/* Booking pre-fill banner */}
        {prefillBooking && (
          <div style={{
            background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '10px',
            padding: '10px 14px', marginBottom: '12px', fontSize: '13px', color: '#15803d',
          }}>
            📋 <strong>มาจากการจอง</strong> — ข้อมูลลูกค้าถูกกรอกล่วงหน้าแล้ว แก้ไขได้ตามต้องการ
            {isUpgradePrice && (
              <div style={{ marginTop: '4px', color: '#7c3aed', fontWeight: 700 }}>
                🎁 อัพเกรดรถ — คิดราคาตามใบจอง ฿{bookingRate!.toLocaleString()}/วัน (ปกติ ฿{bike.daily_rate.toLocaleString()})
              </div>
            )}
            {isCheaperActualPrice && (
              <div style={{ marginTop: '4px', color: '#16a34a', fontWeight: 700 }}>
                💚 คิดราคาคันที่ส่งจริง ฿{bike.daily_rate.toLocaleString()}/วัน (ถูกกว่าที่จองไว้ ฿{bookingRate!.toLocaleString()})
              </div>
            )}
          </div>
        )}

        {/* เตือนพนักงาน — ลูกค้าอาจถือใบจองรุ่นเดิมมา ทั้งที่ระบบเปลี่ยนรุ่นให้แล้วตอนแก้คิวมีปัญหา */}
        {prefillBooking?.original_requested_brand && prefillBooking?.original_requested_model &&
          (prefillBooking.original_requested_brand !== bike.brand || prefillBooking.original_requested_model !== bike.model) && (
          <div style={{
            background: '#fef2f2', border: '1.5px solid #dc2626', borderRadius: '10px',
            padding: '10px 14px', marginBottom: '12px', fontSize: '13px', color: '#dc2626',
          }}>
            ⚠️ <strong>เปลี่ยนรุ่นจากที่จองไว้</strong> — ลูกค้าจองมาเป็น {prefillBooking.original_requested_brand} {prefillBooking.original_requested_model}{' '}
            แต่ระบบเปลี่ยนเป็น {bike.brand} {bike.model} ให้แล้ว
            {prefillBooking.reassign_reason && (
              <div style={{ fontSize: '12px', marginTop: '4px', color: '#991b1b' }}>
                เหตุผล: {prefillBooking.reassign_reason}
              </div>
            )}
            <div style={{ fontSize: '12px', marginTop: '4px', color: '#991b1b' }}>
              แจ้งลูกค้าด้วยว่ามีการอัปเกรด/เปลี่ยนรุ่นให้ ถ้าลูกค้าถือใบจองเดิมมาจะได้ไม่งง
            </div>
          </div>
        )}

        {/* สัญญานี้เกิดที่ไหน — ใช้ภายในให้พนักงานกดเลือกเอง ไม่ใช่คำถามที่ต้องถามลูกค้า */}
        <div className="card" id="sec-sendType" style={{ borderTop: '3px solid #dc2626' }}>
          <div className="card-title">สัญญานี้เกิดที่ไหน *</div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" onClick={() => setSendType(sendType === 'shop' ? null : 'shop')} style={{
              flex: 1, padding: '10px', borderRadius: '10px',
              border: `2px solid ${sendType === 'shop' ? '#111827' : '#e5e7eb'}`,
              background: sendType === 'shop' ? '#f1f5f9' : '#fff',
              color: sendType === 'shop' ? '#111827' : '#6b7280',
              fontWeight: 700, fontSize: '14px', cursor: 'pointer', fontFamily: 'inherit',
            }}>🏠 หน้าร้าน</button>
            <button type="button" onClick={() => setSendType(sendType === 'offsite' ? null : 'offsite')} style={{
              flex: 1, padding: '10px', borderRadius: '10px',
              border: `2px solid ${sendType === 'offsite' ? '#0ea5e9' : '#e5e7eb'}`,
              background: sendType === 'offsite' ? '#f0f9ff' : '#fff',
              color: sendType === 'offsite' ? '#0369a1' : '#6b7280',
              fontWeight: 700, fontSize: '14px', cursor: 'pointer', fontFamily: 'inherit',
            }}>🛵 นอกสถานที่</button>
          </div>
          {sendType === 'offsite' && (
            <div style={{ marginTop: '10px' }}>
              <textarea className="field-input" rows={2}
                placeholder="เช่น โรงแรม ABC ห้อง 203 หรือปักหมุด/ลิงก์แผนที่"
                value={sendAddress} onChange={e => setSendAddress(e.target.value)}
                style={{ resize: 'none', marginBottom: '8px' }}
              />
              <label className="field-label">ค่าบริการ (฿) — มาตรฐานไม่เกิน 5 กม.</label>
              <input className="field-input" type="number" value={sendFee} onChange={e => setSendFee(e.target.value)} />
            </div>
          )}
        </div>

        {/* ① ข้อมูลลูกค้า */}
        <div className="card" style={{ borderTop: '3px solid #dc2626' }}>
          <StepTitle n={1}>ข้อมูลลูกค้า</StepTitle>
          <ScriptBox>รบกวนขอบัตรประชาชน กับโชว์หลักฐานการจองโรงแรมหน่อยค่ะ</ScriptBox>
          <div className="field-row" id="field-phone">
            <label className="field-label">เบอร์โทรศัพท์{isForeignNoPhone ? ' (ไม่บังคับ)' : ' *'}</label>
            <input className="field-input" type="tel" placeholder="081-234-5678"
              value={customerPhone}
              disabled={isForeignNoPhone}
              style={isForeignNoPhone ? { opacity: 0.5 } : undefined}
              onChange={e => setCustomerPhone(e.target.value)}
              onBlur={e => { if (!isForeignNoPhone) lookupCustomer(e.target.value) }}
            />
            <div onClick={() => setIsForeignNoPhone(v => !v)} style={{
              display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, padding: '10px 12px',
              background: '#f9fafb', border: '1.5px solid #e5e7eb', borderRadius: 10, cursor: 'pointer',
            }}>
              <div style={{
                width: 20, height: 20, borderRadius: 5, flexShrink: 0,
                border: `1.5px solid ${isForeignNoPhone ? '#dc2626' : '#d1d5db'}`,
                background: isForeignNoPhone ? '#dc2626' : 'transparent',
                display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 13,
              }}>{isForeignNoPhone && '✓'}</div>
              <span style={{ fontSize: 13, fontWeight: 600, color: '#374151' }}>🌍 ต่างชาติ ไม่มีเบอร์ไทย</span>
            </div>
            {isForeignNoPhone && (
              <div style={{ marginTop: 10 }}>
                <label className="field-label">ช่องทางติดต่ออื่น (LINE ID / WhatsApp) — ถ้ามี</label>
                <input className="field-input" type="text" placeholder="เช่น @kumabike หรือ +81 90-1234-5678"
                  value={altContact} onChange={e => setAltContact(e.target.value)} />
              </div>
            )}
          </div>
          <div className="field-row" id="field-name">
            <label className="field-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              ชื่อ - นามสกุล *
              {ocrLoading && <span style={{ fontSize: 11, color: '#6b7280', fontWeight: 400 }}>⏳ กำลังอ่านบัตร...</span>}
              {ocrDone    && <span style={{ fontSize: 11, color: '#16a34a', fontWeight: 400 }}>✓ อ่านชื่อแล้ว</span>}
              {ocrError   && <span style={{ fontSize: 11, color: '#dc2626', fontWeight: 400 }}>{ocrError}</span>}
            </label>
            <input className="field-input" type="text" placeholder="สมชาย ดีใจ"
              style={blacklistHit ? { borderColor: '#dc2626', background: '#fef2f2' } : undefined}
              value={customerName}
              onChange={e => { setCustomerName(e.target.value); setOcrDone(false); setOcrError(''); if (blacklistHit) setBlacklistHit(null) }}
              onBlur={e => checkBlacklist(e.target.value, customerPhone)} />
            {blacklistHit && (
              <div style={{
                marginTop: 6, padding: '10px 12px', borderRadius: 8,
                background: '#fef2f2', border: '1px solid #dc2626',
                color: '#dc2626', fontSize: 13, fontWeight: 700,
              }}>
                ⛔ บุคคลนี้ติดบัญชีแบล็คลิสต์ของร้าน ไม่สามารถเช่าได้
                {blacklistHit.reason && (
                  <div style={{ fontWeight: 400, fontSize: 12, marginTop: 2 }}>เหตุผล: {blacklistHit.reason}</div>
                )}
              </div>
            )}
          </div>
          <div className="field-row" id="field-idcard">
            <label className="field-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              เลขบัตรประชาชน / พาสปอร์ต *
              {idCardNumber && <span style={{ fontSize: 11, color: '#16a34a', fontWeight: 400 }}>✓ อ่านจากบัตรแล้ว — แก้ไขได้ถ้าอ่านผิด</span>}
            </label>
            <input className="field-input" type="text" placeholder="เช่น 1234567890123"
              value={idCardNumber}
              onChange={e => { setIdCardNumber(e.target.value); if (blacklistHit) setBlacklistHit(null) }}
              onBlur={e => checkBlacklist(customerName, customerPhone, e.target.value)} />
            {!idCardNumber && (
              <div style={{ fontSize: 12, color: '#6b7280', marginTop: 4 }}>
                จำเป็นต้องกรอก — อ่านจากบัตรอัตโนมัติไม่ได้ กรุณากรอกเอง ตรวจแบล็คลิสต์ 2 ชั้น (ชื่อ + เลขบัตร) กันเคสเปลี่ยนชื่อ
              </div>
            )}
          </div>
          <div className="field-row" id="field-student">
            <label className="field-label">🎓 เป็นนักศึกษาไหม *</label>
            <YesNoToggle
              value={isStudent}
              onYes={() => setIsStudent(true)} onNo={() => setIsStudent(false)}
              yesLabel="🎓 นักศึกษา" noLabel="บุคคลทั่วไป"
            />
            {isStudent === true && (
              <div style={{ marginTop: '10px' }} id="photo-student_id_card">
                <div style={{ fontSize: '12px', color: '#166534', marginBottom: '8px', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '8px', padding: '8px 12px' }}>
                  ✓ ฟรีมัดจำ — ขอถ่ายรูปบัตรนักศึกษาด้วยนะคะ
                </div>
                <PhotoUpload icon="🎓" hint="ถ่ายรูปหรืออัพโหลดบัตรนิสิต/นักศึกษา" folder={folder}
                  onUpload={setPhoto('student_id_card')} onRemove={clearPhoto('student_id_card')} />
              </div>
            )}
            {showUniversityQuestion && (
              <div style={{ marginTop: '10px' }} id="field-university">
                <label className="field-label">เป็นนักศึกษา {studentPromoUniversity} ไหม *</label>
                <YesNoToggle
                  value={studentUniversityAffiliation === null ? null : studentUniversityAffiliation === 'affiliated'}
                  onYes={() => setStudentUniversityAffiliation('affiliated')} onNo={() => setStudentUniversityAffiliation('other')}
                  yesLabel={`🎓 ${studentPromoUniversity}`} noLabel="มหาลัยอื่นๆ"
                />
                {studentUniversityAffiliation === 'affiliated' && (
                  <div style={{ marginTop: '8px', fontSize: '12px', color: '#166534', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '8px', padding: '8px 12px' }}>
                    ✓ เปิดราคานักศึกษาให้อัตโนมัติ — ลด ฿{studentDiscountPerDay.toLocaleString()}/วัน
                  </div>
                )}
                {studentUniversityAffiliation === 'other' && (
                  <div style={{ marginTop: '8px', fontSize: '12px', color: '#6b7280', background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: '8px', padding: '8px 12px' }}>
                    ไม่ร่วมโปรราคานักศึกษา จะเป็นราคาปกติ (แต่ยังฟรีมัดจำอยู่)
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="field-row" id="photo-id_card">
            <label className="field-label">📄 รูปบัตรประชาชน / พาสปอร์ต *</label>
            <PhotoUpload icon="🪪" hint="ถ่ายรูปหรืออัพโหลดบัตร" folder={folder}
              onUpload={handleIdCardUpload} onRemove={clearPhoto('id_card')} />
          </div>
          <div className="field-row" id="photo-selfie">
            <label className="field-label">🤳 รูปคู่บัตรประชาชน *</label>
            <PhotoUpload icon="🤳" hint="ลูกค้าถือบัตรให้เห็นหน้า" folder={folder}
              onUpload={setPhoto('selfie')} onRemove={clearPhoto('selfie')} />
          </div>
          <div className="field-row" id="field-accommodation">
            <label className="field-label">📎 มีหลักฐานที่พัก/โรงแรมไหม *</label>
            <YesNoToggle
              value={hasAccommodationProof}
              onYes={() => setHasAccommodationProof(true)} onNo={() => setHasAccommodationProof(false)}
              yesLabel="🏨 มีหลักฐาน" noLabel="🚫 ไม่มี"
            />
            {hasAccommodationProof === true && (
              <div style={{ marginTop: '10px' }} id="photo-accommodation_proof">
                <PhotoUpload icon="🏨" hint="ถ่ายรูปหรืออัพโหลดใบจอง/หน้าจอโรงแรม" folder={folder} quality="normal"
                  onUpload={setPhoto('accommodation_proof')} onRemove={clearPhoto('accommodation_proof')} />
              </div>
            )}
            {hasAccommodationProof === false && !isStudent && (
              <div style={{ marginTop: '10px', fontSize: '12px', color: '#991b1b', background: '#fef2f2', border: '1px solid #fca5a5', borderRadius: '8px', padding: '8px 12px' }}>
                จะเก็บมัดจำ 500 บาทแทนนะคะ (ไม่มีหลักฐานที่พัก)
              </div>
            )}
          </div>
          <div className="field-row" style={{ marginBottom: 0 }}>
            <label className="field-label">โรงแรม / ที่พัก</label>
            <input className="field-input" type="text" placeholder="Nap Park Hotel"
              value={customerHotel} onChange={e => setCustomerHotel(e.target.value)} />
          </div>
        </div>

        {/* ② ช่วงเวลาเช่า + ประเภทสัญญา + ล็อครถ */}
        <div className="card" id="sec-dates" style={{ borderTop: '3px solid #dc2626' }}>
          <StepTitle n={2}>ช่วงเวลาเช่า</StepTitle>
          {totalDays > 0 && (
            <ScriptBox>
              ทวนเวลานะคะ วันนี้ลูกค้ารับรถไป {totalDays} วัน ครบกำหนดคืนวันที่ {endDateThaiFmt} เวลา {endTime} นะคะ
              ถ้าเกินเวลาคิดค่าล่วงเวลาชั่วโมงละ 50 บาทค่ะ หากต้องการต่อเวลารบกวนแจ้งผ่านไลน์อีกครั้งนะคะ
            </ScriptBox>
          )}

          {/* รับรถ */}
          <div style={{ background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: '10px', padding: '10px 12px', marginBottom: '10px' }}>
            <div style={{ fontSize: '12px', fontWeight: 700, color: '#111827', marginBottom: '8px' }}>🛵 รับรถ</div>
            <input className="field-input" type="date" style={{ marginBottom: '8px' }}
              value={startDate} onChange={e => setStartDate(e.target.value)} />
            <div style={{ display: 'flex', gap: '8px' }}>
              <select
                className="field-input" style={{ flex: 1 }}
                value={startTime.split(':')[0] ?? '08'}
                onChange={e => setStartTime(e.target.value + ':' + (startTime.split(':')[1] ?? '00'))}
              >
                {Array.from({ length: 24 }, (_, i) => i.toString().padStart(2, '0')).map(h => (
                  <option key={h} value={h}>{h} น.</option>
                ))}
              </select>
              <select
                className="field-input" style={{ flex: 1 }}
                value={startTime.split(':')[1] ?? '00'}
                onChange={e => setStartTime((startTime.split(':')[0] ?? '08') + ':' + e.target.value)}
              >
                {['00', '15', '30', '45'].map(m => (
                  <option key={m} value={m}>{m} นาที</option>
                ))}
              </select>
            </div>
          </div>

          {/* คืนรถ */}
          <div style={{
            background: atMaxReturnCap ? '#fef2f2' : '#f9fafb',
            border: `1px solid ${atMaxReturnCap ? '#fecaca' : '#e5e7eb'}`,
            borderRadius: '10px', padding: '10px 12px',
          }}>
            <div style={{ fontSize: '12px', fontWeight: 700, color: atMaxReturnCap ? '#dc2626' : '#111827', marginBottom: '8px' }}>
              🏁 คืนรถ {atMaxReturnCap && '🔒 ชนเพดานสูงสุด'}
            </div>
            <input className="field-input" type="date" style={{ marginBottom: '8px' }}
              value={endDate}
              onChange={e => setEndDate(e.target.value)} />
            <div style={{ display: 'flex', gap: '8px' }}>
              <select
                className="field-input" style={{ flex: 1 }}
                value={endTime.split(':')[0] ?? '08'}
                onChange={e => setEndTime(e.target.value + ':' + (endTime.split(':')[1] ?? '00'))}
              >
                {Array.from({ length: 24 }, (_, i) => i.toString().padStart(2, '0')).map(h => (
                  <option key={h} value={h}>{h} น.</option>
                ))}
              </select>
              <select
                className="field-input" style={{ flex: 1 }}
                value={endTime.split(':')[1] ?? '00'}
                onChange={e => setEndTime((endTime.split(':')[0] ?? '08') + ':' + e.target.value)}
              >
                {['00', '15', '30', '45'].map(m => (
                  <option key={m} value={m}>{m} นาที</option>
                ))}
              </select>
            </div>
          </div>

          <div style={{ fontSize: '11px', color: '#9ca3af', marginTop: '6px' }}>
            ปรับเวลาคืนเองได้ — เช่าคืนวันเดียวกันได้ (นับราคาขั้นต่ำ 1 วัน) ค่าล่วงเวลานอกเหนือกำหนดคำนวณตอนรับรถคืนอัตโนมัติ
          </div>

          {nextBooking && maxReturnMs != null && !maxReturnUnlocked && (
            <div style={{
              marginTop: '12px',
              background: atMaxReturnCap ? '#fef2f2' : '#fffbeb',
              border: `1px solid ${atMaxReturnCap ? '#dc2626' : '#fcd34d'}`,
              borderRadius: '10px', padding: '10px 14px', fontSize: '13px',
              color: atMaxReturnCap ? '#dc2626' : '#92400e',
            }}>
              <strong>{atMaxReturnCap ? '⛔ ชนเพดานคืนรถสูงสุดแล้ว' : '📌 เพดานคืนรถสูงสุด'}: {new Date(maxReturnMs).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</strong>
              <div style={{ fontSize: '12px', marginTop: '4px' }}>
                คิวจองถัดไปของรถคันนี้ {nextBooking.booking_ref} — คุณ{nextBooking.customer_name} รับรถ{' '}
                {new Date(nextBooking.start_datetime).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                {' '}(เผื่อเตรียมรถ 3 ชม.) — ปรับเวลาคืนตามปกติเกินไม่ได้
              </div>
              <button
                type="button"
                onClick={() => setMaxReturnUnlocked(true)}
                style={{
                  marginTop: '8px', background: '#eff6ff', color: '#2563eb', border: '1px solid #bfdbfe',
                  borderRadius: '8px', padding: '7px 12px', fontSize: '12px', fontWeight: 700,
                  cursor: 'pointer', fontFamily: 'inherit',
                }}
              >
                ⚡ ปลดล็อกเพดาน — รับดีลนี้ทั้งที่ชนคิว (Fast lane)
              </button>
            </div>
          )}
          {nextBooking && maxReturnUnlocked && (
            <div style={{
              marginTop: '12px', background: '#eff6ff', border: '1px solid #bfdbfe',
              borderRadius: '10px', padding: '10px 14px', fontSize: '13px', color: '#2563eb',
            }}>
              <strong>⚡ ปลดล็อกเพดานแล้ว — กำหนดคืนได้อิสระ</strong>
              <div style={{ fontSize: '12px', marginTop: '4px' }}>
                ถ้ากำหนดคืนไปชนคิวจอง {nextBooking.booking_ref} จริง ระบบจะให้ยืนยัน Fast lane อีกครั้งตอนกดส่งรถ — คิวนั้นจะไม่ถูกยกเลิก จะไปโผล่ในคิวมีปัญหาแทน
              </div>
            </div>
          )}
        </div>

        {/* จุดคืนรถ — optional, ให้พนักงานกะอื่นรู้ว่าต้องไปรับที่ไหนตอนถึงกำหนดคืน */}
        {!isMonthlyContract && (
          <div className="card">
            <div className="card-title">จุดคืนรถ</div>
            <ScriptBox>วันคืนรถ ลูกค้าสะดวกมาคืนที่ร้าน หรือไปรับนอกสถานที่ค่ะ นอกสถานที่จะมีค่าบริการนะคะ</ScriptBox>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button onClick={() => setReturnType(returnType === 'shop' ? null : 'shop')} style={{
                flex: 1, padding: '10px', borderRadius: '10px',
                border: `2px solid ${returnType === 'shop' ? '#111827' : '#e5e7eb'}`,
                background: returnType === 'shop' ? '#f1f5f9' : '#fff',
                color: returnType === 'shop' ? '#111827' : '#6b7280',
                fontWeight: 700, fontSize: '14px', cursor: 'pointer', fontFamily: 'inherit',
              }}>🏠 คืนที่ร้าน</button>
              <button onClick={() => setReturnType(returnType === 'offsite' ? null : 'offsite')} style={{
                flex: 1, padding: '10px', borderRadius: '10px',
                border: `2px solid ${returnType === 'offsite' ? '#0ea5e9' : '#e5e7eb'}`,
                background: returnType === 'offsite' ? '#f0f9ff' : '#fff',
                color: returnType === 'offsite' ? '#0369a1' : '#6b7280',
                fontWeight: 700, fontSize: '14px', cursor: 'pointer', fontFamily: 'inherit',
              }}>🛵 คืนที่อื่น</button>
            </div>
            {returnType === 'offsite' && (
              <div style={{ marginTop: '10px' }}>
                <textarea className="field-input" rows={2}
                  placeholder="เช่น โรงแรม ABC ห้อง 203 หรือปักหมุด/ลิงก์แผนที่"
                  value={returnAddress} onChange={e => setReturnAddress(e.target.value)}
                  style={{ resize: 'none', marginBottom: '8px' }}
                />
                <label className="field-label">ค่าบริการ (฿) — มาตรฐานไม่เกิน 5 กม.</label>
                <input className="field-input" type="number" value={returnFee} onChange={e => setReturnFee(e.target.value)} />
                <div style={{ fontSize: '12px', color: '#6b7280', marginTop: '4px' }}>
                  เลือกตรงนี้เฉพาะกรณีลูกค้ามั่นใจแล้วอยากจ่ายจบเลย — ถ้ายังไม่มั่นใจ ไม่ต้องเลือกอะไร จะไปถามใหม่ตอนไปรับคืนแทน
                </div>
              </div>
            )}
            {returnType !== 'offsite' && (
              <div style={{ fontSize: '12px', color: '#9ca3af', marginTop: '8px' }}>
                ยังไม่มั่นใจก็ข้ามได้ — จะไปถามคำถามนี้ใหม่ตอนไปรับคืนแทน
              </div>
            )}
          </div>
        )}

        {/* ประเภทสัญญา — long rental only */}
        {isLongRental && (
          <div style={{
            background: 'linear-gradient(135deg,#7c3aed,#111827)',
            borderRadius: '14px', padding: '16px', marginBottom: '12px', color: '#fff',
          }}>
            <div style={{ fontSize: '14px', fontWeight: 800, marginBottom: '4px' }}>
              🗓️ เช่าระยะยาว — เลือกรูปแบบ
            </div>
            <div style={{ fontSize: '12px', opacity: .8, marginBottom: '14px' }}>
              เช่า {totalDays} วัน — ต้องการสัญญาแบบไหน?
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              {(['onetime', 'monthly'] as const).map(t => (
                <button key={t} onClick={() => setContractType(t)} style={{
                  border: `2px solid ${contractType === t ? 'rgba(255,255,255,.9)' : 'rgba(255,255,255,.3)'}`,
                  borderRadius: '10px', padding: '12px 10px', textAlign: 'center', cursor: 'pointer',
                  background: contractType === t ? 'rgba(255,255,255,.25)' : 'rgba(255,255,255,.1)',
                  color: '#fff', fontFamily: 'inherit',
                }}>
                  <div style={{ fontSize: '22px', marginBottom: '4px' }}>{t === 'onetime' ? '💳' : '📋'}</div>
                  <div style={{ fontSize: '12px', fontWeight: 800 }}>
                    {t === 'onetime' ? 'จ่ายครั้งเดียว' : 'สัญญารายเดือน'}
                  </div>
                  <div style={{ fontSize: '10px', opacity: .8, marginTop: '2px' }}>
                    {t === 'onetime' ? 'คิดตามสูตรปกติ' : 'จ่ายทุกเดือน'}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* รายละเอียดสัญญารายเดือน */}
        {isMonthlyContract && (
          <div className="card">
            <div className="card-title">รายละเอียดสัญญารายเดือน</div>
            <ScriptBox>ทวนนะคะ ราคาเดือนละ {(parseFloat(mMonthlyRate) || 0).toLocaleString()} บาท เก็บเงินทุกวันที่ {paymentDay} ของเดือนนะคะ</ScriptBox>
            <div className="field-row" id="field-monthly-rate">
              <label className="field-label">ราคาต่อเดือน (บาท) *</label>
              <input className="field-input" type="number" placeholder="2590"
                value={mMonthlyRate} onChange={e => setMMonthlyRate(e.target.value)} />
            </div>
            <div className="field-row" style={{ marginBottom: 0 }}>
              <label className="field-label">ครบกำหนดชำระทุกวันที่</label>
              <div style={{
                background: '#f0fdf4', border: '1.5px solid #bbf7d0', borderRadius: '10px',
                padding: '12px 14px', display: 'flex', alignItems: 'center', gap: '10px',
              }}>
                <span style={{ fontSize: '20px' }}>📅</span>
                <div>
                  <div style={{ fontSize: '16px', fontWeight: 800, color: '#15803d' }}>วันที่ {paymentDay}</div>
                  <div style={{ fontSize: '11px', color: '#6b7280', marginTop: '2px' }}>
                    ของทุกเดือน — ตามวันเริ่มสัญญา
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Monthly: auto-lock notice */}
        {isMonthlyContract && (
          <div style={{
            background: '#f1f5f9', border: '1px solid #e5e7eb', borderRadius: '12px',
            padding: '12px 14px', marginBottom: '12px', fontSize: '13px', color: '#111827',
          }}>
            🔒 รถจะถูกล็อคอัตโนมัติ — ไม่ปรากฏในการค้นหาจนกว่าจะกด &quot;สิ้นสุดสัญญา&quot;
          </div>
        )}

        {/* ล็อครถ (daily / onetime only) */}
        {!isMonthlyContract && (
          <div className="card" id="lockSection">
            <div className="card-title">
              🔒 ต้องการล็อคผลการค้นหาหรือไม่{' '}
              <span style={{ color: '#dc2626' }}>*</span>
            </div>
            <div style={{ fontSize: '12px', color: '#6b7280', marginBottom: '12px' }}>
              กรุณาเลือกอย่างใดอย่างหนึ่ง — ถ้าไม่เลือกจะบันทึกไม่ได้
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <button onClick={() => { setLockBike(true); setLockError(false) }} style={{
                border: `2px solid ${lockBike === true ? '#ef4444' : '#e5e7eb'}`,
                borderRadius: '12px', padding: '16px 10px', textAlign: 'center', cursor: 'pointer',
                background: lockBike === true ? '#fef2f2' : '#f9fafb',
                color: lockBike === true ? '#dc2626' : '#374151', fontFamily: 'inherit',
              }}>
                <div style={{ fontSize: '28px', marginBottom: '6px' }}>🔒</div>
                <div style={{ fontSize: '14px', fontWeight: 800 }}>ล็อครถ</div>
                <div style={{ fontSize: '11px', opacity: .65, marginTop: '4px', lineHeight: 1.4 }}>
                  ซ่อนจากการค้นหา<br />จนกว่าจะรับรถคืน
                </div>
              </button>
              <button onClick={() => { setLockBike(false); setLockError(false) }} style={{
                border: `2px solid ${lockBike === false ? '#22c55e' : '#e5e7eb'}`,
                borderRadius: '12px', padding: '16px 10px', textAlign: 'center', cursor: 'pointer',
                background: lockBike === false ? '#f0fdf4' : '#f9fafb',
                color: lockBike === false ? '#15803d' : '#374151', fontFamily: 'inherit',
              }}>
                <div style={{ fontSize: '28px', marginBottom: '6px' }}>🔓</div>
                <div style={{ fontSize: '14px', fontWeight: 800 }}>ไม่ล็อค</div>
                <div style={{ fontSize: '11px', opacity: .65, marginTop: '4px', lineHeight: 1.4 }}>
                  รถยังแสดงในระบบ<br />ตามปกติ
                </div>
              </button>
            </div>
            {lockError && (
              <div style={{
                marginTop: '10px', background: '#fef2f2', border: '1px solid #fecaca',
                borderRadius: '8px', padding: '8px 12px', fontSize: '12px', color: '#dc2626',
              }}>
                ⚠️ กรุณาเลือกว่าต้องการล็อครถหรือไม่
              </div>
            )}
          </div>
        )}

        {/* ③ โปรโมชั่น — โชว์เฉพาะตอนมีโปรราคานักศึกษาตั้งค่าไว้แล้ว รถคันนี้ร่วมรายการ และสาขาไม่ได้ตั้งชื่อมหาลัยไว้ (ถ้าตั้งไว้ ตอบคำถามในขั้นตอน 1 ไปแล้ว ผูกโปรอัตโนมัติ ไม่ต้องถามซ้ำ) */}
        {isStudent && studentPromoConfig && studentPromoEligible && !showUniversityQuestion && (
          <div className="card" style={{ borderTop: '3px solid #dc2626' }}>
            <StepTitle n={3}>โปรโมชั่นราคานักศึกษา</StepTitle>
            <ScriptBox>เช็คบัตรนักศึกษาที่แนบไว้แล้วให้หน่อยค่ะ ว่าเข้าเงื่อนไขโปรไหม ถ้าใช่เปิดราคานักศึกษาให้ได้เลยค่ะ</ScriptBox>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button onClick={() => setStudentPromo(false)} style={{
                flex: 1, padding: '10px', borderRadius: '10px',
                border: `2px solid ${!studentPromo ? '#374151' : '#e5e7eb'}`,
                background: !studentPromo ? '#f1f5f9' : '#fff',
                color: !studentPromo ? '#111827' : '#6b7280',
                fontWeight: 700, fontSize: '14px', cursor: 'pointer', fontFamily: 'inherit',
              }}>ราคาปกติ</button>
              <button onClick={() => setStudentPromo(true)} style={{
                flex: 1, padding: '10px', borderRadius: '10px',
                border: `2px solid ${studentPromo ? '#7c3aed' : '#e5e7eb'}`,
                background: studentPromo ? '#f5f3ff' : '#fff',
                color: studentPromo ? '#7c3aed' : '#6b7280',
                fontWeight: 700, fontSize: '14px', cursor: 'pointer', fontFamily: 'inherit',
              }}>🎓 ราคานักศึกษา</button>
            </div>
            {studentPromo && (
              <div style={{ marginTop: '10px', background: '#f1f5f9', border: '1px solid #e5e7eb', borderRadius: '8px', padding: '8px 12px', fontSize: '12px', color: '#111827' }}>
                ลด ฿{studentDiscountPerDay.toLocaleString()}/วัน จากราคารายวันปกติ — ไม่รวมค่าเช่ารายเดือน
                {photos.student_id_card && <span> — ใช้รูปบัตรนักศึกษาที่แนบไว้แล้วในขั้นตอน 1</span>}
              </div>
            )}
          </div>
        )}

        {/* เป็นนักศึกษาแต่คันนี้ไม่เข้าเงื่อนไขโปรที่สาขาอื่นตั้งไว้ — บอกพนักงานไว้เผื่อลูกค้าถาม */}
        {isStudent && studentPromoConfig && !studentPromoEligible && (
          <ScriptBox>รุ่นนี้ไม่ร่วมโปรราคานักศึกษา จะเป็นราคาปกตินะคะ (แต่ยังฟรีมัดจำอยู่)</ScriptBox>
        )}

        {/* ช่วงเทศกาล — คิดราคาเต็ม ไม่รวมโปร */}
        {festivalHit && totalDays > 0 && (
          <div style={{
            background: '#fff7ed', border: '1px solid #fdba74', borderRadius: '12px',
            padding: '12px 14px', marginBottom: '12px', color: '#9a3412', fontSize: '13px', fontWeight: 600,
          }}>
            🎉 ช่วงเทศกาล <strong>{festivalHit.label}</strong> — คิดราคาเต็ม ไม่รวมโปร (ไม่มีวันฟรี 7 วันจ่าย {promoPayDays} วัน และไม่มีราคานักศึกษา)
          </div>
        )}

        {/* Price hero */}
        {totalDays > 0 && (
          <div style={{
            background: isMonthlyContract
              ? 'linear-gradient(135deg,#7c3aed,#111827)'
              : 'linear-gradient(135deg,#111827,#111827)',
            borderRadius: '16px', padding: '18px 16px', marginBottom: '12px', color: '#fff',
          }}>
            <div style={{ fontSize: '12px', opacity: .8, marginBottom: '4px' }}>
              ยอดที่ต้องชำระวันนี้ {isMonthlyContract ? '(รายเดือน)' : `(${totalDays} วัน)`}
            </div>
            <div style={{ fontSize: '36px', fontWeight: 900, letterSpacing: '-1px', marginBottom: '6px' }}>
              ฿{grandTotalToday.toLocaleString()}
            </div>
            <div style={{ fontSize: '13px', opacity: .9, marginBottom: '8px' }}>
              ค่าเช่า ฿{(isMonthlyContract ? Number(mMonthlyRate || 0) : totalAmount).toLocaleString()}
              {' + '}มัดจำ ฿{(parseFloat(depositAmount) || 0).toLocaleString()}
              {sendFeeAmount > 0 && <>{' + '}ค่าส่ง ฿{sendFeeAmount.toLocaleString()}</>}
              {returnFeeAmount > 0 && <>{' + '}ค่ารับคืน ฿{returnFeeAmount.toLocaleString()}</>}
            </div>
            <div style={{ fontSize: '12px', opacity: .75 }}>
              {isMonthlyContract
                ? `จากนั้นจ่ายทุกวันที่ ${paymentDay} ของเดือน`
                : isLongRental
                  ? `${longResult?.months.length ?? 0} เดือน + ${longResult?.remainDays ?? 0} วัน • คิดตามสูตร`
                  : `฿${ndr.toLocaleString()}/วัน × ${shortResult?.calcDays ?? totalDays} วัน`
                      + (freeWeeks > 0 ? ` (ฟรี ${freeWeeks * 2} วัน)` : '')}
            </div>

            {/* Breakdown — long rental onetime */}
            {!isMonthlyContract && isLongRental && longResult && (
              <div style={{ marginTop: '12px', paddingTop: '12px', borderTop: '1px solid rgba(255,255,255,.2)' }}>
                {longResult.months.map((m, i) => (
                  <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '6px' }}>
                    <span style={{ opacity: .8 }}>📅 เดือน {i + 1} ({m.days} วัน)</span>
                    <span style={{ fontWeight: 700 }}>฿{m.price.toLocaleString()}</span>
                  </div>
                ))}
                {longResult.remainDays > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '6px' }}>
                    <span style={{ opacity: .8 }}>
                      📆 เศษ {longResult.remainDays} วัน (คิด {longResult.calcRemainDays} วัน × ฿{ndr})
                    </span>
                    <span style={{ fontWeight: 700 }}>฿{longResult.remainPrice.toLocaleString()}</span>
                  </div>
                )}
                {discount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '6px' }}>
                    <span style={{ opacity: .8 }}>🎓 ส่วนลดนักศึกษา</span>
                    <span style={{ fontWeight: 700 }}>-฿{discount.toLocaleString()}</span>
                  </div>
                )}
                {overtimeEstimate > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '6px' }}>
                    <span style={{ opacity: .8 }}>⏱ เกินขอบเขตวัน {excessHours} ชม.</span>
                    <span style={{ fontWeight: 700 }}>+฿{overtimeEstimate.toLocaleString()}</span>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', paddingTop: '8px', marginTop: '4px', borderTop: '1px solid rgba(255,255,255,.2)' }}>
                  <span>รวมสุทธิ</span>
                  <span style={{ fontWeight: 900 }}>฿{totalAmount.toLocaleString()}</span>
                </div>
              </div>
            )}

            {/* Breakdown — short rental */}
            {!isLongRental && shortResult && (freeWeeks > 0 || discount > 0 || overtimeEstimate > 0) && (
              <div style={{ marginTop: '12px', paddingTop: '12px', borderTop: '1px solid rgba(255,255,255,.2)' }}>
                {freeWeeks > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '6px' }}>
                    <span style={{ opacity: .8 }}>🎁 ฟรี {freeWeeks * 2} วัน ({freeWeeks} สัปดาห์ × 2 วัน)</span>
                    <span style={{ fontWeight: 700 }}>—</span>
                  </div>
                )}
                {discount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: overtimeEstimate > 0 ? '6px' : '0' }}>
                    <span style={{ opacity: .8 }}>🎓 ลดนักศึกษา ({shortResult.calcDays} วัน × ฿50)</span>
                    <span style={{ fontWeight: 700 }}>-฿{discount.toLocaleString()}</span>
                  </div>
                )}
                {overtimeEstimate > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '0' }}>
                    <span style={{ opacity: .8 }}>⏱ เกินขอบเขตวัน {excessHours} ชม.</span>
                    <span style={{ fontWeight: 700 }}>+฿{overtimeEstimate.toLocaleString()}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ④ การชำระเงิน */}
        <div className="card" style={{ borderTop: '3px solid #dc2626' }}>
          <StepTitle n={4}>การชำระเงิน</StepTitle>
          <ScriptBox>
            ยอดที่ต้องชำระวันนี้ทั้งหมด {grandTotalToday.toLocaleString()} บาท รวมมัดจำ {(parseFloat(depositAmount) || 0).toLocaleString()} บาทนะคะ
            ทางร้านรับเงินโอนเท่านั้นนะคะ รบกวนชื่อผู้โอนตรงกับบัตรประชาชน
          </ScriptBox>

          <div className="field-row">
            <label className="field-label">วิธีมัดจำ</label>
            {isStudent ? (
              <div style={{
                background: '#f0fdf4', border: '1.5px solid #bbf7d0', borderRadius: '10px',
                padding: '12px 14px', fontSize: '13px', color: '#166534', fontWeight: 700,
              }}>
                🔒 ล็อคไว้ — นักศึกษา ฟรีมัดจำ ไม่ต้องเลือกวิธีมัดจำ
              </div>
            ) : (
              <>
                <YesNoToggle
                  value={depositMethod === 'id_card' ? true : depositMethod === 'cash' ? false : null}
                  onYes={() => setDepositMethod('id_card')} onNo={() => setDepositMethod('cash')}
                  yesLabel="🪪 วางบัตรประชาชน" noLabel="💵 เงินสด/โอน"
                  disabledYes={isLongTermDeposit}
                />
                {isLongTermDeposit && (
                  <div style={{ fontSize: '12px', color: '#6b7280', marginTop: '6px' }}>
                    เช่า 7 วันขึ้นไป/รายเดือน วางบัตรแทนมัดจำไม่ได้ ต้องเก็บเป็นเงินสด/โอนเท่านั้น
                  </div>
                )}
              </>
            )}
          </div>

          <div style={{
            background: isStudent ? '#f0fdf4' : depositMethod === 'id_card' ? '#eff6ff' : '#fef2f2',
            border: `1px solid ${isStudent ? '#bbf7d0' : depositMethod === 'id_card' ? '#93c5fd' : '#fca5a5'}`,
            borderRadius: '10px', padding: '9px 12px', marginBottom: '14px',
            fontSize: '13px', fontWeight: 700,
            color: isStudent ? '#166534' : depositMethod === 'id_card' ? '#1d4ed8' : '#991b1b',
          }}>
            {isStudent
              ? `🎓 มัดจำ ฿0 — ${depositReason}`
              : depositMethod === 'id_card'
                ? '🪪 วางบัตรประชาชนแทนมัดจำ — ไม่เก็บเงิน อย่าลืมเตรียมคืนบัตรตอนลูกค้ามาคืนรถ'
                : `มัดจำ ฿${(parseFloat(depositAmount) || 0).toLocaleString()} — ${depositReason} (แก้เลขเองได้ถ้าจำเป็น)`}
          </div>

          <div className="field-row" id="field-paymethod">
            <label className="field-label">วิธีชำระ</label>
            <div style={{ display: 'flex', gap: '8px', marginTop: '6px' }}>
              {(['cash', 'transfer'] as const).map(m => {
                const disabled = m === 'cash' && isThaiId
                return (
                  <button key={m} disabled={disabled} onClick={() => setPaymentMethod(m)} style={{
                    padding: '7px 18px', borderRadius: '20px', border: '1.5px solid',
                    fontSize: '13px', cursor: disabled ? 'not-allowed' : 'pointer', fontWeight: 600, fontFamily: 'inherit',
                    background: paymentMethod === m ? '#111827' : '#fff',
                    color: disabled ? '#d1d5db' : paymentMethod === m ? '#fff' : '#6b7280',
                    borderColor: paymentMethod === m ? '#111827' : '#e5e7eb',
                    opacity: disabled ? 0.6 : 1,
                  }}>
                    {m === 'cash' ? '💵 เงินสด' : '📱 สลิปโอน'}
                  </button>
                )
              })}
            </div>
            {isThaiId && (
              <div style={{ fontSize: '12px', color: '#6b7280', marginTop: '6px' }}>
                บัตรประชาชนไทย — จ่ายเงินสดไม่ได้ ต้องโอนเงินอย่างเดียว
              </div>
            )}
          </div>

          {/* QR รับเงิน — ตั้งค่าได้ที่หน้าตั้งค่าร้าน แยกรายวัน/รายเดือน ไม่ตั้งไว้ก็ไม่โชว์อะไร */}
          {(isMonthlyContract ? qrMonthlyUrl : qrDailyUrl) && (
            <div style={{ textAlign: 'center', padding: '14px', background: '#f9fafb', borderRadius: '10px', marginBottom: '12px' }}>
              <div style={{ fontSize: '13px', color: '#6b7280', fontWeight: 600, marginBottom: '2px' }}>ยอดที่ต้องโอน</div>
              <div style={{ fontSize: '28px', fontWeight: 900, color: '#111827', marginBottom: '10px' }}>
                ฿{grandTotalToday.toLocaleString()}
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={(isMonthlyContract ? qrMonthlyUrl : qrDailyUrl) ?? ''}
                alt="QR รับเงิน"
                style={{ maxWidth: '260px', width: '100%', height: 'auto', borderRadius: '8px' }}
              />
              <div style={{
                marginTop: '12px', background: '#dc2626', color: '#fff', borderRadius: '10px',
                padding: '10px 12px', fontSize: '15px', fontWeight: 800, lineHeight: 1.4,
              }}>
                ⚠️ ชื่อผู้โอนต้องตรงกับบัตรประชาชนเท่านั้น
              </div>
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <div className="field-row" style={{ marginBottom: 0 }}>
              <label className="field-label">แก้ไขมัดจำ (฿) — ถ้าจำเป็น</label>
              <input className="field-input" type="number" placeholder="1000"
                disabled={depositMethod === 'id_card'}
                style={depositMethod === 'id_card' ? { background: '#f3f4f6', color: '#9ca3af' } : undefined}
                value={depositAmount} onChange={e => setDepositAmount(e.target.value)} />
            </div>
            <div className="field-row" style={{ marginBottom: 0 }} id="photo-payment">
              <label className="field-label">
                💳 หลักฐานการชำระ{' '}
                {slipOcrLoading && <span style={{ fontSize: 11, color: '#6b7280', fontWeight: 400 }}>⏳ กำลังอ่านสลิป...</span>}
              </label>
              <PhotoUpload
                icon={paymentMethod === 'cash' ? '💵' : '📱'}
                hint={paymentMethod === 'cash' ? 'ถ่ายรูปเงินสด' : 'อัพโหลดสลิป'}
                folder={folder}
                onUpload={paymentMethod === 'transfer' ? handlePaymentSlipUpload : setPhoto('payment')}
                onRemove={() => { clearPhoto('payment')(); setSlipOcrName('') }}
              />
            </div>
          </div>
          {slipNameMismatch && (
            <div style={{
              background: '#fef2f2', border: '1.5px solid #fecaca', borderRadius: '10px',
              padding: '10px 14px', marginTop: '10px', fontSize: '13px', color: '#dc2626',
            }}>
              <strong>⚠️ ชื่อในสลิปไม่ตรงกับบัตรประชาชน</strong>
              <div style={{ fontSize: '12px', marginTop: '6px', lineHeight: 1.6 }}>
                🪪 บัตรประชาชน: <strong>{customerName}</strong><br />
                💳 ผู้โอน: <strong>{slipOcrName}</strong>
              </div>
              <div style={{ fontSize: '12px', marginTop: '4px', color: '#991b1b' }}>
                โปรดตรวจสอบกับลูกค้าก่อนดำเนินการต่อ
              </div>
            </div>
          )}
        </div>

        {/* ⑤ ลายเซ็นลูกค้า */}
        <div className="card" style={{ borderTop: '3px solid #dc2626' }}>
          <StepTitle n={5}>ลายเซ็นลูกค้า</StepTitle>
          <ScriptBox>รบกวนลูกค้าเซ็นชื่อยืนยันในสัญญาด้วยค่ะ</ScriptBox>
          {signature ? (
            <div style={{ position: 'relative' }}>
              <img src={signature} alt="ลายเซ็น" style={{ width: '100%', borderRadius: '10px', border: '1px solid #e5e7eb', background: '#fff' }} />
              <button onClick={() => setShowSignPad(true)} style={{
                position: 'absolute', bottom: '8px', right: '8px',
                background: '#0ea5e9', color: '#fff', border: 'none',
                borderRadius: '8px', padding: '6px 12px', fontSize: '12px', cursor: 'pointer',
              }}>
                เซ็นใหม่
              </button>
            </div>
          ) : (
            <div className="sign-area" onClick={() => setShowSignPad(true)} style={{ cursor: 'pointer' }}>
              ✏️ แตะเพื่อเซ็นชื่อ
            </div>
          )}
        </div>

        {showSignPad && (
          <SignaturePad onSave={handleSaveSignature} onClose={() => setShowSignPad(false)} />
        )}

        {/* ⑥ ไลน์ร้าน — ตั้งค่าได้ที่หน้าตั้งค่าร้าน แยกต่อสาขา ไม่ตั้งไว้ก็ไม่โชว์ */}
        {(lineQrUrl || lineId) && (
          <div className="card" style={{ borderTop: '3px solid #06c755' }}>
            <StepTitle n={6}>ไลน์ร้าน</StepTitle>
            <div style={{
              background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '10px',
              padding: '10px 14px', marginBottom: '14px', fontSize: '13px', color: '#166534', fontWeight: 600,
            }}>
              📱 อย่าลืม! ให้ลูกค้าแอดไลน์ร้าน + ทักทายอย่างน้อย 1 ครั้ง จะได้มีช่องทางติดต่อลูกค้าไว้
            </div>
            {lineQrUrl && (
              <div style={{ textAlign: 'center', marginBottom: lineId ? '12px' : 0 }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={lineQrUrl} alt="QR ไลน์ร้าน" style={{ maxWidth: '220px', width: '100%', height: 'auto', borderRadius: '8px' }} />
              </div>
            )}
            {lineId && (
              <div style={{ textAlign: 'center', fontSize: '14px', fontWeight: 700, color: '#111827' }}>
                LINE ID: {lineId}
              </div>
            )}
          </div>
        )}

        {/* WhatsApp ร้าน — ซ่อนไว้ ต้องกดถึงจะแสดง (ใช้น้อยกว่าไลน์) */}
        {(whatsappQrUrl || whatsappNumber) && (
          <div className="card" style={{ borderTop: '3px solid #25d366' }}>
            <button
              onClick={() => setShowWhatsapp(v => !v)}
              style={{
                background: 'none', border: 'none', color: '#166534', fontSize: '14px', fontWeight: 700,
                cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', gap: '6px', width: '100%',
              }}
            >
              {showWhatsapp ? '▲' : '▼'} WhatsApp ร้าน
            </button>
            {showWhatsapp && (
              <div style={{ marginTop: '14px' }}>
                {whatsappQrUrl && (
                  <div style={{ textAlign: 'center', marginBottom: whatsappNumber ? '12px' : 0 }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={whatsappQrUrl} alt="QR WhatsApp ร้าน" style={{ maxWidth: '220px', width: '100%', height: 'auto', borderRadius: '8px' }} />
                  </div>
                )}
                {whatsappNumber && (
                  <div style={{ textAlign: 'center', fontSize: '14px', fontWeight: 700, color: '#111827' }}>
                    WhatsApp: {whatsappNumber}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ข้อความสรุปการเช่าให้ลูกค้า + ช่องทางติดต่อร้าน — พนักงานก๊อปส่งในแชท (หลังบันทึกสำเร็จมีข้อความเดียวกันขึ้นที่หน้าสำเร็จอีกครั้ง) */}
        {summaryText && (
          <CopyBlock
            title="💬 ข้อความสรุปให้ลูกค้า"
            text={summaryText}
            note="ข้อความนี้ตามค่าในฟอร์มตอนนี้ ถ้ากำลังจะแก้วัน-เวลา ให้ส่งหลังกดบันทึกจะชัวร์กว่า (หน้าสำเร็จมีข้อความนี้อีกครั้ง)"
          />
        )}

        {/* ⑦ ที่ตัวรถ */}
        <div className="card" style={{ borderTop: '3px solid #dc2626' }}>
          <StepTitle n={7}>ที่ตัวรถ</StepTitle>
          <ScriptBox>
            เดินดูรอบคันด้วยกันก่อนนะคะ มีตำหนิตรงไหนขอถ่ายรูปเก็บไว้เป็นหลักฐานเลยค่ะ
            ตอนคืนรถขอน้ำมันเต็มถังเหมือนตอนรับไปนะคะ — ลูกค้าเคยใช้งานรุ่นนี้มาก่อนไหมคะ ให้แนะนำอะไรไหมคะ
          </ScriptBox>
          <div className="field-row" id="photo-with_bike">
            <label className="field-label">🛵 รูปคู่รถ *</label>
            <PhotoUpload icon="🛵" hint="ลูกค้ายืนคู่รถก่อนรับ" folder={folder} quality="normal"
              onUpload={setPhoto('with_bike')} onRemove={clearPhoto('with_bike')} />
          </div>
          <div className="field-row" style={{ marginBottom: 0 }}>
            <label className="field-label">ระดับน้ำมันตอนส่ง</label>
            <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
              <button type="button" onClick={() => setFuelFull(true)} style={{
                flex: 1, padding: '12px', borderRadius: '10px', border: '1.5px solid #e5e7eb',
                background: fuelFull ? '#16a34a' : '#fff', color: fuelFull ? '#fff' : '#374151',
                fontWeight: 700, fontSize: '14px', cursor: 'pointer', fontFamily: 'inherit',
              }}>
                เต็ม
              </button>
              <button type="button" onClick={() => setFuelFull(false)} style={{
                flex: 1, padding: '12px', borderRadius: '10px', border: '1.5px solid #e5e7eb',
                background: !fuelFull ? '#d97706' : '#fff', color: !fuelFull ? '#fff' : '#374151',
                fontWeight: 700, fontSize: '14px', cursor: 'pointer', fontFamily: 'inherit',
              }}>
                ไม่เต็ม
              </button>
            </div>
          </div>
        </div>

        {error && (
          <div style={{
            background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '10px',
            padding: '12px', color: '#dc2626', fontSize: '14px', marginBottom: '12px',
          }}>
            ⚠️ {error}
          </div>
        )}

        <button
          onClick={handleSubmit}
          disabled={loading}
          style={{
            width: '100%', padding: '16px', border: 'none', borderRadius: '14px',
            background: isMonthlyContract
              ? 'linear-gradient(135deg,#7c3aed,#111827)'
              : 'linear-gradient(135deg,#111827,#374151)',
            color: '#fff', fontSize: '16px', fontWeight: 800, cursor: 'pointer',
            opacity: loading ? 0.7 : 1, marginBottom: '24px', fontFamily: 'inherit',
            boxShadow: '0 4px 14px rgba(29,78,216,.3)',
          }}
        >
          {loading
            ? '⏳ กำลังบันทึก...'
            : isMonthlyContract
              ? '💾 บันทึกสัญญารายเดือน'
              : '💾 บันทึกการเช่า'}
        </button>

      </div>
    </div>
  )
}
