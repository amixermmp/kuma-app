'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Send } from 'lucide-react'

export type DraftItem = {
  bikeId: string
  label: string
  startedByName: string | null
  kind: string
  lastActiveAt: string   // ISO
  holdEnabled: boolean   // true = สาขาจองออนไลน์ (กักรถ+ถอยหลัง 10 นาที) · false = โชว์ค้างไว้เฉยๆ
}

const TTL_SEC = 10 * 60  // งานค้างนิ่งเกิน 10 นาที = ปล่อยรถคืน

function remainingSec(lastActiveAt: string, nowMs: number): number {
  const elapsed = (nowMs - new Date(lastActiveAt).getTime()) / 1000
  return Math.max(0, Math.ceil(TTL_SEC - elapsed))
}

function mmss(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

export default function InProgressDrafts({ drafts }: { drafts: DraftItem[] }) {
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [cancelled, setCancelled] = useState<Set<string>>(new Set())
  const [cancelling, setCancelling] = useState<string | null>(null)

  // เดินนาฬิกาทุกวินาที
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  const handleCancel = async (bikeId: string) => {
    const d = drafts.find(x => x.bikeId === bikeId)
    const msg = d?.holdEnabled ? 'ยกเลิกงานค้างคันนี้?\nรถจะกลับมาว่างทันที' : 'ยกเลิกงานค้างคันนี้?'
    if (!window.confirm(msg)) return
    setCancelling(bikeId)
    try {
      await fetch('/api/staff/contract-draft/clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bikeId }),
      })
      setCancelled(prev => { const s = new Set(prev); s.add(bikeId); return s })
    } finally {
      setCancelling(null)
    }
  }

  // กรองอันที่ยกเลิกออก · สาขา booking: ตัดอันหมดเวลาออก (rem หมด) · สาขาอื่น: ไม่มีถอยหลัง โชว์ค้างไว้เสมอ
  const visible = drafts
    .filter(d => !cancelled.has(d.bikeId))
    .map(d => ({ ...d, rem: d.holdEnabled ? remainingSec(d.lastActiveAt, nowMs) : null }))
    .filter(d => d.rem === null || d.rem > 0)

  if (visible.length === 0) return null

  return (
    <div style={{ margin: '0 16px 12px' }}>
      <div style={{ color: 'rgba(255,255,255,.55)', fontSize: '11px', fontWeight: 600, marginBottom: '6px', paddingLeft: '2px' }}>
        📝 สัญญาที่ทำค้างไว้ — แตะทำต่อ หรือยกเลิก
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {visible.map(d => {
          // สี: ไม่มีถอยหลัง = เขียว · มีถอยหลัง เขียว > 5 นาที, เหลือง 2–5 นาที, แดง < 2 นาที
          const color = d.rem === null ? '#4ade80' : d.rem > 300 ? '#4ade80' : d.rem > 120 ? '#fbbf24' : '#f87171'
          return (
            <div key={d.bikeId} style={{
              background: '#2a2412', border: `1px solid ${color}44`, borderRadius: '14px',
              padding: '12px 14px', display: 'flex', alignItems: 'center', gap: '12px',
            }}>
              <Send size={18} color={color} strokeWidth={1.75} />
              <Link href={`/staff/send/${d.bikeId}`} style={{ flex: 1, textDecoration: 'none', minWidth: 0 }}>
                <div style={{ color: '#fff', fontSize: '13px', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {d.label}{d.kind === 'monthly' ? ' · รายเดือน' : ''}
                </div>
                <div style={{ fontSize: '11px', marginTop: '2px' }}>
                  <span style={{ color: 'rgba(255,255,255,.55)' }}>
                    {d.startedByName ? `${d.startedByName} ทำค้าง · ` : ''}
                  </span>
                  {d.rem === null
                    ? <span style={{ color, fontWeight: 700 }}>📝 ทำค้างไว้</span>
                    : <span style={{ color, fontWeight: 700 }}>⏳ เหลือ {mmss(d.rem)}</span>}
                </div>
              </Link>
              <Link href={`/staff/send/${d.bikeId}`} style={{
                background: 'rgba(255,255,255,.1)', color: '#fff', borderRadius: '8px',
                padding: '7px 12px', fontSize: '12px', fontWeight: 700, textDecoration: 'none', whiteSpace: 'nowrap',
              }}>
                ทำต่อ
              </Link>
              <button
                type="button"
                onClick={() => handleCancel(d.bikeId)}
                disabled={cancelling === d.bikeId}
                style={{
                  background: 'rgba(248,113,113,.15)', color: '#f87171', border: 'none', borderRadius: '8px',
                  padding: '7px 10px', fontSize: '12px', fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer', whiteSpace: 'nowrap',
                }}
              >
                ยกเลิก
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
