'use client'

import { useState } from 'react'
import Link from 'next/link'
import { lookupAction } from '../actions'
import type { BookingLookup } from '@/lib/booking/service'
import { Icon, INLINE_IC } from '../Icon'

function fmtDt(iso: string) {
  try {
    return new Date(iso).toLocaleString('th-TH', {
      timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    })
  } catch { return iso }
}

const STATUS_STYLE: Record<BookingLookup['status'], { bg: string; color: string }> = {
  confirmed: { bg: '#ecfdf5', color: '#047857' },
  completed: { bg: '#eff6ff', color: '#2563eb' },
  cancelled: { bg: '#fef2f2', color: '#b91c1c' },
  other: { bg: '#f3f4f6', color: '#374151' },
}

export default function StatusClient({ branchId, branchName, slug }: { branchId: string; branchName: string; slug: string }) {
  const [ref, setRef] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [booking, setBooking] = useState<BookingLookup | null>(null)

  async function doLookup() {
    setErr(''); setBooking(null)
    if (ref.trim().length < 4) { setErr('กรุณากรอกเลขจองให้ถูกต้องค่ะ'); return }
    if (phone.replace(/\D/g, '').length < 9) { setErr('กรุณากรอกเบอร์โทรให้ถูกต้องค่ะ'); return }
    setBusy(true)
    const res = await lookupAction(branchId, ref, phone)
    setBusy(false)
    if (!res.ok) {
      setErr(res.error === 'invalid_request'
        ? 'กรุณากรอกเลขจองและเบอร์โทรให้ครบค่ะ'
        : 'ไม่พบการจอง — ตรวจสอบเลขจองและเบอร์โทรอีกครั้งนะคะ')
      return
    }
    setBooking(res.booking)
  }

  const brandName = branchName.replace(/^KUMA\s*สาขา/, '')

  return (
    <div className="app-wrap">
      <div className="app-header" style={{ background: 'var(--red)' }}>
        <Link href={`/book/${slug}`} className="app-header-back">←</Link>
        <div>
          <h1>ตรวจสอบการจอง</h1>
          <div className="sub">สาขา{brandName}</div>
        </div>
      </div>

      <div className="card">
        <div style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 12, lineHeight: 1.6 }}>
          กรอก <b>เลขจอง</b> และ <b>เบอร์โทร</b> ที่ใช้ตอนจอง เพื่อดูรายละเอียดการจองของคุณ
        </div>
        <div className="field-row">
          <label className="field-label">เลขจอง</label>
          <input className="field-input" value={ref} onChange={e => setRef(e.target.value)} placeholder="เช่น KM261207-1234" />
        </div>
        <div className="field-row">
          <label className="field-label">เบอร์โทร</label>
          <input className="field-input" type="tel" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="08x-xxx-xxxx" />
        </div>
        {err && <div style={{ fontSize: 13, color: '#b91c1c', margin: '4px 0 12px' }}>{err}</div>}
        <button className="btn btn-primary" disabled={busy} onClick={doLookup}>
          {busy ? 'กำลังค้นหา…' : <><Icon name="search" size={17} style={INLINE_IC} />ตรวจสอบการจอง</>}
        </button>
      </div>

      {booking && (
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
            <span style={{ fontWeight: 800, fontSize: 15 }}>เลขจอง {booking.ref}</span>
            <span style={{
              fontSize: 12, fontWeight: 700, padding: '4px 10px', borderRadius: 20,
              background: STATUS_STYLE[booking.status].bg, color: STATUS_STYLE[booking.status].color,
            }}>{booking.statusLabel}</span>
          </div>
          <div className="info-row"><span className="info-key">รุ่น</span><span className="info-val">{booking.brand} {booking.model}</span></div>
          <div className="info-row"><span className="info-key">รับรถ</span><span className="info-val" style={{ fontSize: 12 }}>{fmtDt(booking.start)}</span></div>
          <div className="info-row"><span className="info-key">คืนรถ</span><span className="info-val" style={{ fontSize: 12 }}>{fmtDt(booking.end)}</span></div>
          <div className="info-row"><span className="info-key">จำนวนวัน</span><span className="info-val">{booking.totalDays} วัน</span></div>
          {booking.baseTotal != null ? (
            <>
              <div className="info-row"><span className="info-key">ค่าเช่า ({booking.totalDays} วัน)</span><span className="info-val">฿{booking.baseTotal.toLocaleString()}</span></div>
              {booking.overtime > 0 && (
                <div className="info-row"><span className="info-key" style={{ color: '#d97706' }}>ล่วงเวลา {booking.excessHours} ชม.</span><span className="info-val" style={{ color: '#d97706' }}>฿{booking.overtime.toLocaleString()}</span></div>
              )}
              <div className="info-row"><span className="info-key">รวมค่าเช่า (ประมาณ)</span><span className="info-val" style={{ fontWeight: 800 }}>฿{booking.total.toLocaleString()}</span></div>
            </>
          ) : (
            <div className="info-row"><span className="info-key">ค่าเช่า (ประมาณ)</span><span className="info-val">฿{booking.total.toLocaleString()}</span></div>
          )}
          <div className="info-row"><span className="info-key">ค่าจองที่จ่ายแล้ว</span><span className="info-val" style={{ color: 'var(--red)' }}>฿{booking.feePaid.toLocaleString()}</span></div>
          <div className="info-row">
            <span className="info-key">วิธีรับรถ</span>
            <span className="info-val">
              {booking.deliveryType === 'offsite'
                ? <><Icon name="scooter" size={15} style={INLINE_IC} />{`จัดส่งถึงที่${booking.deliveryPlace ? ` — ${booking.deliveryPlace}` : ''}`}</>
                : <><Icon name="store" size={15} style={INLINE_IC} />รับที่ร้าน</>}
            </span>
          </div>
          {booking.deliveryType === 'offsite' && booking.deliveryFee ? (
            <div className="info-row"><span className="info-key">ค่าบริการส่ง</span><span className="info-val">฿{booking.deliveryFee.toLocaleString()} <span style={{ fontSize: 11, color: 'var(--text2)' }}>(จ่ายหน้างาน)</span></span></div>
          ) : null}
          <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 12, lineHeight: 1.6 }}>
            <Icon name="id" size={15} style={INLINE_IC} />เตรียมบัตรประชาชน + ใบขับขี่ตัวจริงมาแสดงวันรับรถนะคะ · ต้องการแก้ไข/ยกเลิก ทักร้านได้เลยค่ะ
          </div>
        </div>
      )}
    </div>
  )
}
