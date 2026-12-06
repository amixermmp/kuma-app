import { notFound } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { resolveWebBranch } from '@/lib/booking/service'
import StatusClient from './StatusClient'

export const dynamic = 'force-dynamic'

export default async function BookingStatusPage({ params }: { params: { branch: string } }) {
  const admin = createAdminClient()
  const branch = await resolveWebBranch(admin, params.branch)
  if (!branch) notFound()

  return <StatusClient branchId={branch.branchId} branchName={branch.name} slug={params.branch} />
}
