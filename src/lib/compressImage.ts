// ต่อคิวบีบรูปทีละใบ — แนบรูปหลายใบรัวๆ ตอนทำสัญญา ถ้าถอดรหัสรูปใหญ่+สร้าง canvas พร้อมกันหลายใบ
// หน่วยความจำ iPhone Safari เต็มแล้วหน้าจอขาว/ค้าง
let compressQueue: Promise<unknown> = Promise.resolve()

// ── Web Worker ประมวลผลรูป (ถ้าเบราว์เซอร์รองรับ) ─────────────────────────────
// ถอดรหัส/ย่อ/encode ในหน่วยความจำของ worker แล้วคืนทันที — แรมแท็บหลักไม่สะสมจากรูปกล้องสดหลายใบ
// (ต้นเหตุจริงของอาการค้าง/จอขาวหลังถ่ายหลายรูปบน iPhone: เพดานแรมต่อแท็บของ Safari) ไม่รองรับ = ใช้ main-thread เดิม
type WorkerMode = 'compress' | 'thumb'
let imgWorker: Worker | null = null
let workerUnavailable = false
let jobSeq = 0
const pendingJobs = new Map<number, { resolve: (b: Blob) => void; reject: (e: Error) => void }>()

function getImgWorker(): Worker | null {
  if (workerUnavailable) return null
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') { workerUnavailable = true; return null }
  if (imgWorker) return imgWorker
  try {
    const w = new Worker(new URL('./compress.worker.ts', import.meta.url))
    w.onmessage = (e: MessageEvent<{ id: number; blob?: Blob; error?: string }>) => {
      const { id, blob, error } = e.data
      const p = pendingJobs.get(id)
      if (!p) return
      pendingJobs.delete(id)
      if (error || !blob) p.reject(new Error(error || 'worker failed'))
      else p.resolve(blob)
    }
    w.onerror = () => {
      // worker พัง — เลิกใช้ worker แล้วปฏิเสธงานค้าง (ตัวเรียกจะ fallback ไป main-thread)
      workerUnavailable = true
      imgWorker = null
      pendingJobs.forEach(p => p.reject(new Error('worker error')))
      pendingJobs.clear()
    }
    imgWorker = w
    return w
  } catch {
    workerUnavailable = true
    return null
  }
}

function runInWorker(blob: Blob, maxKB: number, maxDim: number, mode: WorkerMode): Promise<Blob> {
  const w = getImgWorker()
  if (!w) return Promise.reject(new Error('no worker'))
  return new Promise<Blob>((resolve, reject) => {
    const id = ++jobSeq
    pendingJobs.set(id, { resolve, reject })
    w.postMessage({ id, blob, maxKB, maxDim, mode })
  })
}

/**
 * Compress an image file to ≤ maxKB using Canvas API.
 * Returns a Blob (JPEG).
 * maxDim = ด้านยาวสุดของรูปหลังย่อ (px) — รูปที่ไม่ต้องชัดมากส่งค่าเล็กลงได้ เบาทั้งเครื่องและที่เก็บ
 */
export function compressImage(file: File, maxKB = 200, maxDim = 1920): Promise<Blob> {
  const run = async () => {
    try { return await runInWorker(file, maxKB, maxDim, 'compress') }
    catch { return compressImageNow(file, maxKB, maxDim) } // เบราว์เซอร์ไม่รองรับ worker — ทำบน main-thread เดิม
  }
  const result = compressQueue.then(run, run)
  compressQueue = result.catch(() => undefined)
  return result
}

async function compressImageNow(file: File, maxKB: number, maxDim: number): Promise<Blob> {
  // ใช้ createImageBitmap ถ้าได้ — ถอดรหัสนอก main thread แล้ว bitmap.close() คืนหน่วยความจำทันทีแบบบังคับ
  // (new Image() บน iOS Safari ถือข้อมูล decode ของรูปกล้องเต็มๆ (~12MP) ไว้ไม่คืนเร็วพอ ถ่ายสะสม 6-7 รูป
  //  ชนเพดานแรม "ต่อแท็บ" ของ Safari (~1-1.5GB ไม่ขึ้นกับแรมเครื่อง) จนแท็บค้าง/รีเฟรช = กล้องเปิดไม่ได้/จอขาว)
  if (typeof createImageBitmap === 'function') {
    try {
      return await compressViaBitmap(file, maxKB, maxDim)
    } catch {
      // createImageBitmap อ่านไฟล์บางฟอร์แมตไม่ได้ในบางเบราว์เซอร์ — ถอยไปวิธี <img> เดิม
    }
  }
  return compressViaImg(file, maxKB, maxDim)
}

async function compressViaBitmap(file: File, maxKB: number, maxDim: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  try {
    let { width, height } = bitmap
    if (width > maxDim || height > maxDim) {
      const ratio = Math.min(maxDim / width, maxDim / height)
      width = Math.round(width * ratio)
      height = Math.round(height * ratio)
    }
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas not supported')
    ctx.drawImage(bitmap, 0, 0, width, height)
    bitmap.close() // คืนข้อมูล decode ทันที ไม่รอ GC (จุดสำคัญที่กันแรมต่อแท็บเต็ม)
    return await encodeJpeg(canvas, maxKB)
  } finally {
    try { bitmap.close() } catch { /* ปิดไปแล้ว */ }
  }
}

function compressViaImg(file: File, maxKB: number, maxDim: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const objectUrl = URL.createObjectURL(file)

    img.onload = () => {
      let { width, height } = img
      if (width > maxDim || height > maxDim) {
        const ratio = Math.min(maxDim / width, maxDim / height)
        width = Math.round(width * ratio)
        height = Math.round(height * ratio)
      }

      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) { URL.revokeObjectURL(objectUrl); reject(new Error('Canvas not supported')); return }
      ctx.drawImage(img, 0, 0, width, height)
      // revoke หลังวาดเสร็จเท่านั้น — canvas มีพิกเซลของตัวเองแล้ว (revoke ก่อน drawImage บางมือถือได้รูปดำ)
      URL.revokeObjectURL(objectUrl)

      encodeJpeg(canvas, maxKB).then(
        blob => { img.src = ''; resolve(blob) },
        err => { img.src = ''; reject(err) },
      )
    }

    img.onerror = () => { URL.revokeObjectURL(objectUrl); reject(new Error('Image load failed')) }
    img.src = objectUrl
  })
}

// ลดคุณภาพ JPEG ลงทีละขั้นจนขนาด ≤ maxKB แล้วคืนหน่วยความจำ canvas ทันที
function encodeJpeg(canvas: HTMLCanvasElement, maxKB: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    let quality = 0.85
    const release = () => { canvas.width = 0; canvas.height = 0 }
    const attempt = () => {
      canvas.toBlob(blob => {
        if (!blob) { release(); reject(new Error('Compression failed')); return }
        if (blob.size <= maxKB * 1024 || quality <= 0.15) {
          release()
          resolve(blob)
        } else {
          quality = Math.round((quality - 0.1) * 100) / 100
          attempt()
        }
      }, 'image/jpeg', quality)
    }
    attempt()
  })
}

/**
 * รูปย่อสำหรับโชว์พรีวิวบนหน้าเว็บ — คนละตัวกับรูปที่อัปโหลดจริง (ยังเป็นตัวเต็ม)
 * <img> พรีวิวรูปเต็มหลายใบค้างในหน่วยความจำ "ต่อแท็บ" ของ Safari (~จำกัดไม่ขึ้นกับแรมเครื่อง) จนแท็บถูกรีเฟรช = จอขาว
 * ย่อก่อนแสดง = แรมที่ค้างต่อรูปลดลงหลายเท่า (รูปที่อัปโหลด/เก็บยังชัดเต็ม)
 */
export function makeThumbnail(file: Blob, maxDim = 480): Promise<Blob> {
  const run = async () => {
    try { return await runInWorker(file, 120, maxDim, 'thumb') }
    catch { return makeThumbnailNow(file, maxDim) }
  }
  const result = compressQueue.then(run, run)
  compressQueue = result.catch(() => undefined)
  return result
}

async function makeThumbnailNow(file: Blob, maxDim: number): Promise<Blob> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file)
      try {
        let { width, height } = bitmap
        if (width > maxDim || height > maxDim) {
          const r = Math.min(maxDim / width, maxDim / height)
          width = Math.round(width * r); height = Math.round(height * r)
        }
        const canvas = document.createElement('canvas')
        canvas.width = width; canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('Canvas not supported')
        ctx.drawImage(bitmap, 0, 0, width, height)
        bitmap.close()
        const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/jpeg', 0.72))
        canvas.width = 0; canvas.height = 0
        if (!blob) throw new Error('Thumbnail failed')
        return blob
      } finally { try { bitmap.close() } catch { /* ปิดไปแล้ว */ } }
    } catch { /* fallback <img> */ }
  }
  return new Promise((resolve, reject) => {
    const img = new Image()
    const objectUrl = URL.createObjectURL(file)
    img.onload = () => {
      let { width, height } = img
      if (width > maxDim || height > maxDim) {
        const r = Math.min(maxDim / width, maxDim / height)
        width = Math.round(width * r); height = Math.round(height * r)
      }
      const canvas = document.createElement('canvas')
      canvas.width = width; canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) { URL.revokeObjectURL(objectUrl); reject(new Error('Canvas not supported')); return }
      ctx.drawImage(img, 0, 0, width, height)
      URL.revokeObjectURL(objectUrl)
      canvas.toBlob(blob => {
        canvas.width = 0; canvas.height = 0; img.src = ''
        if (!blob) { reject(new Error('Thumbnail failed')); return }
        resolve(blob)
      }, 'image/jpeg', 0.72)
    }
    img.onerror = () => { URL.revokeObjectURL(objectUrl); reject(new Error('Image load failed')) }
    img.src = objectUrl
  })
}

/**
 * Downscale an image to ≤ maxDim px while keeping PNG transparency (no JPEG re-encode).
 * ใช้กับกรอบ/สติ๊กเกอร์ที่ต้องคงพื้นหลังโปร่งใสไว้ — compressImage() ข้างบนบังคับเป็น JPEG ทำให้พื้นโปร่งใสหายไป
 */
export async function compressImagePng(file: File, maxDim = 1600): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const objectUrl = URL.createObjectURL(file)

    img.onload = () => {
      let { width, height } = img
      if (width > maxDim || height > maxDim) {
        const ratio = Math.min(maxDim / width, maxDim / height)
        width = Math.round(width * ratio)
        height = Math.round(height * ratio)
      }

      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) { URL.revokeObjectURL(objectUrl); reject(new Error('Canvas not supported')); return }
      ctx.drawImage(img, 0, 0, width, height)
      URL.revokeObjectURL(objectUrl)

      canvas.toBlob(blob => {
        if (!blob) { reject(new Error('Compression failed')); return }
        resolve(blob)
      }, 'image/png')
    }

    img.onerror = () => { URL.revokeObjectURL(objectUrl); reject(new Error('Image load failed')) }
    img.src = objectUrl
  })
}
