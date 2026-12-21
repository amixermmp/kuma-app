import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { parseFestivalPeriods } from '@/lib/festival'
import PromosClient from './PromosClient'

export const dynamic = 'force-dynamic'

export default async function PromosSettingsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/owner/login')

  const admin = createAdminClient()

  const [{ data: promotions }, { data: branchRows }, { data: settingsRows }] = await Promise.all([
    admin.from('promotions')
      .select('id, name, code, description, discount_type, discount_value, min_days, bonus_days, is_active, is_student_promo')
      .order('created_at'),
    admin.from('branches').select('id, name').order('name'),
    admin.from('branch_settings').select('branch_id, festival_periods'),
  ])

  const festivalMap = new Map((settingsRows ?? []).map(s => [s.branch_id, parseFestivalPeriods(s.festival_periods)]))
  const branches = (branchRows ?? []).map(b => ({
    id: b.id,
    name: b.name,
    festivalPeriods: festivalMap.get(b.id) ?? [],
  }))

  return (
    <div className="app-wrap">
      <PromosClient promotions={promotions ?? []} branches={branches} />
    </div>
  )
}
