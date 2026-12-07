'use server'

import { headers } from 'next/headers'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  searchAvailableForWeb,
  createWebHold,
  submitWebSlip,
  lookupWebBooking,
  type HoldCustomer,
  type WebDeliveryInput,
} from '@/lib/booking/service'

// ค้นรถว่าง (เช็กสวิตช์สาขาก่อน)
export async function searchAction(branchId: string, from: string, to: string) {
  const admin = createAdminClient()
  const { data: s } = await admin
    .from('branch_settings')
    .select('web_booking_enabled')
    .eq('branch_id', branchId)
    .maybeSingle()
  if (s?.web_booking_enabled !== true) return { ok: false as const, error: 'booking_disabled' as const }
  return searchAvailableForWeb(admin, branchId, from, to)
}

// ยืนยันจอง → กักรถ + ร่างใบจอง + คืน QR/เลขจอง
export async function confirmAction(input: {
  branchId: string
  brand: string
  model: string
  from: string
  to: string
  customer: HoldCustomer
  delivery?: WebDeliveryInput | null
  lineUserId?: string | null
  acceptedTerms?: boolean
}) {
  const admin = createAdminClient()
  const h = headers()
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? ''
  const proto = h.get('x-forwarded-proto') ?? 'https'
  const origin = host ? `${proto}://${host}` : ''
  return createWebHold(admin, { ...input, lang: 'th', origin })
}

// แนบสลิป → ตรวจ SlipOK → แปลงเป็นใบจอง
export async function slipAction(ref: string, slipBase64: string) {
  const admin = createAdminClient()
  return submitWebSlip(admin, ref, slipBase64)
}

// ตรวจสอบการจอง (ลูกค้าค้นด้วยเลขจอง + เบอร์)
export async function lookupAction(branchId: string, ref: string, phone: string) {
  const admin = createAdminClient()
  return lookupWebBooking(admin, branchId, ref, phone)
}
