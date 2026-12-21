import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { getPromoPayDays, resolveSingleBikeRate } from '@/lib/bikeCatalog'
import { getBranchFestivalPeriods } from '@/lib/festival'
import BookingForm from './BookingForm'

export const dynamic = 'force-dynamic'

export default async function BookingPage({
  params,
  searchParams,
}: {
  params: { bikeId: string }
  searchParams: { from?: string; to?: string }
}) {
  const cookieStore = await cookies()
  const staffId = cookieStore.get('kuma_staff_id')?.value
  if (!staffId) redirect('/staff/login')

  const supabase = createAdminClient()

  const [{ data: bike }, { data: promotions }] = await Promise.all([
    supabase
      .from('bikes')
      .select('id, license_plate, brand, model, color, year, branch_id, daily_rate, monthly_rate, deposit_amount, odometer')
      .eq('id', params.bikeId)
      .single(),
    supabase
      .from('promotions')
      .select('id, code, description, discount_type, discount_value')
      .eq('is_active', true)
      .order('created_at', { ascending: true }),
  ])

  if (!bike) redirect('/staff/search')

  const resolvedBike = await resolveSingleBikeRate(supabase, bike)
  const [promoPayDays, festivalPeriods] = await Promise.all([
    getPromoPayDays(supabase, bike.brand, bike.model, bike.branch_id),
    getBranchFestivalPeriods(supabase, bike.branch_id),
  ])

  return (
    <BookingForm
      bike={resolvedBike}
      staffId={staffId}
      promotions={promotions ?? []}
      preFrom={searchParams.from ?? null}
      preTo={searchParams.to ?? null}
      promoPayDays={promoPayDays}
      festivalPeriods={festivalPeriods}
    />
  )
}
