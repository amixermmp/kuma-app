import type { SupabaseClient } from '@supabase/supabase-js'
import { ENGINE_TASK } from './routineCycle'

// เลขไมล์ครบรอบเปลี่ยนน้ำมันเครื่อง (next_due_km) + ระยะต่อรอบ (interval_km) ของรถคันหนึ่ง
// ใช้เติมบรรทัดเตือนน้ำมันเครื่องในข้อความสรุปเช่ายาว (ดู buildContractSummary)
export async function getEngineOilDue(
  supabase: SupabaseClient,
  bikeId: string,
): Promise<{ dueKm: number | null; intervalKm: number | null }> {
  const { data } = await supabase
    .from('bike_routines')
    .select('next_due_km, interval_km')
    .eq('bike_id', bikeId)
    .eq('task_name', ENGINE_TASK)
    .maybeSingle()
  return { dueKm: data?.next_due_km ?? null, intervalKm: data?.interval_km ?? null }
}
