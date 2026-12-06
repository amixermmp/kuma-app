// ตรวจสลิปผ่าน SlipOK — https://api.slipok.com
// ส่ง log:true → SlipOK ตรวจให้ครบ 3 ชั้น: ยอดตรง (1013) / บัญชีผู้รับตรงกับที่ผูกใน LIFF (1014) / สลิปซ้ำ (1012)
// ค่าลับอยู่ใน env เท่านั้น: SLIPOK_API_URL (รวม branch id ของ SlipOK แล้ว) + SLIPOK_API_KEY

export type SlipOkResult =
  | { ok: true; transRef: string; amount: number; raw: any }
  | { ok: false; code: number | null; message: string; delay?: number; transRef?: string; raw: any }

// slipBase64 = รูปสลิปเป็น base64 (SlipOK อ่าน QR จากรูปให้เอง — รองรับ v1.10+)
export async function verifySlip(slipBase64: string, amount: number): Promise<SlipOkResult> {
  const url = process.env.SLIPOK_API_URL
  const key = process.env.SLIPOK_API_KEY
  if (!url || !key) return { ok: false, code: null, message: 'slip_not_configured', raw: null }

  let res: Response
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-authorization': key },
      body: JSON.stringify({ files: slipBase64, log: true, amount }),
    })
  } catch (e) {
    return { ok: false, code: null, message: 'slip_network_error', raw: String(e) }
  }

  const body = await res.json().catch(() => null)
  if (res.ok && body?.success === true && body?.data?.success === true) {
    return { ok: true, transRef: String(body.data.transRef), amount: Number(body.data.amount), raw: body.data }
  }
  return {
    ok: false,
    code: typeof body?.code === 'number' ? body.code : null,
    message: typeof body?.message === 'string' ? body.message : 'slip_failed',
    delay: body?.data?.delay,
    transRef: body?.data?.transRef,
    raw: body,
  }
}
