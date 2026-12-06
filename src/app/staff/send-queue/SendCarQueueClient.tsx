'use client'

import { useMemo, useState } from 'react'
import { JobCard, fmtDate, fmtTime, hoursUntil, isTodayBkk } from '@/components/staff/JobCard'
import CancelReasonModal, { CancelReason } from '@/components/staff/CancelReasonModal'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default function SendCarQueueClient({ jobs }: { jobs: any[] }) {
  const [query, setQuery] = useState('')
  const [cancelledIds, setCancelledIds] = useState<Set<string>>(new Set())
  const [cancelling, setCancelling] = useState<string | null>(null)
  const [cancelTarget, setCancelTarget] = useState<string | null>(null)

  const handleCancel = async (reason: CancelReason, note: string) => {
    const bookingId = cancelTarget
    if (!bookingId) return
    setCancelling(bookingId)
    try {
      await fetch('/api/staff/booking/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookingId, reason, note }),
      })
      setCancelledIds(prev => { const s = new Set(prev); s.add(bookingId); return s })
      setCancelTarget(null)
    } finally {
      setCancelling(null)
    }
  }

  const filtered = useMemo(() => {
    const visible = jobs.filter((b: any) => !cancelledIds.has(b.id)) // eslint-disable-line @typescript-eslint/no-explicit-any
    const q = query.trim().toLowerCase()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const list = !q ? visible : visible.filter((b: any) =>
      (b.customer_name ?? '').toLowerCase().includes(q) ||
      (b.customer_phone ?? '').toLowerCase().includes(q)
    )
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return [...list].sort((a: any, b: any) => new Date(a.start_datetime).getTime() - new Date(b.start_datetime).getTime())
  }, [jobs, query, cancelledIds])

  return (
    <div className="section-pad">
      <input
        type="text"
        value={query}
        onChange={e => setQuery(e.target.value)}
        placeholder="🔍 ค้นหาชื่อ หรือเบอร์โทรลูกค้า"
        style={{
          width: '100%', boxSizing: 'border-box', padding: '12px 14px', marginBottom: '12px',
          borderRadius: '12px', border: '1.5px solid #e5e7eb', fontSize: '14px',
          fontFamily: 'inherit', background: '#fff',
        }}
      />

      {filtered.length === 0 && !query.trim() && (
        <div style={{ fontSize: '13px', color: '#9ca3af', textAlign: 'center', padding: '20px 0' }}>
          ไม่มีคิวส่งรถตอนนี้
        </div>
      )}

      {filtered.length === 0 && query.trim() && (
        <div style={{ fontSize: '13px', color: '#9ca3af', textAlign: 'center', padding: '20px 0' }}>
          ไม่พบคิวจองที่ตรงกับ &quot;{query}&quot;
        </div>
      )}

      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
      {filtered.map((b: any) => {
        const bike = b.bikes
        const hrs = hoursUntil(b.start_datetime)
        const overdue = hrs < 0
        const today = isTodayBkk(b.start_datetime)
        const bikeLabel = bike
          ? `${bike.license_plate} ${bike.brand} ${bike.model}`
          : `${b.requested_brand ?? ''} ${b.requested_model ?? ''} (ยังไม่ได้กำหนดรถ)`
        const badge = overdue
          ? `⚠️ เลยเวลา ${Math.abs(hrs)} ชม.`
          : today ? (hrs === 0 ? '🔔 ถึงเวลาแล้ว!' : `⏰ อีก ${hrs} ชม.`)
          : `📅 ${fmtDate(b.start_datetime)}`
        const reassignNote = b.original_requested_brand && b.original_requested_model &&
          (b.original_requested_brand !== b.requested_brand || b.original_requested_model !== b.requested_model)
          ? `⚠️ รุ่นเดิม: ${b.original_requested_brand} ${b.original_requested_model} → เปลี่ยนเป็น: ${b.requested_brand} ${b.requested_model}${b.reassign_reason ? ` (${b.reassign_reason})` : ''}`
          : undefined
        const blacklistNote = b.blacklist_watch ? `🔍 เฝ้าระวัง — ${b.blacklist_watch_reason ?? 'ตรงกับแบล็คลิสต์'}` : undefined
        // บริการรับ-ส่งถึงที่ (จองออนไลน์): ป้ายชนิดบริการ + ลิงก์นำทางจากพิกัดที่ลูกค้าปัก
        const dinfo = b.delivery_type === 'offsite' ? (b.web_payload?.delivery ?? null) : null
        const svcLabel = dinfo
          ? [dinfo.dropoff ? 'ส่งรถถึงที่' : null, dinfo.pickup ? 'รับรถคืนถึงที่' : null].filter(Boolean).join(' + ') || 'ส่งถึงที่'
          : 'ส่งนอกสถานที่'
        const deliveryNote = b.delivery_type === 'offsite'
          ? `🛵 ${svcLabel} — ${b.delivery_address || 'ไม่ระบุที่อยู่'}${dinfo?.fee ? ` · ค่าบริการ ฿${Number(dinfo.fee).toLocaleString()} (เก็บหน้างาน)` : ''}`
          : undefined
        const mapHref = dinfo?.lat != null && dinfo?.lng != null
          ? `https://www.google.com/maps?q=${dinfo.lat},${dinfo.lng}` : undefined
        return (
          <JobCard
            key={b.id}
            dotColor={overdue ? '#dc2626' : today ? '#111827' : '#9ca3af'}
            photoUrl={bike?.photo_url} bikeColor={bike?.color}
            title={`ส่งรถ — ${bikeLabel}`}
            badge={badge}
            badgeBg={overdue ? '#fef2f2' : today ? '#f1f5f9' : '#f1f5f9'}
            badgeColor={overdue ? '#dc2626' : today ? '#111827' : '#374151'}
            meta1={`👤 ${b.customer_name}${b.customer_phone ? ` • ${b.customer_phone}` : ''}`}
            meta2={`📅 รับรถ ${fmtDate(b.start_datetime)} ${fmtTime(b.start_datetime)} น. • ${b.total_days} วัน`}
            meta3={deliveryNote}
            meta4={reassignNote}
            meta5={blacklistNote}
            mapHref={mapHref}
            href={`/staff/assign/${b.id}`} btnColor="#111827"
            editHref={`/staff/booking/edit/${b.id}`}
            cardHref={bike?.id ? `/staff/bikes/${bike.id}/menu` : undefined}
            onCancel={() => setCancelTarget(b.id)}
            cancelDisabled={cancelling === b.id}
          />
        )
      })}

      <CancelReasonModal
        key={cancelTarget ?? 'closed'}
        open={!!cancelTarget}
        busy={!!cancelling}
        onConfirm={handleCancel}
        onClose={() => setCancelTarget(null)}
      />
    </div>
  )
}
