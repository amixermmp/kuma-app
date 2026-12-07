import { notFound } from 'next/navigation'
import Image from 'next/image'
import { createAdminClient } from '@/lib/supabase/admin'
import { resolveWebBranch } from '@/lib/booking/service'
import { UNRENTABLE_STATUSES } from '@/lib/availability'
import BookingClient, { type FleetModel } from './BookingClient'

export const dynamic = 'force-dynamic'

export default async function BookPage({ params }: { params: { branch: string } }) {
  const admin = createAdminClient()
  const branch = await resolveWebBranch(admin, params.branch)
  if (!branch) notFound()

  if (!branch.enabled) {
    return (
      <div className="app-wrap" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24, textAlign: 'center' }}>
        <Image src="/kuma-logo.png" alt="Kuma Car Rental" width={180} height={180} priority style={{ objectFit: 'contain' }} />
        <h1 style={{ fontSize: 18, fontWeight: 800, color: 'var(--text)' }}>ยังไม่เปิดให้จองออนไลน์</h1>
        <p style={{ fontSize: 14, color: 'var(--text2)', lineHeight: 1.6 }}>
          สาขา{branch.name} ยังไม่เปิดระบบจองออนไลน์ในขณะนี้<br />ติดต่อแอดมินผ่าน LINE เพื่อจองได้เลยค่ะ
        </p>
      </div>
    )
  }

  // รายการรุ่นของสาขา (โชว์ section "รถพร้อมเช่า" บน landing — ราคาเริ่มต้น + จำนวนคันในรุ่น)
  const { data: bikeRows } = await admin
    .from('bikes')
    .select('brand, model, daily_rate, status')
    .eq('branch_id', branch.branchId)
  const fleetMap = new Map<string, FleetModel>()
  for (const b of bikeRows ?? []) {
    if (UNRENTABLE_STATUSES.includes(b.status)) continue
    const rate = Number(b.daily_rate) || 0 // บางคันยังไม่ตั้งราคา (null) → 0 = "สอบถามราคา"
    const key = `${b.brand}__${b.model}`
    const cur = fleetMap.get(key)
    if (!cur) fleetMap.set(key, { brand: b.brand, model: b.model, daily_rate: rate, count: 1 })
    else {
      cur.count += 1
      if (rate > 0 && (cur.daily_rate === 0 || rate < cur.daily_rate)) cur.daily_rate = rate
    }
  }
  const fleet = Array.from(fleetMap.values()).sort((a, b) => (a.daily_rate || 1e9) - (b.daily_rate || 1e9))

  // รูปรีวิวตั้งจากหลังบ้าน (per-branch) — null = ยังไม่เคยตั้ง (คอลัมน์อาจยังไม่มี) ให้ BookingClient fallback รูปในโค้ด
  let reviewPhotos: string[] | null = null
  const { data: rp, error: rpErr } = await admin
    .from('branch_settings').select('web_review_photos').eq('branch_id', branch.branchId).maybeSingle()
  if (!rpErr && Array.isArray(rp?.web_review_photos)) reviewPhotos = (rp!.web_review_photos as unknown[]).filter((u): u is string => typeof u === 'string')

  return (
    <BookingClient
      branchId={branch.branchId}
      branchName={branch.name}
      fee={branch.fee}
      promptpayReady={branch.promptpayReady}
      qrImageUrl={branch.qrImageUrl}
      fleet={fleet}
      delivery={branch.delivery}
      reviewPhotos={reviewPhotos}
      shopAddress={branch.address}
      slug={params.branch}
    />
  )
}
