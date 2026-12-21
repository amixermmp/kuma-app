'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Section, Toggle, SettingsHeader } from '../_shared'
import type { FestivalPeriod } from '@/lib/festival'

type Promo = { id: string; name: string | null; code: string | null; description: string | null; discount_type: string; discount_value: number; min_days: number | null; bonus_days: number | null; is_active: boolean; is_student_promo: boolean }
type BranchFestival = { id: string; name: string; festivalPeriods: FestivalPeriod[] }

const discountLabel = (p: Promo) => {
  if (p.discount_type === 'percent') return `ลด ${p.discount_value}%`
  if (p.discount_type === 'fixed') return `ลด ฿${p.discount_value}`
  if (p.discount_type === 'bonus_days') return `เช่า ${p.min_days} วัน แถม ${p.bonus_days} วัน`
  if (p.discount_type === 'flat_rate') return `฿${p.discount_value}/วัน`
  return ''
}

const fmtThai = (iso: string) =>
  new Date(iso + 'T00:00:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })

export default function PromosClient({ promotions: initialPromos, branches: initialBranches }: { promotions: Promo[]; branches: BranchFestival[] }) {
  const [promos, setPromos] = useState(initialPromos)
  const [branches, setBranches] = useState(initialBranches)
  const [selectedBranchId, setSelectedBranchId] = useState(initialBranches[0]?.id ?? '')
  const [label, setLabel] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [savingFestival, setSavingFestival] = useState(false)
  const [festivalError, setFestivalError] = useState('')

  const selectedBranch = branches.find(b => b.id === selectedBranchId)

  const togglePromo = async (id: string, current: boolean) => {
    setPromos(prev => prev.map(p => p.id === id ? { ...p, is_active: !current } : p))
    await fetch(`/api/owner/settings/promo/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_active: !current }),
    })
  }

  const toggleStudentPromo = async (id: string, current: boolean) => {
    setPromos(prev => prev.map(p => ({ ...p, is_student_promo: p.id === id ? !current : false })))
    await fetch(`/api/owner/settings/promo/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_student_promo: !current }),
    })
  }

  // บันทึกช่วงเทศกาลของสาขาที่เลือก (ส่งทั้ง array) แล้วอัปเดต state
  const saveFestival = async (periods: FestivalPeriod[]) => {
    setSavingFestival(true); setFestivalError('')
    setBranches(prev => prev.map(b => b.id === selectedBranchId ? { ...b, festivalPeriods: periods } : b))
    try {
      const res = await fetch('/api/owner/settings/festival-periods', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ branch_id: selectedBranchId, festival_periods: periods }),
      })
      if (!res.ok) { const d = await res.json(); setFestivalError(d.error || 'บันทึกไม่สำเร็จ') }
    } catch {
      setFestivalError('บันทึกไม่สำเร็จ ลองอีกครั้ง')
    } finally {
      setSavingFestival(false)
    }
  }

  const addFestival = () => {
    setFestivalError('')
    if (!start || !end) { setFestivalError('กรุณาเลือกวันเริ่มและวันสิ้นสุด'); return }
    if (end < start) { setFestivalError('วันสิ้นสุดต้องไม่ก่อนวันเริ่ม'); return }
    const next = [...(selectedBranch?.festivalPeriods ?? []), { label: label.trim() || 'เทศกาล', start, end }]
      .sort((a, b) => a.start.localeCompare(b.start))
    setLabel(''); setStart(''); setEnd('')
    saveFestival(next)
  }

  const removeFestival = (idx: number) => {
    const next = (selectedBranch?.festivalPeriods ?? []).filter((_, i) => i !== idx)
    saveFestival(next)
  }

  return (
    <>
      <SettingsHeader title="🎁 โปรโมชั่น" sub="จัดการส่วนลด/แพ็คเกจ + ช่วงเทศกาลปิดโปร" />

      <div style={{ paddingBottom: '40px' }}>
        <Section title="โปรโมชั่นทั้งหมด">
          <div style={{ padding: '12px 16px' }}>
            {promos.map(p => (
              <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 0', borderBottom: '1px solid #f3f4f6' }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: '14px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                    {p.name ?? p.description ?? p.code}
                    {p.is_student_promo && (
                      <span style={{ fontSize: '10px', fontWeight: 700, color: '#be185d', background: '#fff1f2', padding: '2px 6px', borderRadius: '999px' }}>🎓 ราคานักศึกษา</span>
                    )}
                  </div>
                  <div style={{ fontSize: '11px', color: '#9ca3af' }}>{discountLabel(p)}</div>
                  <button
                    onClick={() => toggleStudentPromo(p.id, p.is_student_promo)}
                    style={{
                      marginTop: '4px', fontSize: '11px', fontWeight: 700, cursor: 'pointer',
                      background: 'none', border: 'none', padding: 0,
                      color: p.is_student_promo ? '#9ca3af' : '#be185d',
                    }}
                  >
                    {p.is_student_promo ? 'เลิกใช้เป็นราคานักศึกษา' : '🎓 ตั้งเป็นราคานักศึกษา'}
                  </button>
                </div>
                <Toggle on={p.is_active} onClick={() => togglePromo(p.id, p.is_active)} />
              </div>
            ))}
            <Link href="/owner/settings/promos/create" className="btn" style={{ display: 'block', textAlign: 'center', marginTop: '12px', border: '1.5px solid #374151', color: '#374151', background: '#fff', textDecoration: 'none' }}>
              + สร้างโปรโมชั่นใหม่
            </Link>
          </div>
        </Section>

        <Section title="🎉 ช่วงเทศกาล (ปิดโปร)">
          <div style={{ padding: '12px 16px' }}>
            <div style={{ fontSize: '12px', color: '#6b7280', marginBottom: '12px', lineHeight: 1.5 }}>
              ช่วงที่ตั้งไว้ ถ้าวันเช่าแตะช่วงนี้แม้วันเดียว ระบบจะ<strong>คิดราคาเต็ม</strong>ให้อัตโนมัติ — ไม่มีวันฟรี (7 วันจ่าย 7) และใช้ราคานักศึกษาไม่ได้ ทั้งหน้าส่งรถ/จอง/เว็บ/LINE
            </div>

            {branches.length > 1 && (
              <select
                value={selectedBranchId}
                onChange={e => setSelectedBranchId(e.target.value)}
                className="field-input"
                style={{ marginBottom: '12px' }}
              >
                {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            )}

            {(selectedBranch?.festivalPeriods ?? []).length === 0 ? (
              <div style={{ fontSize: '13px', color: '#9ca3af', padding: '8px 0' }}>ยังไม่มีช่วงเทศกาล</div>
            ) : (
              (selectedBranch?.festivalPeriods ?? []).map((f, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 0', borderBottom: '1px solid #f3f4f6' }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '14px', fontWeight: 600 }}>{f.label}</div>
                    <div style={{ fontSize: '12px', color: '#9ca3af' }}>{fmtThai(f.start)} – {fmtThai(f.end)}</div>
                  </div>
                  <button
                    onClick={() => removeFestival(i)}
                    disabled={savingFestival}
                    style={{ fontSize: '12px', fontWeight: 700, color: '#dc2626', background: 'none', border: 'none', cursor: 'pointer' }}
                  >
                    ลบ
                  </button>
                </div>
              ))
            )}

            <div style={{ marginTop: '12px', background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: '10px', padding: '12px' }}>
              <div style={{ fontSize: '12px', fontWeight: 700, color: '#374151', marginBottom: '8px' }}>+ เพิ่มช่วงเทศกาล</div>
              <input
                className="field-input" type="text" placeholder="ชื่อช่วง เช่น ปีใหม่ 2570 / สงกรานต์"
                value={label} onChange={e => setLabel(e.target.value)}
                style={{ marginBottom: '8px' }}
              />
              <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
                <div style={{ flex: 1 }}>
                  <label style={{ fontSize: '11px', color: '#6b7280' }}>วันเริ่ม</label>
                  <input className="field-input" type="date" value={start} onChange={e => setStart(e.target.value)} />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={{ fontSize: '11px', color: '#6b7280' }}>วันสิ้นสุด</label>
                  <input className="field-input" type="date" value={end} onChange={e => setEnd(e.target.value)} />
                </div>
              </div>
              {festivalError && <div style={{ fontSize: '12px', color: '#dc2626', marginBottom: '8px' }}>⚠️ {festivalError}</div>}
              <button
                onClick={addFestival}
                disabled={savingFestival}
                className="btn btn-primary"
                style={{ width: '100%', opacity: savingFestival ? 0.7 : 1 }}
              >
                {savingFestival ? '⏳...' : 'เพิ่มช่วงนี้'}
              </button>
            </div>
          </div>
        </Section>
      </div>
    </>
  )
}
