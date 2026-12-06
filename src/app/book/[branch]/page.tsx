import { notFound } from 'next/navigation'
import Image from 'next/image'
import { createAdminClient } from '@/lib/supabase/admin'
import { resolveWebBranch } from '@/lib/booking/service'
import BookingClient from './BookingClient'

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

  return (
    <BookingClient
      branchId={branch.branchId}
      branchName={branch.name}
      fee={branch.fee}
      promptpayReady={branch.promptpayReady}
      qrImageUrl={branch.qrImageUrl}
    />
  )
}
