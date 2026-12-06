'use client'

import { useState } from 'react'

export type CancelReason = 'customer_cancelled' | 'no_contact' | 'other'

const OPTIONS: { code: CancelReason; label: string }[] = [
  { code: 'customer_cancelled', label: 'ลูกค้าแจ้งยกเลิก' },
  { code: 'no_contact', label: 'ลูกค้าไม่มา / ติดต่อไม่ได้' },
  { code: 'other', label: 'อื่นๆ' },
]

export default function CancelReasonModal({
  open, busy, onConfirm, onClose,
}: {
  open: boolean
  busy?: boolean
  onConfirm: (reason: CancelReason, note: string) => void
  onClose: () => void
}) {
  const [picked, setPicked] = useState<CancelReason | null>(null)
  const [note, setNote] = useState('')

  if (!open) return null
  const canConfirm = !!picked && (picked !== 'other' || note.trim().length > 0)

  return (
    <div
      onClick={() => { if (!busy) onClose() }}
      style={{
        position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.45)',
        display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: 480, background: '#fff',
          borderRadius: '20px 20px 0 0', padding: '20px 18px 24px',
          boxSizing: 'border-box',
        }}
      >
        <div style={{ fontSize: 16, fontWeight: 700, color: '#111827', marginBottom: 4 }}>ยกเลิกการจองนี้</div>
        <div style={{ fontSize: 13, color: '#6b7280', marginBottom: 16 }}>เลือกเหตุผล เพื่อให้สถิติยกเลิกถูกต้อง</div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {OPTIONS.map(o => (
            <button
              key={o.code}
              type="button"
              onClick={() => setPicked(o.code)}
              style={{
                textAlign: 'left', padding: '14px 16px', borderRadius: 12, fontSize: 15,
                fontFamily: 'inherit', cursor: 'pointer',
                border: picked === o.code ? '2px solid #dc2626' : '1.5px solid #e5e7eb',
                background: picked === o.code ? '#fef2f2' : '#fff',
                color: '#111827', fontWeight: picked === o.code ? 700 : 500,
              }}
            >
              {o.label}
            </button>
          ))}
        </div>

        {picked === 'other' && (
          <textarea
            value={note}
            onChange={e => setNote(e.target.value)}
            placeholder="ระบุเหตุผลสั้นๆ (จำเป็น)"
            rows={2}
            style={{
              width: '100%', boxSizing: 'border-box', marginTop: 10, padding: '12px 14px',
              borderRadius: 12, border: '1.5px solid #e5e7eb', fontSize: 14, fontFamily: 'inherit',
              resize: 'none',
            }}
          />
        )}

        <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            style={{
              flex: 1, padding: '14px', borderRadius: 12, fontSize: 15, fontFamily: 'inherit',
              border: '1.5px solid #e5e7eb', background: '#fff', color: '#374151', cursor: 'pointer',
            }}
          >
            ปิด
          </button>
          <button
            type="button"
            onClick={() => { if (canConfirm && !busy) onConfirm(picked!, note.trim()) }}
            disabled={!canConfirm || busy}
            style={{
              flex: 1, padding: '14px', borderRadius: 12, fontSize: 15, fontWeight: 700, fontFamily: 'inherit',
              border: 'none', color: '#fff', cursor: canConfirm && !busy ? 'pointer' : 'not-allowed',
              background: canConfirm && !busy ? '#dc2626' : '#fca5a5',
            }}
          >
            {busy ? 'กำลังยกเลิก…' : 'ยืนยันยกเลิก'}
          </button>
        </div>
      </div>
    </div>
  )
}
