'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { bangkokToUTC, utcToBangkokLocal } from '@/lib/time'
import { searchAction, confirmAction, slipAction } from './actions'
import type { WebBike } from '@/lib/booking/service'

type Step = 'search' | 'select' | 'form' | 'pay' | 'done'

type Hold = { ref: string; expires_at: string; fee: number }
type DoneResult = { booking_ref: string }

const DAY_MS = 86_400_000

function calcDays(fromLocal: string, toLocal: string): number {
  const s = new Date(fromLocal), e = new Date(toLocal)
  const d0 = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  return Math.max(1, Math.round((d0(e) - d0(s)) / DAY_MS))
}

function defaultRange() {
  const now = Date.now()
  const start = new Date(Math.ceil(now / 3_600_000) * 3_600_000)
  const end = new Date(start.getTime() + DAY_MS)
  return { from: utcToBangkokLocal(start.toISOString()), to: utcToBangkokLocal(end.toISOString()) }
}

const fmtDt = (iso: string) =>
  new Date(iso).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' })

// ย่อรูปสลิปฝั่ง client → base64 (ลดขนาดก่อนส่ง Server Action + SlipOK)
function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new window.Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      const maxDim = 1600
      let { width, height } = img
      if (width > maxDim || height > maxDim) {
        const r = Math.min(maxDim / width, maxDim / height)
        width = Math.round(width * r); height = Math.round(height * r)
      }
      const canvas = document.createElement('canvas')
      canvas.width = width; canvas.height = height
      const ctx = canvas.getContext('2d')
      URL.revokeObjectURL(url)
      if (!ctx) { reject(new Error('no ctx')); return }
      ctx.drawImage(img, 0, 0, width, height)
      resolve(canvas.toDataURL('image/jpeg', 0.8).split(',')[1])
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('load fail')) }
    img.src = url
  })
}

function slipErrMsg(error: string, delay?: number | null): string {
  switch (error) {
    case 'amount_mismatch': return 'ยอดเงินในสลิปไม่ตรงกับค่าจอง กรุณาโอนยอดให้ถูกต้องแล้วแนบสลิปใหม่ค่ะ'
    case 'duplicate_slip': return 'สลิปนี้ถูกใช้ไปแล้ว กรุณาใช้สลิปการโอนครั้งนี้ค่ะ'
    case 'bank_delay': return `สลิปจากธนาคารนี้ต้องรอตรวจสอบประมาณ ${delay ?? 'ไม่กี่'} นาที กรุณารอสักครู่แล้วกดยืนยันใหม่ค่ะ`
    case 'bad_image': return 'อ่านรูปสลิปไม่ได้ กรุณาถ่าย/อัปโหลดสลิปให้ชัดเจนอีกครั้งค่ะ'
    case 'not_payment_slip': return 'ไม่พบ QR สลิปโอนเงินในรูป กรุณาแนบสลิปการโอนที่ถูกต้องค่ะ'
    case 'wrong_receiver': return 'บัญชีผู้รับในสลิปไม่ตรงกับร้าน กรุณาติดต่อแอดมินค่ะ'
    case 'bike_taken_after_pay': return 'ขออภัยค่ะ รถคันนี้เพิ่งถูกจองไป ทีมงานจะติดต่อคืนค่าจองให้โดยเร็วค่ะ'
    case 'slip_quota':
    case 'slip_config_error':
    case 'convert_failed': return 'ระบบตรวจสลิปขัดข้องชั่วคราว กรุณาติดต่อแอดมินพร้อมแนบสลิปค่ะ'
    default: return 'ตรวจสลิปไม่สำเร็จ กรุณาลองใหม่ หรือติดต่อแอดมินค่ะ'
  }
}

export default function BookingClient({
  branchId, branchName, fee, qrImageUrl,
}: { branchId: string; branchName: string; fee: number; promptpayReady: boolean; qrImageUrl?: string | null }) {
  const [step, setStep] = useState<Step>('search')
  const def = useRef(defaultRange())
  const [fromLocal, setFromLocal] = useState(def.current.from)
  const [toLocal, setToLocal] = useState(def.current.to)
  const [fromISO, setFromISO] = useState('')
  const [toISO, setToISO] = useState('')
  const [days, setDays] = useState(1)

  const [bikes, setBikes] = useState<WebBike[]>([])
  const [selected, setSelected] = useState<WebBike | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [province, setProvince] = useState('')
  const [note, setNote] = useState('')

  const [hold, setHold] = useState<Hold | null>(null)
  const [secsLeft, setSecsLeft] = useState(0)
  const [slipB64, setSlipB64] = useState('')
  const [slipPreview, setSlipPreview] = useState('')
  const [result, setResult] = useState<DoneResult | null>(null)

  // นับถอยหลัง hold 10 นาที
  useEffect(() => {
    if (step !== 'pay' || !hold) return
    const tick = () => {
      const left = Math.max(0, Math.floor((new Date(hold.expires_at).getTime() - Date.now()) / 1000))
      setSecsLeft(left)
    }
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [step, hold])

  const expired = step === 'pay' && secsLeft <= 0

  function resetToSearch() {
    setStep('search'); setHold(null); setSelected(null); setSlipB64(''); setSlipPreview(''); setResult(null); setErr('')
  }

  async function doSearch() {
    setErr('')
    if (toLocal <= fromLocal) { setErr('เวลาคืนรถต้องหลังเวลารับรถค่ะ'); return }
    if (calcDays(fromLocal, toLocal) > 7) {
      setErr('จองออนไลน์ได้สูงสุด 7 วัน — เช่าระยะยาวกรุณาติดต่อแอดมินผ่าน LINE ค่ะ'); return
    }
    setBusy(true)
    const f = bangkokToUTC(fromLocal), t = bangkokToUTC(toLocal)
    const res = await searchAction(branchId, f, t)
    setBusy(false)
    if (!res.ok) {
      setErr(res.error === 'too_long'
        ? 'จองออนไลน์ได้สูงสุด 7 วัน — เช่าระยะยาวติดต่อแอดมินค่ะ'
        : res.error === 'booking_disabled' ? 'ขณะนี้ยังไม่เปิดให้จองออนไลน์ค่ะ' : 'ช่วงเวลาไม่ถูกต้องค่ะ')
      return
    }
    setBikes(res.bikes); setFromISO(f); setToISO(t); setDays(res.days); setStep('select')
  }

  async function doConfirm() {
    if (!selected) return
    setErr('')
    if (name.trim().length < 2) { setErr('กรุณากรอกชื่อ-นามสกุลค่ะ'); return }
    if (phone.replace(/\D/g, '').length < 9) { setErr('กรุณากรอกเบอร์โทรให้ถูกต้องค่ะ'); return }
    setBusy(true)
    const res = await confirmAction({
      branchId, bikeId: selected.id, from: fromISO, to: toISO,
      customer: { name, phone, province, note },
    })
    setBusy(false)
    if (!res.ok) {
      if (res.error === 'BIKE_TAKEN') { setErr('ขออภัยค่ะ รถคันนี้เพิ่งถูกจองไป กรุณาเลือกคันใหม่'); setStep('select'); setSelected(null); return }
      if (res.error === 'promptpay_not_set') { setErr('ร้านยังไม่ได้ตั้งค่าการรับเงิน กรุณาติดต่อแอดมินค่ะ'); return }
      if (res.error === 'booking_disabled') { setErr('ขณะนี้ยังไม่เปิดให้จองออนไลน์ค่ะ'); return }
      setErr('ยืนยันจองไม่สำเร็จ กรุณาลองใหม่อีกครั้งค่ะ'); return
    }
    setHold({ ref: res.ref, expires_at: res.expires_at, fee: res.fee }); setStep('pay')
  }

  async function onSlipFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setErr('')
    try {
      const b64 = await fileToBase64(file)
      setSlipB64(b64); setSlipPreview('data:image/jpeg;base64,' + b64)
    } catch { setErr('อ่านรูปไม่ได้ กรุณาเลือกรูปใหม่ค่ะ') }
  }

  async function doSlip() {
    if (!hold || !slipB64) { setErr('กรุณาแนบสลิปก่อนค่ะ'); return }
    setBusy(true); setErr('')
    const res = await slipAction(hold.ref, slipB64)
    setBusy(false)
    if (!res.ok) { setErr(slipErrMsg(res.error, res.delay)); return }
    setResult({ booking_ref: res.booking_ref }); setStep('done')
  }

  return (
    <div className="app-wrap" style={{ paddingBottom: 32 }}>
      {/* หัวเว็บ + โลโก้ */}
      <div style={{ background: 'var(--red)', padding: '18px 16px 16px', textAlign: 'center' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/kuma-logo.png" alt="Kuma Car Rental" style={{ height: 96, objectFit: 'contain' }} />
        <div style={{ color: '#fff', fontSize: 13, fontWeight: 600, marginTop: 4, opacity: .95 }}>
          จองมอเตอร์ไซค์ออนไลน์ · สาขา{branchName}
        </div>
      </div>

      {/* แถบสเต็ป */}
      <StepBar step={step} />

      {err && (
        <div style={{ margin: '12px 12px 0', padding: '10px 12px', background: 'var(--danger-lt)', color: '#991b1b', borderRadius: 8, fontSize: 13, lineHeight: 1.5 }}>
          {err}
        </div>
      )}

      {/* ── 1. ค้นหา ── */}
      {step === 'search' && (
        <div className="card">
          <div className="card-title">เลือกวันรับ–คืนรถ</div>
          <div className="field-row">
            <label className="field-label">วัน–เวลา รับรถ</label>
            <input type="datetime-local" className="field-input" value={fromLocal} onChange={e => setFromLocal(e.target.value)} />
          </div>
          <div className="field-row">
            <label className="field-label">วัน–เวลา คืนรถ</label>
            <input type="datetime-local" className="field-input" value={toLocal} onChange={e => setToLocal(e.target.value)} />
          </div>
          <div style={{ fontSize: 12, color: 'var(--gray)', marginBottom: 12 }}>
            * จองออนไลน์ได้สูงสุด 7 วัน — เช่าระยะยาวติดต่อแอดมินผ่าน LINE
          </div>
          <button className="btn btn-primary" disabled={busy} onClick={doSearch}>
            {busy ? 'กำลังค้นหา…' : 'ค้นหารถว่าง'}
          </button>
        </div>
      )}

      {/* ── 2. เลือกรถ ── */}
      {step === 'select' && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '12px 12px 0' }}>
            <button className="app-header-back" style={{ background: 'var(--border)', color: 'var(--text)' }} onClick={resetToSearch}>←</button>
            <div style={{ fontSize: 13, color: 'var(--text2)' }}>
              {fmtDt(fromISO)} → {fmtDt(toISO)} · {days} วัน
            </div>
          </div>
          {bikes.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', color: 'var(--gray)' }}>
              ไม่มีรถว่างในช่วงเวลานี้ 😢<br />ลองเปลี่ยนวัน หรือติดต่อแอดมินผ่าน LINE ค่ะ
            </div>
          ) : (
            <div style={{ padding: '4px 0' }}>
              {bikes.map(b => (
                <button key={b.id} onClick={() => { setSelected(b); setStep('form'); setErr('') }}
                  style={{ display: 'block', width: 'calc(100% - 24px)', margin: '12px', textAlign: 'left', background: '#fff', border: '1px solid var(--border)', borderRadius: 12, padding: 14, cursor: 'pointer' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <div>
                      <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)' }}>{b.brand} {b.model}</div>
                      <div style={{ fontSize: 12, color: 'var(--gray)', marginTop: 2 }}>
                        {[b.color, b.year ? `ปี ${b.year}` : null].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                    {b.promo_applied && <span className="badge badge-green">ราคาโปร</span>}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 10, borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                    <span style={{ fontSize: 12, color: 'var(--gray)' }}>฿{b.daily_rate.toLocaleString()}/วัน × {b.days} วัน</span>
                    <span style={{ fontSize: 18, fontWeight: 800, color: 'var(--red)' }}>฿{b.total.toLocaleString()}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {/* ── 3. กรอกข้อมูล ── */}
      {step === 'form' && selected && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '12px 12px 0' }}>
            <button className="app-header-back" style={{ background: 'var(--border)', color: 'var(--text)' }} onClick={() => { setStep('select'); setErr('') }}>←</button>
            <div style={{ fontSize: 13, color: 'var(--text2)' }}>กรอกข้อมูลผู้เช่า</div>
          </div>
          <div className="card">
            <div className="info-row"><span className="info-key">รถ</span><span className="info-val">{selected.brand} {selected.model}</span></div>
            <div className="info-row"><span className="info-key">รับ–คืน</span><span className="info-val" style={{ fontSize: 12 }}>{fmtDt(fromISO)}<br />→ {fmtDt(toISO)}</span></div>
            <div className="info-row"><span className="info-key">ค่าเช่า ({days} วัน)</span><span className="info-val">฿{selected.total.toLocaleString()}</span></div>
            <div className="info-row"><span className="info-key">ค่าจองวันนี้</span><span className="info-val" style={{ color: 'var(--red)' }}>฿{fee.toLocaleString()}</span></div>
          </div>
          <div className="card">
            <div className="field-row">
              <label className="field-label">ชื่อ–นามสกุล *</label>
              <input className="field-input" value={name} onChange={e => setName(e.target.value)} placeholder="ชื่อจริง นามสกุล" />
            </div>
            <div className="field-row">
              <label className="field-label">เบอร์โทร *</label>
              <input className="field-input" type="tel" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="08x-xxx-xxxx" />
            </div>
            <div className="field-row">
              <label className="field-label">จังหวัด</label>
              <input className="field-input" value={province} onChange={e => setProvince(e.target.value)} placeholder="เช่น ชลบุรี" />
            </div>
            <div className="field-row">
              <label className="field-label">หมายเหตุ (ถ้ามี)</label>
              <input className="field-input" value={note} onChange={e => setNote(e.target.value)} placeholder="เช่น ขอรถสีเข้ม" />
            </div>
            <div style={{ fontSize: 12, color: 'var(--gray)', margin: '4px 0 12px', lineHeight: 1.5 }}>
              📌 เตรียม <b>บัตรประชาชน</b> และ <b>ใบขับขี่</b> ตัวจริงมาแสดงวันรับรถค่ะ
            </div>
            <button className="btn btn-primary" disabled={busy} onClick={doConfirm}>
              {busy ? 'กำลังยืนยัน…' : `ยืนยันจอง — จ่ายค่าจอง ฿${fee.toLocaleString()}`}
            </button>
          </div>
        </>
      )}

      {/* ── 4. จ่ายค่าจอง + แนบสลิป ── */}
      {step === 'pay' && hold && (
        <div className="card">
          <div className="card-title">จ่ายค่าจอง · เลขจอง {hold.ref}</div>
          {expired ? (
            <div style={{ textAlign: 'center', padding: '12px 0' }}>
              <div style={{ fontSize: 40 }}>⏰</div>
              <div style={{ fontSize: 15, fontWeight: 700, margin: '8px 0' }}>หมดเวลากักรถแล้ว</div>
              <div style={{ fontSize: 13, color: 'var(--gray)', marginBottom: 16 }}>รถถูกปล่อยคืนให้คนอื่นแล้ว กรุณาเริ่มจองใหม่ค่ะ</div>
              <button className="btn btn-primary" onClick={resetToSearch}>เริ่มจองใหม่</button>
            </div>
          ) : (
            <>
              <div style={{ textAlign: 'center', marginBottom: 8 }}>
                <div style={{ fontSize: 13, color: 'var(--text2)' }}>สแกนจ่ายค่าจอง</div>
                <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--red)', margin: '2px 0' }}>฿{hold.fee.toLocaleString()}</div>
                <div style={{ display: 'inline-block', background: 'var(--amber-lt)', color: '#92400e', fontWeight: 700, fontSize: 13, padding: '4px 12px', borderRadius: 20 }}>
                  เหลือเวลา {Math.floor(secsLeft / 60)}:{String(secsLeft % 60).padStart(2, '0')} นาที
                </div>
              </div>
              <div style={{ textAlign: 'center' }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qrImageUrl || `/api/line/qr?branch=${branchId}&amount=${hold.fee}`} alt="QR รับเงิน"
                  style={{ width: qrImageUrl ? 260 : 220, maxWidth: '100%', objectFit: 'contain', border: '1px solid var(--border)', borderRadius: 12 }} />
                <div style={{ fontSize: 12, color: 'var(--gray)', marginTop: 6 }}>
                  {qrImageUrl
                    ? `เปิดแอปธนาคารสแกน แล้วพิมพ์ยอด ฿${hold.fee.toLocaleString()}`
                    : 'PromptPay · เปิดแอปธนาคารแล้วสแกน (ยอดล็อกไว้แล้ว)'}
                </div>
              </div>

              <div style={{ borderTop: '1px solid var(--border)', margin: '16px 0 12px' }} />

              <label className="field-label">แนบสลิปการโอน</label>
              {slipPreview ? (
                <label style={{ display: 'block', cursor: 'pointer' }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={slipPreview} alt="สลิป" style={{ width: '100%', borderRadius: 10, border: '1px solid var(--border)' }} />
                  <input type="file" accept="image/*" hidden onChange={onSlipFile} />
                  <div style={{ fontSize: 12, color: 'var(--red)', textAlign: 'center', marginTop: 6 }}>แตะเพื่อเปลี่ยนรูป</div>
                </label>
              ) : (
                <label className="upload-box" style={{ display: 'block' }}>
                  <div className="icon">📎</div>
                  แตะเพื่อถ่าย/เลือกรูปสลิป
                  <input type="file" accept="image/*" hidden onChange={onSlipFile} />
                </label>
              )}

              <button className="btn btn-primary" style={{ marginTop: 14 }} disabled={busy || !slipB64} onClick={doSlip}>
                {busy ? 'กำลังตรวจสลิป…' : 'ยืนยันการโอน'}
              </button>
              <div style={{ fontSize: 11, color: 'var(--gray)', textAlign: 'center', marginTop: 8 }}>
                ระบบตรวจสลิปอัตโนมัติ — โอนแล้วแนบสลิปได้เลยค่ะ
              </div>
            </>
          )}
        </div>
      )}

      {/* ── 5. สำเร็จ ── */}
      {step === 'done' && result && (
        <div className="card" style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 48 }}>✅</div>
          <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--green)', margin: '6px 0' }}>จองสำเร็จแล้ว!</div>
          <div style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 14 }}>เลขการจองของคุณ</div>
          <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: 1, color: 'var(--text)', background: 'var(--gray-lt)', borderRadius: 10, padding: '10px 0', marginBottom: 16 }}>
            {result.booking_ref}
          </div>
          <div style={{ textAlign: 'left', background: 'var(--green-lt)', borderRadius: 10, padding: 14, fontSize: 13, lineHeight: 1.7, color: '#166534' }}>
            📍 รับรถที่ร้าน สาขา{branchName}<br />
            🪪 นำ <b>บัตรประชาชน + ใบขับขี่</b> ตัวจริงมาด้วย<br />
            💵 ค่าเช่าส่วนที่เหลือ (หักค่าจอง ฿{fee.toLocaleString()} แล้ว) จ่ายวันรับรถ<br />
            📞 มีคำถามทักแอดมินผ่าน LINE ได้เลยค่ะ
          </div>
        </div>
      )}
    </div>
  )
}

function StepBar({ step }: { step: Step }) {
  const order: Step[] = ['search', 'select', 'form', 'pay', 'done']
  const labels: Record<Step, string> = { search: 'ค้นหา', select: 'เลือกรถ', form: 'ข้อมูล', pay: 'จ่ายเงิน', done: 'เสร็จ' }
  const cur = order.indexOf(step)
  return (
    <div style={{ display: 'flex', gap: 4, padding: '10px 12px', background: '#fff', borderBottom: '1px solid var(--border)' }}>
      {order.map((s, i) => (
        <div key={s} style={{ flex: 1, textAlign: 'center' }}>
          <div style={{ height: 4, borderRadius: 2, background: i <= cur ? 'var(--red)' : 'var(--border)' }} />
          <div style={{ fontSize: 10, marginTop: 4, fontWeight: i === cur ? 700 : 400, color: i <= cur ? 'var(--red)' : 'var(--gray)' }}>{labels[s]}</div>
        </div>
      ))}
    </div>
  )
}
