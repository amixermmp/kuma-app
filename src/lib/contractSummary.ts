// ข้อความสรุปการเช่าให้พนักงานก๊อปส่งลูกค้า (เสียงผู้หญิง) — ใช้ตัวเดียวกันทั้งหน้าทำสัญญา หน้าสำเร็จ และหน้าสัญญา
// วัน-เวลาทั้งหมดเป็นเวลาไทย ('YYYY-MM-DDTHH:mm' หรือ 'YYYY-MM-DD') ไม่ใส่ราคา (ลูกค้ารู้ตอนมาเช่าแล้ว)
// ZAME (theme 'zame') ขึ้นสองภาษา ไทย / English เหมือนใบจอง

export type ContractSummaryInput = {
  theme: 'kuma' | 'zame'
  type: 'daily' | 'monthly'
  brand: string
  model: string
  plate: string
  startLocal: string            // เวลารับรถ รายเดือนอาจไม่มีเวลา (ส่งมาแค่วันที่)
  endLocal?: string | null      // เวลาคืน (รายวันเท่านั้น)
  paymentDay?: number | null    // วันครบกำหนดชำระ (รายเดือนเท่านั้น)
  fuelFull: boolean             // ตอนส่งรถ น้ำมันเต็มถังไหม (false = ไม่เต็ม ทางร้านแถมให้)
  depositAmount?: number | null          // ยอดมัดจำ (0 = ไม่มี/นักศึกษา/มีหลักฐานที่พัก)
  depositMethod?: 'cash' | 'id_card' | null // วางบัตรประชาชนแทนมัดจำ (id_card) หรือเงิน (cash)
  returnType?: 'shop' | 'offsite' | null
  returnAddress?: string | null
  returnFee?: number | null
  emergencyPhone?: string | null
  todayLocal: string            // วันนี้ตามเวลาไทย 'YYYY-MM-DD' — ใช้เลือกคำว่า "วันนี้" กับ "วันที่"
  // เตือนน้ำมันเครื่องสำหรับเช่ายาว — เด็กไม่ได้เห็นรถหลายวัน ให้ลูกค้าเช็กไมล์เองพอถึงให้เข้ามาเปลี่ยน
  rentalDays?: number | null       // จำนวนวันเช่า (รายวัน); รายเดือนถือว่ายาวเสมอ ไม่ต้องส่ง
  odometerNow?: number | null      // ไมล์ปัจจุบันของรถ (ไม่มี = ไม่โชว์บรรทัดนี้)
  engineDueKm?: number | null      // เลขไมล์ครบรอบเปลี่ยนน้ำมันเครื่อง (next_due_km) ถ้ามี
  engineIntervalKm?: number | null // ระยะต่อรอบน้ำมันเครื่อง (ดีฟอลต์ 1000)
}

const TZ = 'Asia/Bangkok'
// เช่าตั้งแต่กี่วันขึ้นไปถึงแนบบรรทัดเตือนน้ำมันเครื่อง (รายเดือนเข้าเงื่อนไขเสมอ)
const LONG_RENTAL_DAYS = 10
const DEFAULT_ENGINE_INTERVAL_KM = 1000

const parts = (local: string) => ({
  date: local.slice(0, 10),
  time: local.length >= 16 ? local.slice(11, 16) : null,
})
const thDate = (date: string) => new Date(`${date}T00:00:00+07:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit', timeZone: TZ })
const enDate = (date: string) => new Date(`${date}T00:00:00+07:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TZ })

export function bangkokTodayLocal(): string {
  return new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10)
}

export function buildContractSummary(i: ContractSummaryInput): string {
  const zame = i.theme === 'zame'
  // อีโมจิหน้าบรรทัดมีที่ฝั่งไทยแล้ว ไม่ซ้ำฝั่งอังกฤษ
  const bi = (th: string, en: string) => zame ? `${th} / ${en.replace(/^[^\x00-\x7F]+\s*/, '')}` : th

  const start = parts(i.startLocal)
  const isToday = start.date === i.todayLocal

  const lines: (string | null)[] = []

  lines.push(`${bi(
    isToday ? 'ขอบคุณที่ใช้บริการค่ะ ขออนุญาตส่งสรุปการเช่าวันนี้นะคะ' : 'ขอบคุณที่ใช้บริการค่ะ ขออนุญาตส่งสรุปการเช่านะคะ',
    isToday ? "Thank you for choosing us. Here is today's rental summary" : 'Thank you for choosing us. Here is your rental summary',
  )} 🛵`)
  lines.push(bi(`รุ่น ${i.brand} ${i.model} ทะเบียน ${i.plate}`, `Model: ${i.brand} ${i.model}, Plate: ${i.plate}`))
  lines.push(bi(
    `${isToday ? 'รับรถวันนี้' : 'รับรถวันที่'} ${thDate(start.date)}${start.time ? ` เวลา ${start.time} น.` : ''}`,
    `Pick-up: ${enDate(start.date)}${start.time ? `, ${start.time}` : ''}`,
  ))

  if (i.type === 'daily' && i.endLocal) {
    const end = parts(i.endLocal)
    lines.push(bi(
      `คืนรถวันที่ ${thDate(end.date)}${end.time ? ` เวลา ${end.time} น.` : ''}`,
      `Return: ${enDate(end.date)}${end.time ? `, ${end.time}` : ''}`,
    ))
    const addr = (i.returnAddress ?? '').trim()
    if (i.returnType === 'offsite' && addr) {
      const paid = (i.returnFee ?? 0) > 0
      lines.push(bi(
        `📍 คืนรถนอกสถานที่ ทางร้านไปรับที่ ${addr} ในวันที่ ${thDate(end.date)}${end.time ? ` เวลา ${end.time} น.` : ''}${paid ? ' ชำระค่าบริการแล้วนะคะ' : ' นะคะ'}`,
        `📍 Off-site return: we will pick up the bike at ${addr} on ${enDate(end.date)}${end.time ? `, ${end.time}` : ''}.${paid ? ' Service fee paid.' : ''}`,
      ))
    }
    lines.push(bi('⏱ หากต้องการต่อเวลา มีค่าบริการชั่วโมงละ 50 บาทค่ะ', '⏱ Extension fee: 50 THB per hour'))
    lines.push(bi('📩 การต่อเวลาต้องสอบถามแอดมินก่อน เพื่อตรวจสอบว่าสามารถต่อได้ไหมนะคะ', '📩 Please ask our admin first to check if an extension is possible'))
  }

  if (i.type === 'monthly' && i.paymentDay) {
    lines.push(bi(`📅 ครบกำหนดชำระค่าเช่าทุกวันที่ ${i.paymentDay} ของเดือนนะคะ`, `📅 Rent is due on day ${i.paymentDay} of every month`))
  }

  lines.push(i.fuelFull
    ? bi('⛽ น้ำมันเติมแก๊สโซฮอล์ 95 ตอนรับรถน้ำมันเต็มถัง ตอนคืนลูกค้าเติมคืนทางร้านเต็มถังนะคะ', '⛽ Fuel: Gasohol 95. The tank is full at pick-up. Please refill it to full before returning it to us')
    : bi('⛽ น้ำมันเติมแก๊สโซฮอล์ 95 ตอนรับรถน้ำมันไม่เต็มถัง (ทางร้านแถมให้) ตอนคืนไม่ต้องเติมนะคะ', '⛽ Fuel: Gasohol 95. The tank is not full at pick-up (complimentary). No need to refill when returning'))

  // มัดจำ — แสดงทุกกรณี (วางบัตร ปชช. / มัดจำเงิน / ไม่มีมัดจำ)
  const dep = i.depositAmount ?? 0
  lines.push(i.depositMethod === 'id_card'
    ? bi('🪪 วางบัตรประชาชนไว้แทนมัดจำ ทางร้านคืนบัตรให้ตอนมาคืนรถนะคะ', '🪪 ID card held in place of a deposit — returned when you bring the bike back')
    : dep > 0
      ? bi(`💰 มัดจำ ${dep.toLocaleString()} บาท ทางร้านเก็บไว้เป็นหลักประกัน คืนให้ตอนคืนรถนะคะ`, `💰 Deposit: ${dep.toLocaleString()} THB, held as security and returned when you return the bike`)
      : bi('💰 รายการนี้ไม่มีมัดจำค่ะ', '💰 No deposit required for this rental'))

  // บรรทัดเตือนน้ำมันเครื่อง — เฉพาะเช่ายาว (รายเดือน หรือ รายวัน ≥ LONG_RENTAL_DAYS วัน) และรู้ไมล์ปัจจุบัน
  const isLong = i.type === 'monthly' || (i.rentalDays != null && i.rentalDays >= LONG_RENTAL_DAYS)
  if (isLong && i.odometerNow != null) {
    const interval = i.engineIntervalKm ?? DEFAULT_ENGINE_INTERVAL_KM
    // มีเลขครบรอบจริงใช้เลย ไม่มีก็คำนวณ "ไมล์ปัจจุบัน + ระยะต่อรอบ" แล้วปัดลงหลักร้อยให้เลขสวย (เตือนก่อนเล็กน้อย ดีกว่าเลยกำหนด)
    const dueKm = Math.floor((i.engineDueKm ?? i.odometerNow + interval) / 100) * 100
    lines.push(dueKm <= i.odometerNow
      ? bi('🔧 รถถึงกำหนดเปลี่ยนน้ำมันเครื่องแล้ว รบกวนแจ้งนัดเข้ามาเปลี่ยนได้เลยนะคะ (ฟรี ตามรอบดูแลรถ)', '🔧 The engine oil change is already due — please contact us to schedule it (free routine care)')
      : bi(`🔧 รถครบกำหนดเปลี่ยนน้ำมันเครื่องที่เลขไมล์ประมาณ ${dueKm.toLocaleString()} กม. หากเลขไมล์หน้าปัดถึง รบกวนแจ้งนัดเข้ามาเปลี่ยนน้ำมันเครื่องนะคะ (ฟรี ตามรอบดูแลรถ)`, `🔧 The engine oil is due at about ${dueKm.toLocaleString()} km. When your odometer reaches it, please contact us to schedule a change (free routine care)`))
  }

  const phone = (i.emergencyPhone ?? '').trim()
  if (phone) lines.push(bi(`🚨 เกิดเหตุฉุกเฉิน โทร ${phone}`, `🚨 Emergency: ${phone}`))

  return lines.filter((l): l is string => !!l).join('\n')
}
