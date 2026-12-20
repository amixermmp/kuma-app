import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import WebSettingsClient, { type ZoneRow, type ModelRow } from './WebSettingsClient'

export const dynamic = 'force-dynamic'

export default async function WebSettingsPage({ searchParams }: { searchParams: Promise<{ branch?: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/owner/login')

  const admin = createAdminClient()
  const { data: branchRows } = await admin.from('branches').select('id, name').order('name')
  const branches = branchRows ?? []

  // เลือกสาขา: ?branch= ก่อน → ถ้าไม่มี ใช้สาขาล่าสุดที่เลือก (cookie) → ถ้าไม่มี ใช้สาขาแรก
  const { branch: wanted } = await searchParams
  const cookieStore = await cookies()
  const remembered = cookieStore.get('web_settings_branch')?.value
  const chosenId = wanted ?? remembered
  const branch =
    branches.find(b => b.id === chosenId) ??
    branches[0]
  if (!branch) redirect('/owner/settings')

  const [zonesRes, bikesRes, pricingRes, webRes, settingsRes] = await Promise.all([
    admin.from('delivery_zones')
      .select('id, name_th, name_en, name_ja, name_zh, short_fee, long_fee, sort_order, active')
      .eq('branch_id', branch.id).order('sort_order').order('created_at'),
    admin.from('bikes').select('brand, model, photo_url, status').eq('branch_id', branch.id),
    admin.from('branch_model_pricing').select('brand, model, daily_rate, monthly_rate').eq('branch_id', branch.id),
    admin.from('web_model_settings').select('brand, model, visible, photo_url, sort_order, web_year, web_cc, monthly_hidden').eq('branch_id', branch.id),
    admin.from('branch_settings').select('line_id, web_monthly_closed, web_monthly_back_month, web_slug, web_booking_enabled, web_booking_fee, promptpay_id, web_qr_url, delivery_enabled, delivery_fee, delivery_radius_km, shop_lat, shop_lng').eq('branch_id', branch.id).maybeSingle(),
  ])

  const zones: ZoneRow[] = (zonesRes.data ?? []).map(z => ({
    id: z.id, name_th: z.name_th, name_en: z.name_en, name_ja: z.name_ja ?? '', name_zh: z.name_zh ?? '',
    short_fee: z.short_fee == null ? '' : String(Number(z.short_fee)),
    long_fee: z.long_fee == null ? '' : String(Number(z.long_fee)),
    sort_order: z.sort_order, active: z.active,
  }))

  const key = (b: string, m: string) => `${b}__${m}`
  const pricing = new Map((pricingRes.data ?? []).map(p => [key(p.brand, p.model), p]))
  const web = new Map((webRes.data ?? []).map(w => [key(w.brand, w.model), w]))
  const grouped = new Map<string, ModelRow>()
  for (const b of bikesRes.data ?? []) {
    if (b.status === 'retired' || b.status === 'inactive') continue
    const k = key(b.brand, b.model)
    const cur = grouped.get(k)
    if (cur) { cur.bikeCount++; if (!cur.fallbackPhoto && b.photo_url) cur.fallbackPhoto = b.photo_url; continue }
    const p = pricing.get(k)
    const w = web.get(k)
    grouped.set(k, {
      brand: b.brand, model: b.model, bikeCount: 1,
      dailyRate: p?.daily_rate == null ? null : Number(p.daily_rate),
      monthlyRate: p?.monthly_rate == null ? null : Number(p.monthly_rate),
      visible: w ? w.visible : true,
      monthlyHidden: (w as { monthly_hidden?: boolean })?.monthly_hidden === true,
      photoUrl: w?.photo_url ?? null,
      fallbackPhoto: b.photo_url ?? null,
      sortOrder: w?.sort_order ?? 0,
      webYear: (w as { web_year?: string | null })?.web_year ?? '',
      webCc: (w as { web_cc?: string | null })?.web_cc ?? '',
    })
  }
  const models = Array.from(grouped.values()).sort((a, b) => a.sortOrder - b.sortOrder || `${a.brand} ${a.model}`.localeCompare(`${b.brand} ${b.model}`))

  const s = settingsRes.data
  const isBookingMode = s?.web_booking_enabled === true

  // รูปรีวิว (ดึงแยก กันพังถ้าคอลัมน์ยังไม่มี) — ว่าง = ยังไม่ตั้ง
  let reviewPhotos: string[] = []
  const { data: rp, error: rpErr } = await admin
    .from('branch_settings').select('web_review_photos').eq('branch_id', branch.id).maybeSingle()
  if (!rpErr && Array.isArray(rp?.web_review_photos)) reviewPhotos = (rp!.web_review_photos as unknown[]).filter((u): u is string => typeof u === 'string')

  const booking = {
    enabled: s?.web_booking_enabled === true,
    slug: s?.web_slug ?? null,
    fee: s?.web_booking_fee == null ? 49 : Number(s.web_booking_fee),
    promptpayId: s?.promptpay_id ?? '',
    qrUrl: s?.web_qr_url ?? null,
    deliveryEnabled: s?.delivery_enabled === true,
    deliveryFee: s?.delivery_fee == null ? 0 : Number(s.delivery_fee),
    deliveryRadiusKm: s?.delivery_radius_km == null ? 0 : Number(s.delivery_radius_km),
    shopLat: s?.shop_lat == null ? null : Number(s.shop_lat),
    shopLng: s?.shop_lng == null ? null : Number(s.shop_lng),
    reviewPhotos,
  }

  return (
    <div className="app-wrap">
      <WebSettingsClient
        branches={branches}
        branchId={branch.id}
        mode={isBookingMode ? 'booking' : 'storefront'}
        booking={booking}
        lineId={s?.line_id ?? null}
        monthlyClosed={s?.web_monthly_closed === true}
        monthlyBackMonth={s?.web_monthly_back_month ?? null}
        zones={zones}
        models={models}
      />
    </div>
  )
}
