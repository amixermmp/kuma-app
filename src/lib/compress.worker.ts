// Web Worker: ถอดรหัส + ย่อ + encode รูปในหน่วยความจำแยกจากแท็บหลัก แล้วคืนผลทันทีเมื่อเสร็จ
// กันแรม "ต่อแท็บ" ของ iOS Safari สะสมจากการถอดรหัสรูปกล้องสดหลายใบจนแท็บค้าง/รีเฟรช (จอขาว)
// รองรับเฉพาะเบราว์เซอร์ที่มี OffscreenCanvas + createImageBitmap (ฝั่งเรียกมี fallback main-thread ให้)

type Job = { id: number; blob: Blob; maxKB: number; maxDim: number; mode: 'compress' | 'thumb' }

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<Job>) => void) | null
  postMessage: (msg: unknown) => void
}

ctx.onmessage = async (e: MessageEvent<Job>) => {
  const { id, blob, maxKB, maxDim, mode } = e.data
  try {
    const bitmap = await createImageBitmap(blob)
    let width = bitmap.width
    let height = bitmap.height
    if (width > maxDim || height > maxDim) {
      const r = Math.min(maxDim / width, maxDim / height)
      width = Math.round(width * r)
      height = Math.round(height * r)
    }
    const canvas = new OffscreenCanvas(width, height)
    const c2d = canvas.getContext('2d')
    if (!c2d) { bitmap.close(); throw new Error('no 2d context') }
    c2d.drawImage(bitmap, 0, 0, width, height)
    bitmap.close() // คืนข้อมูล decode ทันที

    let quality = mode === 'thumb' ? 0.72 : 0.85
    let out = await canvas.convertToBlob({ type: 'image/jpeg', quality })
    if (mode === 'compress') {
      while (out.size > maxKB * 1024 && quality > 0.15) {
        quality = Math.round((quality - 0.1) * 100) / 100
        out = await canvas.convertToBlob({ type: 'image/jpeg', quality })
      }
    }
    ctx.postMessage({ id, blob: out })
  } catch (err) {
    ctx.postMessage({ id, error: String(err) })
  }
}

export {}
