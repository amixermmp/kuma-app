'use client'

import { useState, useEffect, useRef } from 'react'
import { bangkokToUTC, utcToBangkokLocal } from '@/lib/time'
import { searchAction, confirmAction, slipAction } from './actions'
import type { WebModel, WebDeliveryConfig } from '@/lib/booking/service'
import { Icon, INLINE_IC } from './Icon'
import { RENTAL_CONTRACT } from './rentalContract'

type Step = 'search' | 'select' | 'form' | 'pay' | 'done'
type Hold = { ref: string; expires_at: string; fee: number }
type DoneResult = { booking_ref: string }
export type FleetModel = { brand: string; model: string; daily_rate: number; count: number }

const DAY_MS = 86_400_000

// ── ข้อมูลร้านสาขาบางแสน (จาก Google Business ของร้าน) ──
const CONTACT = {
  phone: '090-292-2994',
  lineUrl: 'https://lin.ee/SzxJsuN',
  lineLabel: '@kumabangsaen',
  address: '322/6 ถนนลงหาดบางแสน ต.แสนสุข อ.เมือง จ.ชลบุรี 20130',
  hours: 'เปิดบริการทุกวัน 09:00–20:00 น.',
  mapUrl: 'https://maps.app.goo.gl/HQZzaLva7tNuBJ2BA',
}
const GOOGLE = { rating: 4.8, count: 49, reviewsUrl: 'https://maps.app.goo.gl/HQZzaLva7tNuBJ2BA' }
// รีวิวจริงจาก Google Business ของร้าน
const REVIEWS = [
  { name: 'Nattarinee Chansawang', stars: 5, text: 'บริการดีมากเลยค่ะ พนักงานพูดจาดีทุกคน เราลืมโทรศัพท์ไว้หน้ารถ พนักงานขับรถมาคืนให้ถึงที่เลยค่ะ น่ารักมากๆ 🥹 มารอบหน้าจะกลับมาใช้บริการแน่นอนค่ะ ❤️', date: 'สัปดาห์ที่แล้ว' },
  { name: 'pimmemoo', stars: 5, text: 'ร้านนี้ราคาน่ารัก บริการประทับใจมากค่ะ จองรถรุ่นนึงไว้แต่รถใช้ไม่ได้ ก็เลยอัปเกรดให้เป็นอีกรุ่น รถขับดี มีหมวกกันน็อกให้ บริการน่ารัก ไว้จะมาอุดหนุนนะคะ', date: 'เดือนที่แล้ว' },
  { name: 'ach', stars: 5, text: 'มาเช่ารถมอเตอร์ไซค์ร้านนี้ ดีมาก เป็นนักศึกษาฟรีมัดจำด้วย ราคาเช่าคุ้มดี เงื่อนไขและใช้เอกสารไม่ยุ่งยาก ประทับใจมากๆ ค่ะ เป็นกันเองมาก มีแถมเสื่อให้ไปนั่งที่หาดด้วย', date: '4 เดือนที่แล้ว' },
]
// รูปรีวิวจริงจากลูกค้า (กรอบแบรนด์ หน้าลูกค้าปิดไว้) — ใช้ในแถบเลื่อนอัตโนมัติ
const REVIEW_PHOTOS = Array.from({ length: 8 }, (_, i) => `/images/reviews/review-${i + 1}.jpg`)

// ── เอกสาร & เงื่อนไขการเช่า (ฮาร์ดโค้ดสำหรับสาขาบางแสน) ──
const RENTAL_DOCS: { who: string; items: string[] }[] = [
  { who: 'นักท่องเที่ยว', items: ['บัตรประชาชนตัวจริง หรือ พาสปอร์ตตัวจริง', 'หลักฐานจองโรงแรม'] },
  { who: 'นักศึกษา', items: ['บัตรประชาชนตัวจริง', 'บัตรนักศึกษา (ปีที่ยังศึกษาอยู่)', 'หลักฐานที่อยู่ (ทะเบียนบ้าน/สัญญาเช่าในชลบุรี)'] },
  { who: 'คนในพื้นที่ชลบุรี', items: ['บัตรประชาชนตัวจริง หรือ พาสปอร์ตตัวจริง', 'หลักฐานที่อยู่ (ทะเบียนบ้าน/สัญญาเช่าในชลบุรี)', 'หลักฐานที่ทำงาน (เช่น บัตรพนักงาน)'] },
]
const RENTAL_RULES: { ic: string; t: string; d: string }[] = [
  { ic: 'price', t: 'เงินมัดจำ (คืนเมื่อคืนรถ)', d: 'รายวัน 500 บาท · รายสัปดาห์/รายเดือน 1,000 บาท' },
  { ic: 'fuel', t: 'น้ำมัน', d: 'เติมแก๊สโซฮอล์ 95 — รับรถเต็มถัง คืนรถเต็มถัง' },
  { ic: 'pin', t: 'ระยะทางจำกัด', d: 'ใช้รถได้ในระยะ 15 กม.จากร้านเท่านั้น · ฝ่าฝืนมีค่าปรับ และหากรถเสียนอกพื้นที่ ลูกค้ารับผิดชอบทั้งหมด' },
  { ic: 'clock', t: 'เวลาเช่า', d: 'เช่า 1 วัน = 24 ชม. · เกินเวลา คิดเพิ่มชั่วโมงละ 50 บาท' },
  { ic: 'price', t: 'การชำระเงิน', d: 'คนไทย: โอนผ่านธนาคารเท่านั้น (ชื่อผู้โอนต้องตรงกับบัตรประชาชน) · ชาวต่างชาติ: เงินสด / QR' },
]
const RESERVE_NOTES: string[] = [
  'เอกสารไม่ครบ ขอสงวนสิทธิ์ปฏิเสธให้บริการ — หากมีเอกสารทดแทน ติดต่อแอดมินก่อนได้ค่ะ',
  'ขอสงวนสิทธิ์ปฏิเสธผู้เช่าที่มีรายชื่อใน Blacklist ของร้าน โดยไม่เปิดเผยเหตุผลหรือรายละเอียดภายใน',
]


function calcDays(fromLocal: string, toLocal: string): number {
  const s = new Date(fromLocal), e = new Date(toLocal)
  const d0 = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  return Math.max(1, Math.round((d0(e) - d0(s)) / DAY_MS))
}

function defaultRange() {
  const now = Date.now()
  const start = new Date(Math.ceil(now / 3_600_000) * 3_600_000)
  const end = new Date(start.getTime() + DAY_MS)
  return { from: utcToBangkokLocal(start.toISOString()), to: utcToBangkokLocal(end.toISOString()) }
}

// ปุ่มลัดช่วงวันที่ (เริ่ม 10:00 ถ้ายังไม่เลยเวลา ไม่งั้นปัดชั่วโมงถัดไป)
function rangePreset(startDayOffset: number, lengthDays: number) {
  const base = new Date(); base.setHours(10, 0, 0, 0)
  let start = new Date(base.getTime() + startDayOffset * DAY_MS)
  const now = Date.now()
  if (start.getTime() < now) start = new Date(Math.ceil(now / 3_600_000) * 3_600_000)
  const end = new Date(start.getTime() + lengthDays * DAY_MS)
  return { from: utcToBangkokLocal(start.toISOString()), to: utcToBangkokLocal(end.toISOString()) }
}

const fmtDt = (iso: string) =>
  new Date(iso).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' })

// ย่อรูปสลิปฝั่ง client → base64 (ลดขนาดก่อนส่ง Server Action + SlipOK)
function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new window.Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      const maxDim = 1600
      let { width, height } = img
      if (width > maxDim || height > maxDim) {
        const r = Math.min(maxDim / width, maxDim / height)
        width = Math.round(width * r); height = Math.round(height * r)
      }
      const canvas = document.createElement('canvas')
      canvas.width = width; canvas.height = height
      const ctx = canvas.getContext('2d')
      URL.revokeObjectURL(url)
      if (!ctx) { reject(new Error('no ctx')); return }
      ctx.drawImage(img, 0, 0, width, height)
      resolve(canvas.toDataURL('image/jpeg', 0.8).split(',')[1])
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('load fail')) }
    img.src = url
  })
}

function slipErrMsg(error: string, delay?: number | null): string {
  switch (error) {
    case 'amount_mismatch': return 'ยอดเงินในสลิปไม่ตรงกับค่าจอง กรุณาโอนยอดให้ถูกต้องแล้วแนบสลิปใหม่ค่ะ'
    case 'duplicate_slip': return 'สลิปนี้ถูกใช้ไปแล้ว กรุณาใช้สลิปการโอนครั้งนี้ค่ะ'
    case 'bank_delay': return `สลิปจากธนาคารนี้ต้องรอตรวจสอบประมาณ ${delay ?? 'ไม่กี่'} นาที กรุณารอสักครู่แล้วกดยืนยันใหม่ค่ะ`
    case 'bad_image': return 'อ่านรูปสลิปไม่ได้ กรุณาถ่าย/อัปโหลดสลิปให้ชัดเจนอีกครั้งค่ะ'
    case 'not_payment_slip': return 'ไม่พบ QR สลิปโอนเงินในรูป กรุณาแนบสลิปการโอนที่ถูกต้องค่ะ'
    case 'wrong_receiver': return 'บัญชีผู้รับในสลิปไม่ตรงกับร้าน กรุณาติดต่อแอดมินค่ะ'
    case 'bike_taken_after_pay': return 'ขออภัยค่ะ รุ่นนี้เพิ่งเต็มพอดี ทีมงานจะติดต่อคืนค่าจองให้โดยเร็วค่ะ'
    case 'slip_quota':
    case 'slip_config_error':
    case 'convert_failed': return 'ระบบตรวจสลิปขัดข้องชั่วคราว กรุณาติดต่อแอดมินพร้อมแนบสลิปค่ะ'
    default: return 'ตรวจสลิปไม่สำเร็จ กรุณาลองใหม่ หรือติดต่อแอดมินค่ะ'
  }
}

// ระยะเส้นตรง (กม.) ฝั่ง client — ใช้โชว์/gate แบบ realtime (เซิร์ฟเวอร์เช็กซ้ำตอนยืนยัน)
function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(lat2 - lat1), dLng = toRad(lng2 - lng1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(a))
}

// โหลด Leaflet (แผนที่ฟรี OSM) จาก CDN ครั้งเดียว
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function loadLeaflet(): Promise<any> {
  return new Promise((resolve, reject) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = window as any
    if (w.L) return resolve(w.L)
    if (!document.getElementById('leaflet-css')) {
      const link = document.createElement('link')
      link.id = 'leaflet-css'; link.rel = 'stylesheet'
      link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'
      document.head.appendChild(link)
    }
    const existing = document.getElementById('leaflet-js') as HTMLScriptElement | null
    if (existing) { existing.addEventListener('load', () => resolve(w.L)); existing.addEventListener('error', reject); return }
    const s = document.createElement('script')
    s.id = 'leaflet-js'; s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'
    s.onload = () => resolve(w.L); s.onerror = reject
    document.body.appendChild(s)
  })
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function pinIcon(L: any) {
  return L.divIcon({ html: '<svg width="30" height="30" viewBox="0 0 24 24" fill="#e0121f" stroke="#fff" stroke-width="1.5"><path d="M20 10c0 4.4-8 12-8 12s-8-7.6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="2.6" fill="#fff" stroke="none"/></svg>', className: 'kpin', iconSize: [30, 30], iconAnchor: [15, 28] })
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function shopIcon(L: any) {
  return L.divIcon({ html: '<svg width="28" height="28" viewBox="0 0 24 24" fill="#111" stroke="#fff" stroke-width="1.3"><circle cx="12" cy="12" r="10"/><g fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M7 10 8 7h8l1 3"/><path d="M7.5 10v7h9v-7"/><path d="M7 10a1.6 1.6 0 0 0 3 0 1.6 1.6 0 0 0 3 0 1.6 1.6 0 0 0 3 0"/></g></svg>', className: 'kpin', iconSize: [28, 28], iconAnchor: [14, 24] })
}

export default function BookingClient({
  branchId, branchName, fee, qrImageUrl, fleet, delivery, reviewPhotos, slug,
}: { branchId: string; branchName: string; fee: number; promptpayReady: boolean; qrImageUrl?: string | null; fleet: FleetModel[]; delivery: WebDeliveryConfig; reviewPhotos?: string[] | null; slug: string }) {
  // null = ยังไม่ตั้งในหลังบ้าน → ใช้รูปตั้งต้นในโค้ด; [] = ตั้งเป็นว่าง → ซ่อนแถบรูปรีวิว
  const reviewImgs = reviewPhotos ?? REVIEW_PHOTOS
  const [step, setStep] = useState<Step>('search')
  const def = useRef(defaultRange())
  const [fromLocal, setFromLocal] = useState(def.current.from)
  const [toLocal, setToLocal] = useState(def.current.to)
  const [fromISO, setFromISO] = useState('')
  const [toISO, setToISO] = useState('')
  const [days, setDays] = useState(1)

  const [models, setModels] = useState<WebModel[]>([])
  const [selected, setSelected] = useState<WebModel | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [province, setProvince] = useState('')
  const [note, setNote] = useState('')
  const [agreeTerms, setAgreeTerms] = useState(false)
  const [termsOpen, setTermsOpen] = useState(false)
  const [contractOpen, setContractOpen] = useState(false)
  const [contractRead, setContractRead] = useState(false)
  const contractBodyRef = useRef<HTMLDivElement | null>(null)

  const [hold, setHold] = useState<Hold | null>(null)
  const [secsLeft, setSecsLeft] = useState(0)
  const [slipB64, setSlipB64] = useState('')
  const [slipPreview, setSlipPreview] = useState('')
  const [result, setResult] = useState<DoneResult | null>(null)

  // ── บริการรับ-ส่งถึงที่ (ปักหมุด 1 จุด เลือกส่ง/รับคืนอิสระ ค่าบริการเก็บหน้างาน) ──
  const [deliveryMode, setDeliveryMode] = useState<'shop' | 'offsite' | null>(null)
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null)
  const [placeName, setPlaceName] = useState('')
  const [geoBusy, setGeoBusy] = useState(false)
  // ค้นหาสถานที่ (Nominatim/OSM — ฟรี ไม่ต้องคีย์) → เลือกแล้วเด้งหมุด
  const [searchQ, setSearchQ] = useState('')
  const [searchResults, setSearchResults] = useState<{ label: string; lat: number; lng: number }[]>([])
  const [searching, setSearching] = useState(false)
  const mapRef = useRef<HTMLDivElement>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mapObj = useRef<any>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const markerObj = useRef<any>(null)

  const distFromShop = (delivery.enabled && pin && delivery.shopLat != null && delivery.shopLng != null)
    ? haversineKm(delivery.shopLat, delivery.shopLng, pin.lat, pin.lng) : null
  const outOfRange = distFromShop != null && delivery.radiusKm > 0 && distFromShop > delivery.radiusKm
  // ในเว็บคิดแค่ "ค่าส่งถึงที่"; ส่วนรับรถคืนลูกค้าแจ้งพนักงานหน้างาน (บวกอีก 70 ตอนรับรถ)
  const deliveryFeeTotal = deliveryMode === 'offsite' ? delivery.fee : 0

  // Scroll reveal บนหน้า landing — IntersectionObserver ล้วน (ไม่เพิ่ม dependency) + เคารพ prefers-reduced-motion
  useEffect(() => {
    if (step !== 'search' || typeof IntersectionObserver === 'undefined') return
    const els = Array.from(document.querySelectorAll('.kreveal'))
    if (els.length === 0) return
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) { e.target.classList.add('kin'); io.unobserve(e.target) }
      }
    }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' })
    els.forEach(el => io.observe(el))
    return () => io.disconnect()
  }, [step])

  // ถ้าเนื้อหาสัญญาสั้นพอจนไม่ต้องเลื่อน (จอใหญ่/zoom) ให้ถือว่าอ่านครบทันที กันปุ่มยินยอมถูกล็อกถาวร
  useEffect(() => {
    if (!contractOpen) { setContractRead(false); return }
    const el = contractBodyRef.current
    if (!el) return
    const raf = requestAnimationFrame(() => {
      if (el.scrollHeight <= el.clientHeight + 24) setContractRead(true)
    })
    return () => cancelAnimationFrame(raf)
  }, [contractOpen])

  // โหลด Leaflet จาก CDN + สร้างแผนที่เมื่อเข้าโหมดส่งถึงที่ (ปัก/ลากหมุดได้ + วงรัศมีบริการ)
  useEffect(() => {
    if (step !== 'form' || deliveryMode !== 'offsite' || !delivery.enabled) return
    if (delivery.shopLat == null || delivery.shopLng == null) return
    let cancelled = false
    loadLeaflet().then((L) => {
      if (cancelled || !mapRef.current || mapObj.current) return
      const center = pin ?? { lat: delivery.shopLat as number, lng: delivery.shopLng as number }
      const map = L.map(mapRef.current).setView([center.lat, center.lng], 14)
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map)
      L.circle([delivery.shopLat, delivery.shopLng], { radius: delivery.radiusKm * 1000, color: '#e11d48', weight: 1, fillColor: '#e11d48', fillOpacity: 0.06 }).addTo(map)
      L.marker([delivery.shopLat, delivery.shopLng], { icon: shopIcon(L) }).addTo(map)
      if (pin) {
        markerObj.current = L.marker([pin.lat, pin.lng], { draggable: true, icon: pinIcon(L) }).addTo(map)
        markerObj.current.on('dragend', () => { const ll = markerObj.current.getLatLng(); setPin({ lat: ll.lat, lng: ll.lng }) })
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      map.on('click', (e: any) => {
        const ll = e.latlng
        if (!markerObj.current) {
          markerObj.current = L.marker(ll, { draggable: true, icon: pinIcon(L) }).addTo(map)
          markerObj.current.on('dragend', () => { const p = markerObj.current.getLatLng(); setPin({ lat: p.lat, lng: p.lng }) })
        } else markerObj.current.setLatLng(ll)
        setPin({ lat: ll.lat, lng: ll.lng })
      })
      mapObj.current = map
      setTimeout(() => map.invalidateSize(), 120)
    })
    return () => {
      cancelled = true
      if (mapObj.current) { mapObj.current.remove(); mapObj.current = null; markerObj.current = null }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, deliveryMode, delivery.enabled])

  function useCurrentLocation() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) { setErr('อุปกรณ์ไม่รองรับการระบุตำแหน่งค่ะ'); return }
    setGeoBusy(true); setErr('')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoBusy(false)
        const ll = { lat: pos.coords.latitude, lng: pos.coords.longitude }
        setPin(ll)
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const L = (window as any).L
        if (mapObj.current && L) {
          mapObj.current.setView([ll.lat, ll.lng], 15)
          if (!markerObj.current) {
            markerObj.current = L.marker(ll, { draggable: true, icon: pinIcon(L) }).addTo(mapObj.current)
            markerObj.current.on('dragend', () => { const p = markerObj.current.getLatLng(); setPin({ lat: p.lat, lng: p.lng }) })
          } else markerObj.current.setLatLng(ll)
        }
      },
      () => { setGeoBusy(false); setErr('ขออนุญาตเข้าถึงตำแหน่งไม่สำเร็จ กรุณาปักหมุดเองบนแผนที่ค่ะ') },
      { enableHighAccuracy: true, timeout: 10000 },
    )
  }

  // ค้นหาสถานที่ (พิมพ์แล้วหยุด 0.6 วิ ค่อยยิง — เบาต่อ Nominatim ฟรี) ไบแอสในไทย/ใกล้ร้าน
  useEffect(() => {
    const q = searchQ.trim()
    if (deliveryMode !== 'offsite' || q.length < 3) { setSearchResults([]); return }
    const ctrl = new AbortController()
    const t = setTimeout(async () => {
      setSearching(true)
      try {
        const params = new URLSearchParams({ format: 'json', q, limit: '6', 'accept-language': 'th', countrycodes: 'th' })
        if (delivery.shopLat != null && delivery.shopLng != null) {
          const d = 0.45
          params.set('viewbox', `${delivery.shopLng - d},${delivery.shopLat + d},${delivery.shopLng + d},${delivery.shopLat - d}`)
        }
        const res = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, { signal: ctrl.signal, headers: { Accept: 'application/json' } })
        const data = await res.json()
        if (Array.isArray(data)) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          setSearchResults(data.map((d: any) => ({ label: String(d.display_name), lat: Number(d.lat), lng: Number(d.lon) })).filter((r: { lat: number; lng: number }) => Number.isFinite(r.lat) && Number.isFinite(r.lng)))
        }
      } catch { /* ยกเลิก/เน็ตล่ม — เงียบไว้ */ }
      finally { setSearching(false) }
    }, 600)
    return () => { clearTimeout(t); ctrl.abort() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQ, deliveryMode])

  function selectSearchResult(r: { label: string; lat: number; lng: number }) {
    const ll = { lat: r.lat, lng: r.lng }
    setPin(ll)
    setSearchResults([])
    const short = r.label.split(',')[0]
    setSearchQ(short)
    if (!placeName) setPlaceName(short)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const L = (window as any).L
    if (mapObj.current && L) {
      mapObj.current.setView([ll.lat, ll.lng], 16)
      if (!markerObj.current) {
        markerObj.current = L.marker(ll, { draggable: true, icon: pinIcon(L) }).addTo(mapObj.current)
        markerObj.current.on('dragend', () => { const p = markerObj.current.getLatLng(); setPin({ lat: p.lat, lng: p.lng }) })
      } else markerObj.current.setLatLng(ll)
    }
  }

  // นับถอยหลัง hold 10 นาที (ปล่อยให้ติดลบได้ เพื่อเผื่อเวลา grace หลังหมดเวลา)
  useEffect(() => {
    if (step !== 'pay' || !hold) return
    const tick = () => setSecsLeft(Math.floor((new Date(hold.expires_at).getTime() - Date.now()) / 1000))
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [step, hold])

  // เผื่อเวลาอีก 2 นาทีหลังนับถึง 0 ให้ยังแนบสลิปได้ (กันจ่ายแล้วแนบไม่ทัน — เซิร์ฟเวอร์ตัดสินจริง)
  const GRACE_SECS = 120
  const timeUp = step === 'pay' && secsLeft <= 0
  const graceOver = step === 'pay' && secsLeft <= -GRACE_SECS

  function resetToSearch() {
    setStep('search'); setHold(null); setSelected(null); setSlipB64(''); setSlipPreview(''); setResult(null); setErr('')
    setDeliveryMode(null); setPin(null); setPlaceName('')
  }

  function applyPreset(startOffset: number, len: number) {
    const r = rangePreset(startOffset, len)
    setFromLocal(r.from); setToLocal(r.to)
  }

  async function doSearch() {
    setErr('')
    if (toLocal <= fromLocal) { setErr('เวลาคืนรถต้องหลังเวลารับรถค่ะ'); return }
    if (calcDays(fromLocal, toLocal) > 7) {
      setErr('จองออนไลน์ได้สูงสุด 7 วัน — เช่าระยะยาวกรุณาติดต่อแอดมินผ่าน LINE ค่ะ'); return
    }
    setBusy(true)
    const f = bangkokToUTC(fromLocal), t = bangkokToUTC(toLocal)
    const res = await searchAction(branchId, f, t)
    setBusy(false)
    if (!res.ok) {
      setErr(res.error === 'too_long'
        ? 'จองออนไลน์ได้สูงสุด 7 วัน — เช่าระยะยาวติดต่อแอดมินค่ะ'
        : res.error === 'booking_disabled' ? 'ขณะนี้ยังไม่เปิดให้จองออนไลน์ค่ะ' : 'ช่วงเวลาไม่ถูกต้องค่ะ')
      return
    }
    setModels(res.models); setFromISO(f); setToISO(t); setDays(res.days); setStep('select')
    window.scrollTo({ top: 0, behavior: 'auto' })
  }

  async function doConfirm() {
    if (!selected) return
    setErr('')
    if (name.trim().length < 2) { setErr('กรุณากรอกชื่อ-นามสกุลค่ะ'); return }
    if (phone.replace(/\D/g, '').length < 9) { setErr('กรุณากรอกเบอร์โทรให้ถูกต้องค่ะ'); return }
    if (deliveryMode === 'offsite') {
      if (!pin) { setErr('กรุณาปักหมุดจุดรับรถบนแผนที่ค่ะ'); return }
      if (outOfRange) { setErr(`จุดที่เลือกอยู่นอกเขตบริการ (เกิน ${delivery.radiusKm} กม.) กรุณาเลือกจุดใกล้ร้านค่ะ`); return }
    }
    if (!agreeTerms) { setErr('กรุณาอ่านและติ๊กยอมรับเงื่อนไขการเช่าก่อนยืนยันค่ะ'); return }
    setBusy(true)
    const res = await confirmAction({
      branchId, brand: selected.brand, model: selected.model, from: fromISO, to: toISO,
      customer: { name, phone, province, note },
      acceptedTerms: agreeTerms,
      // เว็บเก็บแค่ส่งถึงที่ (dropoff); รับรถคืนแจ้งพนักงานหน้างาน
      delivery: deliveryMode === 'offsite' && pin
        ? { dropoff: true, pickup: false, lat: pin.lat, lng: pin.lng, placeName }
        : null,
    })
    setBusy(false)
    if (!res.ok) {
      if (res.error === 'MODEL_FULL' || res.error === 'BIKE_TAKEN') { setErr('ขออภัยค่ะ รุ่นนี้เพิ่งเต็มพอดี กรุณาเลือกรุ่นอื่น'); setStep('select'); setSelected(null); return }
      if (res.error === 'promptpay_not_set') { setErr('ร้านยังไม่ได้ตั้งค่าการรับเงิน กรุณาติดต่อแอดมินค่ะ'); return }
      if (res.error === 'booking_disabled') { setErr('ขณะนี้ยังไม่เปิดให้จองออนไลน์ค่ะ'); return }
      if (res.error === 'delivery_out_of_range') { setErr(`จุดที่เลือกอยู่นอกเขตบริการ (เกิน ${delivery.radiusKm} กม.) ค่ะ`); return }
      if (res.error === 'delivery_no_pin') { setErr('กรุณาปักหมุดจุดรับรถบนแผนที่ค่ะ'); return }
      if (res.error === 'delivery_disabled') { setErr('ขณะนี้ยังไม่เปิดบริการส่งถึงที่ค่ะ'); return }
      if (res.error === 'terms_not_accepted') { setErr('กรุณาติ๊กยอมรับเงื่อนไขการเช่าก่อนยืนยันค่ะ'); return }
      setErr('ยืนยันจองไม่สำเร็จ กรุณาลองใหม่อีกครั้งค่ะ'); return
    }
    setHold({ ref: res.ref, expires_at: res.expires_at, fee: res.fee }); setStep('pay')
  }

  async function onSlipFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setErr('')
    try {
      const b64 = await fileToBase64(file)
      setSlipB64(b64); setSlipPreview('data:image/jpeg;base64,' + b64)
    } catch { setErr('อ่านรูปไม่ได้ กรุณาเลือกรูปใหม่ค่ะ') }
  }

  async function doSlip() {
    if (!hold || !slipB64) { setErr('กรุณาแนบสลิปก่อนค่ะ'); return }
    setBusy(true); setErr('')
    const res = await slipAction(hold.ref, slipB64)
    setBusy(false)
    if (!res.ok) { setErr(slipErrMsg(res.error, res.delay)); return }
    setResult({ booking_ref: res.booking_ref }); setStep('done')
  }

  // ───────────────────────── LANDING (step = search) ─────────────────────────
  if (step === 'search') {
    return (
      <div className="kw">
        <style dangerouslySetInnerHTML={{ __html: styles }} />

        {/* NAV */}
        <nav className="knav">
          <a href="#top" className="knav-logo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/kuma-logo.png" alt="Kuma" />
            <span>KUMA<small>สาขา{branchName.replace(/^KUMA\s*สาขา/, '')}</small></span>
          </a>
          <div className="knav-links">
            <a href="#fleet">รถของเรา</a>
            <a href="#why">ทำไมเลือกเรา</a>
            <a href="#how">วิธีจอง</a>
            <a href="#terms">เอกสาร/เงื่อนไข</a>
            <a href="#contact">ติดต่อ</a>
            <a href={`/book/${slug}/status`}>ตรวจสอบการจอง</a>
          </div>
          <a href={`/book/${slug}/status`} className="knav-check"><Icon name="search" size={16} /> เช็กการจอง</a>
          <a href="#book" className="knav-cta">จองเลย</a>
        </nav>

        {/* HERO + SEARCH */}
        <header id="top" className="khero">
          <div className="khero-media" aria-hidden="true">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/hero-scooter.jpg" alt="" />
            <div className="khero-scrim" />
          </div>
          <div className="khero-inner">
            <span className="kbadge">พร้อมรับจองออนไลน์ 24 ชม.</span>
            <h1>เช่ามอเตอร์ไซค์<br /><span className="khl">สาขา{branchName.replace(/^KUMA\s*สาขา/, '')}</span></h1>
            <p>จองออนไลน์จบใน 5 นาที · เลือกรุ่นที่ชอบ · จ่ายค่าจองแค่ ฿{fee.toLocaleString()}</p>

            <div id="book" className="ksearch">
              <div className="ksearch-chips">
                <button type="button" onClick={() => applyPreset(0, 1)}>วันนี้</button>
                <button type="button" onClick={() => applyPreset(1, 1)}>พรุ่งนี้</button>
                <button type="button" onClick={() => applyPreset(0, 3)}>3 วัน</button>
                <button type="button" onClick={() => applyPreset(0, 7)}>1 สัปดาห์</button>
              </div>
              <div className="ksearch-fields">
                <label>
                  <span>วัน–เวลา รับรถ</span>
                  <input type="datetime-local" value={fromLocal} onChange={e => setFromLocal(e.target.value)} />
                </label>
                <label>
                  <span>วัน–เวลา คืนรถ</span>
                  <input type="datetime-local" value={toLocal} onChange={e => setToLocal(e.target.value)} />
                </label>
              </div>
              {err && <div className="kerr">{err}</div>}
              <button className="ksearch-btn" disabled={busy} onClick={doSearch}>
                {busy ? 'กำลังค้นหา…' : <><Icon name="search" size={18} /> ค้นหารุ่นที่ว่าง</>}
              </button>
              <div className="ksearch-note">* จองได้สูงสุด 7 วัน — เช่าระยะยาวทักแอดมินผ่าน LINE</div>
            </div>
          </div>
        </header>

        {/* TRUST STATS */}
        <section className="kstats kreveal">
          <div><strong>{fleet.length}+</strong><span>รุ่นให้เลือก</span></div>
          <div><strong>100%</strong><span>จองจบในเว็บ</span></div>
          <div><strong>อัตโนมัติ</strong><span>ตรวจสลิปทันที</span></div>
          <div><strong>฿{fee.toLocaleString()}</strong><span>ค่าจองเริ่มต้น</span></div>
        </section>

        {/* FEATURE BAND */}
        <section className="kfeature kreveal">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/feature-duo.jpg" alt="มอเตอร์ไซค์รุ่นยอดนิยมของ Kuma" />
          <div className="kfeature-scrim" />
          <div className="kfeature-in">
            <div className="kfeature-ey">รุ่นยอดนิยม</div>
            <h2>สวย ครบ<br />พร้อมขี่ทุกคัน</h2>
          </div>
        </section>

        {/* FLEET */}
        <section id="fleet" className="ksec kreveal">
          <div className="ksec-head">
            <h2>รถพร้อมเช่า</h2>
            <p>เลือกรุ่นที่ใช่ ราคาชัดเจนตั้งแต่แรก ไม่มีบวกเพิ่มทีหลัง</p>
          </div>
          <div className="kfleet">
            {fleet.map(m => (
              <div key={`${m.brand}__${m.model}`} className="kfleet-card">
                <div className="kfleet-emoji">
                  <svg viewBox="0 0 24 24" width="40" height="40" fill="currentColor" aria-hidden="true">
                    <path d="M19 7c0-1.1-.9-2-2-2h-3v2h3v2.65L13.52 14H10V9H6c-2.21 0-4 1.79-4 4v3h2c0 1.66 1.34 3 3 3s3-1.34 3-3h4.48L19 10.35V7zM7 17c-.55 0-1-.45-1-1h2c0 .55-.45 1-1 1z" />
                    <path d="M5 6h5v2H5z" />
                    <path d="M19 13c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3zm0 4c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1z" />
                  </svg>
                </div>
                <div className="kfleet-name">{m.brand} {m.model}</div>
                {m.daily_rate > 0
                  ? <div className="kfleet-price"><small>เริ่มต้น</small> ฿{m.daily_rate.toLocaleString()}<small>/วัน</small></div>
                  : <div className="kfleet-price" style={{ fontSize: 15 }}>สอบถามราคา</div>}
                <a href="#book" className="kfleet-btn">เช็กวันว่าง</a>
              </div>
            ))}
          </div>
        </section>

        {/* WHY US */}
        <section id="why" className="ksec ksec-alt kreveal">
          <div className="ksec-head"><h2>ทำไมเลือกเรา</h2><p>เช่ากับคุมะแล้วสบายใจ</p></div>
          <div className="kwhy">
            {[
              { i: 'price', t: 'ราคาชัด ไม่บวกเพิ่ม', d: 'เห็นราคาเท่าไหร่ จ่ายเท่านั้น ไม่มีค่าแอบแฝง' },
              { i: 'bolt', t: 'จองออนไลน์ทันที', d: 'เลือกรุ่น จ่ายค่าจอง รับเลขจองได้เลย 24 ชม.' },
              { i: 'shield', t: 'ตรวจสลิปอัตโนมัติ', d: 'โอนแล้วแนบสลิป ระบบยืนยันให้ทันที ไม่ต้องรอคน' },
              { i: 'store', t: 'รับรถสะดวก', d: 'มารับที่ร้าน พร้อมบัตรประชาชน + ใบขับขี่ตัวจริง' },
            ].map(c => (
              <div key={c.t} className="kwhy-card">
                <div className="kwhy-i"><Icon name={c.i} size={30} /></div>
                <div className="kwhy-t">{c.t}</div>
                <div className="kwhy-d">{c.d}</div>
              </div>
            ))}
          </div>
        </section>

        {/* HOW TO */}
        <section id="how" className="ksec kreveal">
          <div className="ksec-head"><h2>จองง่าย 3 ขั้นตอน</h2><p>ใช้เวลาไม่ถึง 5 นาที</p></div>
          <div className="ksteps">
            {[
              { n: 1, t: 'ค้นหารุ่น + วันที่', d: 'เลือกวันรับ–คืน แล้วเลือกรุ่นที่ชอบ' },
              { n: 2, t: `จ่ายค่าจอง ฿${fee.toLocaleString()}`, d: 'สแกน QR จ่ายค่าจอง (หักจากค่าเช่า)' },
              { n: 3, t: 'แนบสลิป รับเลขจอง', d: 'ระบบตรวจสลิปอัตโนมัติ ยืนยันทันที' },
            ].map(s => (
              <div key={s.n} className="kstep">
                <div className="kstep-n">{s.n}</div>
                <div><div className="kstep-t">{s.t}</div><div className="kstep-d">{s.d}</div></div>
              </div>
            ))}
          </div>
          <div style={{ textAlign: 'center', marginTop: 28 }}>
            <a href="#book" className="knav-cta" style={{ display: 'inline-block', padding: '14px 32px', fontSize: 16 }}>เริ่มจองเลย</a>
          </div>
        </section>

        {/* DOCS & TERMS */}
        <section id="terms" className="ksec kreveal">
          <div className="ksec-head"><h2>เอกสาร & เงื่อนไขการเช่า</h2><p>เตรียมให้พร้อมก่อนรับรถ จะได้ไม่เสียเที่ยว</p></div>
          <div className="kterms-grid">
            {RENTAL_DOCS.map(g => (
              <div key={g.who} className="kterms-card">
                <div className="kterms-h"><Icon name="user" size={18} /> {g.who}</div>
                <ul>{g.items.map((it, i) => <li key={i}>{it}</li>)}</ul>
              </div>
            ))}
          </div>
          <div className="krules">
            {RENTAL_RULES.map((r, i) => (
              <div key={i} className="krule">
                <Icon name={r.ic} size={20} />
                <div><div className="krule-t">{r.t}</div><div className="krule-d">{r.d}</div></div>
              </div>
            ))}
          </div>
          <button type="button" className="kterms-toggle" onClick={() => setTermsOpen(o => !o)} aria-expanded={termsOpen}>
            <Icon name="info" size={16} /> ข้อกำหนด & การสงวนสิทธิ์ {termsOpen ? '▲' : '▼'}
          </button>
          {termsOpen && (
            <ul className="kterms-reserve">
              {RESERVE_NOTES.map((n, i) => <li key={i}><Icon name="alert" size={15} style={INLINE_IC} />{n}</li>)}
            </ul>
          )}
        </section>

        {/* REVIEWS */}
        <section id="reviews" className="ksec ksec-alt kreveal">
          <div className="ksec-head"><h2>รีวิวจากลูกค้า</h2><p>เสียงจริงจากผู้ใช้บริการ</p></div>
          <a href={GOOGLE.reviewsUrl} target="_blank" rel="noopener noreferrer" className="krating">
            <span className="krating-num">{GOOGLE.rating.toFixed(1)}</span>
            <span className="krating-stars">★★★★★</span>
            <span className="krating-count">จาก {GOOGLE.count} รีวิวบน Google</span>
          </a>
          <div className="kreviews">
            {REVIEWS.map((r, i) => (
              <div key={i} className="krev-card">
                <div className="krev-stars">{'★'.repeat(r.stars)}</div>
                <p>“{r.text}”</p>
                <div className="krev-foot"><span className="krev-name">{r.name}</span><span className="krev-date">{r.date}</span></div>
              </div>
            ))}
          </div>
          {reviewImgs.length > 0 && (
            <div className="krevphotos" aria-label="รูปรีวิวจากลูกค้า">
              <div className="krevphotos-track">
                {[...reviewImgs, ...reviewImgs].map((src, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={i} src={src} alt="รีวิวจากลูกค้า Kuma บางแสน" loading="lazy" aria-hidden={i >= reviewImgs.length} />
                ))}
              </div>
            </div>
          )}
          <div style={{ textAlign: 'center', marginTop: 24 }}>
            <a href={GOOGLE.reviewsUrl} target="_blank" rel="noopener noreferrer" className="krev-more">ดูรีวิวทั้งหมดใน Google →</a>
          </div>
        </section>

        {/* CONTACT */}
        <section id="contact" className="ksec kreveal">
          <div className="ksec-head"><h2>ติดต่อร้าน</h2><p>สอบถาม/เช่าระยะยาว ทักได้เลย</p></div>
          <div className="kcontact">
            <div className="kcontact-info">
              <div><span><Icon name="pin" size={17} /> ที่อยู่</span>{CONTACT.address}</div>
              <div><span><Icon name="clock" size={17} /> เวลาทำการ</span>{CONTACT.hours}</div>
              <div><span><Icon name="phone" size={17} /> โทร</span><a href={`tel:${CONTACT.phone.replace(/\D/g, '')}`}>{CONTACT.phone}</a></div>
              <div><span><Icon name="line" size={17} filled /> LINE</span><a href={CONTACT.lineUrl} target="_blank" rel="noopener noreferrer">{CONTACT.lineLabel}</a></div>
              <a href={CONTACT.lineUrl} target="_blank" rel="noopener noreferrer" className="kline-btn"><Icon name="line" size={20} filled /> แอดไลน์สอบถาม</a>
            </div>
            <div className="kmap">
              <iframe
                title="แผนที่ร้าน Kuma บางแสน"
                src={delivery.shopLat != null && delivery.shopLng != null
                  ? `https://www.google.com/maps?q=${delivery.shopLat},${delivery.shopLng}&z=16&hl=th&output=embed`
                  : `https://www.google.com/maps?q=${encodeURIComponent(CONTACT.address)}&z=16&hl=th&output=embed`}
                loading="lazy" referrerPolicy="no-referrer-when-downgrade" allowFullScreen />
              <a href={CONTACT.mapUrl} target="_blank" rel="noopener noreferrer" className="kmap-link"><Icon name="pin" size={16} /> เปิดใน Google Maps</a>
            </div>
          </div>
        </section>

        {/* FOOTER */}
        <footer className="kfooter">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/kuma-logo.png" alt="Kuma" />
          <div>KUMA สาขา{branchName.replace(/^KUMA\s*สาขา/, '')} · เช่ามอเตอร์ไซค์</div>
          <small>© {new Date().getFullYear()} Kuma Car Rental</small>
        </footer>
      </div>
    )
  }

  // ───────────────────────── BOOKING FLOW (select / form / pay / done) ─────────────────────────
  return (
    <div className="app-wrap kflow" style={{ paddingBottom: 32 }}>
      <style dangerouslySetInnerHTML={{ __html: flowStyles }} />
      <div style={{ background: 'linear-gradient(135deg,#e0121f 0%,#b30d18 100%)', padding: '18px 16px 16px', textAlign: 'center' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/kuma-logo.png" alt="Kuma Car Rental" style={{ height: 96, objectFit: 'contain', cursor: 'pointer' }} onClick={resetToSearch} />
        <div style={{ color: '#fff', fontSize: 13, fontWeight: 600, marginTop: 4, opacity: .95 }}>
          จองมอเตอร์ไซค์ออนไลน์ · สาขา{branchName}
        </div>
      </div>

      <StepBar step={step} />

      {err && (
        <div style={{ margin: '12px 12px 0', padding: '10px 12px', background: 'var(--danger-lt)', color: '#991b1b', borderRadius: 8, fontSize: 13, lineHeight: 1.5 }}>
          {err}
        </div>
      )}

      {/* ── 2. เลือกรุ่น ── */}
      {step === 'select' && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '12px 12px 0' }}>
            <button className="app-header-back" style={{ background: 'var(--border)', color: 'var(--text)' }} onClick={resetToSearch}>←</button>
            <div style={{ fontSize: 13, color: 'var(--text2)' }}>
              {fmtDt(fromISO)} → {fmtDt(toISO)} · {days} วัน
            </div>
          </div>
          {models.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', color: 'var(--gray)' }}>
              ไม่มีรถว่างในช่วงเวลานี้ 😢<br />ลองเปลี่ยนวัน หรือติดต่อแอดมินผ่าน LINE ค่ะ
            </div>
          ) : (
            <div style={{ padding: '4px 0' }}>
              {models.map(m => (
                <button key={`${m.brand}__${m.model}`} className="kmodelcard" onClick={() => { setSelected(m); setStep('form'); setErr('') }}
                  style={{ display: 'block', width: 'calc(100% - 24px)', margin: '12px', textAlign: 'left', background: '#fff', border: '1px solid var(--border)', borderRadius: 14, padding: 16, cursor: 'pointer' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <div>
                      <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)' }}>{m.brand} {m.model}</div>
                      <div style={{ fontSize: 12, color: 'var(--green)', marginTop: 2, fontWeight: 600 }}>
                        ว่าง {m.availableCount} คัน
                      </div>
                    </div>
                    {m.promo_applied && <span className="badge badge-green">ราคาโปร</span>}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 10, borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                    <span style={{ fontSize: 12, color: 'var(--gray)' }}>
                      ฿{m.daily_rate.toLocaleString()}/วัน × {m.days} วัน
                      {m.overtime > 0 && <><br /><span style={{ color: '#d97706' }}>+ ล่วงเวลา {m.excessHours} ชม. ฿{m.overtime.toLocaleString()}</span></>}
                    </span>
                    <span style={{ fontSize: 18, fontWeight: 800, color: 'var(--red)' }}>฿{m.total.toLocaleString()}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {/* ── 3. กรอกข้อมูล ── */}
      {step === 'form' && selected && (
        <>
          <style dangerouslySetInnerHTML={{ __html: `
            .kpick-list { display:flex; flex-direction:column; gap:10px; }
            .kpick { display:flex; align-items:flex-start; gap:11px; width:100%; text-align:left; background:#fff; border:1.5px solid var(--border); border-radius:14px; padding:13px 14px; cursor:pointer; transition:border-color .15s, background .15s; }
            .kpick.on { border-color:var(--red); background:#fff5f7; }
            .kpick-radio { flex-shrink:0; width:20px; height:20px; border-radius:50%; border:2px solid var(--gray); margin-top:1px; position:relative; transition:border-color .15s; }
            .kpick.on .kpick-radio { border-color:var(--red); }
            .kpick.on .kpick-radio::after { content:''; position:absolute; inset:3px; border-radius:50%; background:var(--red); }
            .kpick-main { flex:1; min-width:0; display:flex; flex-direction:column; gap:3px; }
            .kpick-t { font-size:14.5px; font-weight:800; color:var(--text); display:flex; align-items:center; gap:7px; flex-wrap:wrap; }
            .kpick-tag { font-size:11.5px; font-weight:800; padding:2px 8px; border-radius:999px; background:#fef2f2; color:var(--red); }
            .kpick-tag.free { background:#ecfdf5; color:#059669; }
            .kpick-d { font-size:12px; color:var(--text2); line-height:1.5; }
            .kicx { vertical-align:-0.18em; margin-right:5px; }
            .kmap-box { width:100%; height:260px; border-radius:12px; overflow:hidden; border:1px solid var(--border); background:#e5e7eb; }
            .kmap-box .leaflet-container { height:100%; width:100%; }
            .kdist { margin-top:8px; font-size:13px; font-weight:600; padding:8px 10px; border-radius:8px; line-height:1.5; }
            .kdist.ok { background:#ecfdf5; color:#047857; }
            .kdist.bad { background:#fef2f2; color:#b91c1c; }
            .kfee-row { display:flex; align-items:center; justify-content:space-between; gap:10px; margin-top:12px; padding:10px 12px; background:#fff5f7; border:1px solid #fecdd3; border-radius:10px; font-size:14px; font-weight:700; color:var(--text); }
            .knote-pickup { margin-top:10px; padding:10px 12px; background:#fffbeb; border:1px solid #fde68a; border-radius:10px; font-size:13px; color:#92400e; line-height:1.6; }
            .btn-light { background:var(--border); color:var(--text); }
            .kterms-sum { margin:4px 0 10px; background:#f8fafc; border:1px solid var(--border); border-radius:10px; padding:12px 14px; }
            .kterms-sum-h { font-weight:800; font-size:13.5px; display:flex; align-items:center; margin-bottom:6px; color:var(--text); }
            .kterms-sum ul { margin:0; padding-left:18px; }
            .kterms-sum li { font-size:12.5px; color:var(--text2); line-height:1.7; }
            .btn-primary:disabled { opacity:.5; cursor:not-allowed; }
            .kagree-check { width:100%; margin:4px 0 12px; display:flex; align-items:center; gap:11px; text-align:left; background:#fff; border:1.5px solid #fecdd3; border-radius:12px; padding:13px 14px; cursor:pointer; }
            .kagree-check.on { background:#ecfdf5; border-color:#a7f3d0; }
            .kagree-box { flex-shrink:0; width:26px; height:26px; border-radius:7px; border:2px solid #fca5a5; background:#fff; display:flex; align-items:center; justify-content:center; color:#fff; }
            .kagree-check.on .kagree-box { background:#059669; border-color:#059669; }
            .kagree-txt { font-size:14px; font-weight:800; color:var(--text); line-height:1.3; }
            .kagree-sub { display:block; font-size:12px; font-weight:600; color:var(--text2); margin-top:3px; }
            .kagree-check.on .kagree-sub { color:#047857; }
            .kmodal-ov { position:fixed; inset:0; z-index:1000; background:rgba(15,23,42,.55); display:flex; align-items:flex-end; justify-content:center; padding:0; }
            .kmodal { width:100%; max-width:560px; max-height:92vh; background:#fff; border-radius:18px 18px 0 0; display:flex; flex-direction:column; overflow:hidden; box-shadow:0 -8px 40px rgba(0,0,0,.3); }
            @media (min-width:600px){ .kmodal-ov { align-items:center; padding:16px; } .kmodal { border-radius:18px; } }
            .kmodal-head { display:flex; align-items:center; justify-content:space-between; gap:10px; padding:15px 16px; border-bottom:1px solid var(--border); }
            .kmodal-head b { font-size:15.5px; color:var(--text); display:block; }
            .kmodal-head span { font-size:12px; color:var(--text2); }
            .kmodal-x { background:var(--border); border:none; width:30px; height:30px; border-radius:8px; font-size:15px; color:var(--text); cursor:pointer; flex-shrink:0; }
            .kmodal-body { overflow-y:auto; padding:16px; -webkit-overflow-scrolling:touch; }
            .kmodal-body p { margin:3px 0; font-size:13px; line-height:1.7; color:var(--text); }
            .kmodal-body p.en { font-size:11.5px; color:var(--gray); line-height:1.55; margin:2px 0 6px; }
            .kmodal-body ul { margin:4px 0 6px; padding-left:18px; }
            .kmodal-body li { font-size:12.5px; line-height:1.7; color:var(--text2); }
            .kc-title { font-size:17px; font-weight:800; color:var(--text); text-align:center; }
            .kc-sub { font-size:11.5px; color:var(--text2); text-align:center; margin-top:2px; }
            .kc-intro { font-size:12.5px; color:var(--text2); line-height:1.7; margin:12px 0; padding:10px 12px; background:#f8fafc; border-radius:10px; }
            .kc-docs { margin:12px 0; }
            .kc-doc { margin-bottom:8px; }
            .kc-doc b { font-size:13px; color:var(--text); }
            .kc-sec { padding:10px 0; border-top:1px solid var(--border); }
            .kc-sec-h { font-size:13.5px; font-weight:800; color:var(--text); margin-bottom:3px; }
            .kc-remark { margin-top:14px; padding:12px; background:#fffbeb; border:1px solid #fde68a; border-radius:10px; }
            .kc-remark li { color:#92400e; }
            .kc-ack { margin-top:14px; padding:12px 14px; background:#fff5f7; border:1px solid #fecdd3; border-radius:10px; font-size:13px; line-height:1.7; color:var(--text); font-weight:600; }
            .kc-end { text-align:center; font-size:11.5px; color:var(--gray); margin:16px 0 4px; letter-spacing:.5px; }
            .kmodal-foot { padding:12px 16px calc(12px + env(safe-area-inset-bottom)); border-top:1px solid var(--border); background:#fff; }
            .kmodal-hint { font-size:12px; color:var(--text2); text-align:center; margin-bottom:8px; }
            .kmodal-foot .btn-primary { width:100%; }
          ` }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '12px 12px 0' }}>
            <button className="app-header-back" style={{ background: 'var(--border)', color: 'var(--text)' }} onClick={() => { setStep('select'); setErr('') }}>←</button>
            <div style={{ fontSize: 13, color: 'var(--text2)' }}>กรอกข้อมูลผู้เช่า</div>
          </div>
          <div className="card">
            <div className="info-row"><span className="info-key">รุ่น</span><span className="info-val">{selected.brand} {selected.model}</span></div>
            <div className="info-row"><span className="info-key">รับ–คืน</span><span className="info-val" style={{ fontSize: 12 }}>{fmtDt(fromISO)}<br />→ {fmtDt(toISO)}</span></div>
            <div className="info-row"><span className="info-key">ค่าเช่า ({days} วัน)</span><span className="info-val">฿{selected.baseTotal.toLocaleString()}</span></div>
            {selected.overtime > 0 && (
              <div className="info-row"><span className="info-key" style={{ color: '#d97706' }}>ล่วงเวลา {selected.excessHours} ชม.</span><span className="info-val" style={{ color: '#d97706' }}>฿{selected.overtime.toLocaleString()}</span></div>
            )}
            <div className="info-row"><span className="info-key">รวมค่าเช่า</span><span className="info-val" style={{ fontWeight: 800 }}>฿{selected.total.toLocaleString()}</span></div>
            {deliveryFeeTotal > 0 && (
              <div className="info-row"><span className="info-key">ค่าบริการส่ง</span><span className="info-val">฿{deliveryFeeTotal.toLocaleString()} <span style={{ fontSize: 11, color: 'var(--gray)' }}>(จ่ายหน้างาน)</span></span></div>
            )}
            <div className="info-row"><span className="info-key">ค่าจองวันนี้</span><span className="info-val" style={{ color: 'var(--red)' }}>฿{fee.toLocaleString()}</span></div>
          </div>

          {/* วิธีรับรถ: ต้องเลือก 1 อย่างก่อนยืนยัน — รับเองหน้าร้าน (ฟรี) / จัดส่ง (ปักหมุด จำกัดรัศมี ค่าบริการเก็บหน้างาน) */}
          {delivery.enabled && (
            <div className="card">
              <div className="card-title">เลือกวิธีรับรถ *</div>
              <div className="kpick-list">
                <button type="button" className={`kpick ${deliveryMode === 'shop' ? 'on' : ''}`} onClick={() => setDeliveryMode('shop')}>
                  <span className="kpick-radio" aria-hidden="true" />
                  <span className="kpick-main">
                    <span className="kpick-t">รับเองหน้าร้าน <span className="kpick-tag free">ไม่มีค่าบริการ</span></span>
                    <span className="kpick-d">ร้านอยู่ตรงข้ามกับจุดลงรถตู้ หน้าม.บูรพา<br />ใกล้จุดขึ้นรถตู้ Van49 แค่ 100 เมตร</span>
                  </span>
                </button>
                <button type="button" className={`kpick ${deliveryMode === 'offsite' ? 'on' : ''}`} onClick={() => setDeliveryMode('offsite')}>
                  <span className="kpick-radio" aria-hidden="true" />
                  <span className="kpick-main">
                    <span className="kpick-t">บริการจัดส่ง <span className="kpick-tag">ค่าบริการ ฿{delivery.fee.toLocaleString()}</span></span>
                    <span className="kpick-d">รัศมีจัดส่งไม่เกิน {delivery.radiusKm} กม. จากร้าน<br />อาจมีเวลาคลาดเคลื่อนจากสภาพการจราจรวันนั้นๆ</span>
                  </span>
                </button>
              </div>

              {deliveryMode === 'offsite' && (
                <div style={{ marginTop: 12 }}>
                  <div style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 8 }}>ค้นหาสถานที่ หรือปักหมุดจุดรับรถเอง (ในรัศมี {delivery.radiusKm} กม.จากร้าน)</div>
                  <div style={{ position: 'relative', marginBottom: 8 }}>
                    <input
                      className="field-input"
                      value={searchQ}
                      onChange={e => setSearchQ(e.target.value)}
                      placeholder="ค้นหา เช่น ชื่อโรงแรม / คอนโด / หมู่บ้าน"
                    />
                    {searching && <span style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', fontSize: 12, color: 'var(--gray)' }}>กำลังค้นหา…</span>}
                    {searchResults.length > 0 && (
                      <div style={{ position: 'absolute', zIndex: 1200, top: '100%', left: 0, right: 0, marginTop: 4, background: '#fff', border: '1px solid var(--border)', borderRadius: 10, boxShadow: '0 10px 28px rgba(0,0,0,.14)', overflow: 'hidden', maxHeight: 240, overflowY: 'auto' }}>
                        {searchResults.map((r, i) => (
                          <button key={i} type="button" onClick={() => selectSearchResult(r)}
                            style={{ display: 'flex', gap: 8, width: '100%', textAlign: 'left', background: 'none', border: 'none', borderBottom: i < searchResults.length - 1 ? '1px solid var(--border)' : 'none', padding: '10px 12px', cursor: 'pointer', fontSize: 13, color: 'var(--text)', lineHeight: 1.45 }}>
                            <Icon name="pin" size={15} style={{ flexShrink: 0, marginTop: 2, color: 'var(--red)' }} />
                            <span>{r.label}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div ref={mapRef} className="kmap-box" />
                  <button type="button" className="btn btn-light" style={{ marginTop: 8 }} disabled={geoBusy} onClick={useCurrentLocation}>
                    {geoBusy ? 'กำลังหาตำแหน่ง…' : <><Icon name="pin" size={16} className="kicx" /> ใช้ตำแหน่งปัจจุบัน</>}
                  </button>

                  {pin && (
                    <div className={`kdist ${outOfRange ? 'bad' : 'ok'}`}>
                      {outOfRange
                        ? <><Icon name="x" size={15} className="kicx" />{`ห่างจากร้าน ${distFromShop!.toFixed(1)} กม. — เกินเขตบริการ ${delivery.radiusKm} กม. (เลือกจุดใกล้ร้าน หรือเปลี่ยนเป็นรับที่ร้าน)`}</>
                        : <><Icon name="check" size={15} className="kicx" />{`ห่างจากร้าน ${distFromShop!.toFixed(1)} กม. — อยู่ในเขตบริการ`}</>}
                    </div>
                  )}

                  <div className="field-row" style={{ marginTop: 10 }}>
                    <label className="field-label">ชื่อสถานที่ (ช่วยให้คนขับหาเจอ)</label>
                    <input className="field-input" value={placeName} onChange={e => setPlaceName(e.target.value)} placeholder="เช่น ชื่อโรงแรม/คอนโด/จุดนัด" />
                  </div>

                  <div className="kfee-row">
                    <span><Icon name="scooter" size={16} className="kicx" />ค่าบริการส่งรถถึงที่</span>
                    <b style={{ color: 'var(--red)' }}>฿{delivery.fee.toLocaleString()}</b>
                  </div>
                  <div className="knote-pickup">
                    <Icon name="repeat" size={15} className="kicx" />อยากให้ <b>มารับรถคืนถึงที่</b> ด้วยไหม? มีค่าบริการเพิ่ม <b>฿{delivery.fee.toLocaleString()}</b> — แจ้งพนักงานได้เลยตอนรับรถค่ะ
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 8, lineHeight: 1.5 }}>
                    <Icon name="price" size={15} className="kicx" />ค่าบริการเก็บตอนรับรถ (ไม่รวมในค่าจองออนไลน์)
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="card">
            <div className="field-row">
              <label className="field-label">ชื่อ–นามสกุล *</label>
              <input className="field-input" value={name} onChange={e => setName(e.target.value)} placeholder="ชื่อจริง นามสกุล" />
            </div>
            <div className="field-row">
              <label className="field-label">เบอร์โทร *</label>
              <input className="field-input" type="tel" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="08x-xxx-xxxx" />
            </div>
            <div className="field-row">
              <label className="field-label">จังหวัด</label>
              <input className="field-input" value={province} onChange={e => setProvince(e.target.value)} placeholder="เช่น ชลบุรี" />
            </div>
            <div className="field-row">
              <label className="field-label">หมายเหตุ (ถ้ามี)</label>
              <input className="field-input" value={note} onChange={e => setNote(e.target.value)} placeholder="เช่น ขอรถสีเข้ม" />
            </div>
            <div className="kterms-sum">
              <div className="kterms-sum-h"><Icon name="info" size={16} className="kicx" />ก่อนยืนยัน — เงื่อนไขสำคัญ</div>
              <ul>
                <li>เตรียม <b>เอกสารตัวจริง</b> ตามประเภทผู้เช่า (นักท่องเที่ยว / นักศึกษา / คนในพื้นที่)</li>
                <li><b>มัดจำ</b> รายวัน 500 · สัปดาห์/เดือน 1,000 บาท (คืนเมื่อคืนรถ)</li>
                <li>น้ำมัน <b>95</b> รับเต็มถัง–คืนเต็มถัง · ใช้รถในระยะ <b>15 กม.</b> จากร้าน</li>
                <li>เช่า 1 วัน = 24 ชม. · เกินเวลา <b>50 บาท/ชม.</b></li>
              </ul>
            </div>
            <button
              type="button"
              className={`kagree-check ${agreeTerms ? 'on' : ''}`}
              onClick={() => { setContractRead(false); setContractOpen(true) }}
            >
              <span className="kagree-box" aria-hidden="true">{agreeTerms && <Icon name="check" size={16} />}</span>
              <span className="kagree-txt">
                ฉันได้อ่านและยอมรับ <b>เงื่อนไข &amp; สัญญาเช่า</b>
                <span className="kagree-sub">{agreeTerms ? 'แตะเพื่อดูอีกครั้ง' : 'แตะเพื่ออ่าน แล้วเลื่อนลงจนสุดเพื่อยืนยัน'}</span>
              </span>
            </button>
            <button
              className="btn btn-primary"
              disabled={busy || !agreeTerms || (delivery.enabled && !deliveryMode) || (deliveryMode === 'offsite' && (!pin || outOfRange))}
              onClick={doConfirm}
            >
              {busy ? 'กำลังยืนยัน…'
                : delivery.enabled && !deliveryMode ? 'เลือกวิธีรับรถก่อน'
                : deliveryMode === 'offsite' && outOfRange ? 'จุดส่งเกินเขตบริการ'
                : deliveryMode === 'offsite' && !pin ? 'ปักหมุดจุดรับรถก่อน'
                : `ยืนยันจอง — จ่ายค่าจอง ฿${fee.toLocaleString()}`}
            </button>
          </div>

          {contractOpen && (
            <div className="kmodal-ov" role="dialog" aria-modal="true" onClick={() => setContractOpen(false)}>
              <div className="kmodal" onClick={e => e.stopPropagation()}>
                <div className="kmodal-head">
                  <div><b>เงื่อนไข &amp; สัญญาเช่า</b><span>{RENTAL_CONTRACT.branch}</span></div>
                  <button type="button" className="kmodal-x" onClick={() => setContractOpen(false)} aria-label="ปิด">✕</button>
                </div>
                <div
                  className="kmodal-body"
                  ref={contractBodyRef}
                  onScroll={e => { const el = e.currentTarget; if (el.scrollTop + el.clientHeight >= el.scrollHeight - 24) setContractRead(true) }}
                >
                  <div className="kc-title">{RENTAL_CONTRACT.titleTh}</div>
                  <div className="kc-sub">{RENTAL_CONTRACT.titleEn} · {RENTAL_CONTRACT.branch}</div>
                  <div className="kc-intro">{RENTAL_CONTRACT.intro}</div>

                  <div className="kc-docs">
                    <div className="kc-sec-h">เอกสารที่ต้องเตรียม (ตามประเภทผู้เช่า)</div>
                    {RENTAL_DOCS.map(g => (
                      <div key={g.who} className="kc-doc">
                        <b>{g.who}</b>
                        <ul>{g.items.map((it, i) => <li key={i}>{it}</li>)}</ul>
                      </div>
                    ))}
                  </div>

                  <div className="kc-sec-h" style={{ marginBottom: 8 }}>เงื่อนไขข้อตกลงการเช่า / Rental Terms &amp; Conditions</div>
                  {RENTAL_CONTRACT.sections.map(s => (
                    <div key={s.no} className="kc-sec">
                      <div className="kc-sec-h">{s.no}. {s.head}</div>
                      {s.th.map((p, i) => <p key={i}>{p}</p>)}
                      <p className="en">{s.en}</p>
                    </div>
                  ))}

                  <div className="kc-remark">
                    <div className="kc-sec-h" style={{ marginBottom: 4 }}>ข้อพึงระวังเพิ่มเติม / Remark &amp; Warning</div>
                    <ul style={{ margin: 0, paddingLeft: 18 }}>
                      {RENTAL_CONTRACT.remarks.map((r, i) => <li key={i}>{r}</li>)}
                    </ul>
                  </div>

                  <div className="kc-ack">{RENTAL_CONTRACT.ackTh}<br /><span style={{ opacity: .8 }}>{RENTAL_CONTRACT.ackEn}</span></div>
                  <div style={{ fontSize: 12, color: 'var(--text2)', textAlign: 'center', marginTop: 10 }}>
                    ★ เวลาเปิดทำการหน้าร้าน (รับ–คืนรถ): {RENTAL_CONTRACT.hours} · ฉุกเฉินนอกเวลา {RENTAL_CONTRACT.emergency} ★
                  </div>
                  <div className="kc-end">— จบสัญญา · เลื่อนอ่านครบแล้ว —</div>
                </div>
                <div className="kmodal-foot">
                  {!contractRead && <div className="kmodal-hint">เลื่อนอ่านให้ครบก่อน จึงจะกด “ยินยอม” ได้</div>}
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!contractRead}
                    onClick={() => { setAgreeTerms(true); setContractOpen(false) }}
                  >
                    {contractRead ? 'ยินยอมและยอมรับเงื่อนไข & สัญญาเช่า' : 'เลื่อนอ่านให้ครบก่อน…'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ── 4. จ่ายค่าจอง + แนบสลิป ── */}
      {step === 'pay' && hold && (
        <div className="card">
          <div className="card-title">จ่ายค่าจอง · เลขจอง {hold.ref}</div>
          {graceOver ? (
            <div style={{ textAlign: 'center', padding: '12px 0' }}>
              <div style={{ fontSize: 40 }}>⏰</div>
              <div style={{ fontSize: 15, fontWeight: 700, margin: '8px 0' }}>หมดเวลากักรถแล้ว</div>
              <div style={{ fontSize: 13, color: 'var(--gray)', marginBottom: 16 }}>รถถูกปล่อยคืนให้คนอื่นแล้ว กรุณาเริ่มจองใหม่ค่ะ<br />ถ้าพี่โอนเงินไปแล้ว ทักแอดมินผ่าน LINE เพื่อจองใหม่/คืนเงินได้เลยค่ะ</div>
              <button className="btn btn-primary" onClick={resetToSearch}>เริ่มจองใหม่</button>
            </div>
          ) : (
            <>
              <div style={{ textAlign: 'center', marginBottom: 8 }}>
                <div style={{ fontSize: 13, color: 'var(--text2)' }}>สแกนจ่ายค่าจอง</div>
                <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--red)', margin: '2px 0' }}>฿{hold.fee.toLocaleString()}</div>
                {timeUp ? (
                  <div style={{ display: 'inline-block', background: 'var(--danger-lt)', color: '#991b1b', fontWeight: 700, fontSize: 13, padding: '4px 12px', borderRadius: 20 }}>
                    ⚠️ เลยเวลาแล้ว — รีบแนบสลิปเดี๋ยวนี้ค่ะ
                  </div>
                ) : (
                  <div style={{ display: 'inline-block', background: 'var(--amber-lt)', color: '#92400e', fontWeight: 700, fontSize: 13, padding: '4px 12px', borderRadius: 20 }}>
                    ⏳ โอน + แนบสลิปภายใน {Math.floor(secsLeft / 60)}:{String(secsLeft % 60).padStart(2, '0')} นาที
                  </div>
                )}
                <div style={{ fontSize: 11, color: timeUp ? '#991b1b' : 'var(--gray)', marginTop: 6, lineHeight: 1.5 }}>
                  {timeUp
                    ? 'ถ้าแนบไม่ทันและรถถูกจองไป ทีมงานจะติดต่อคืนค่าจองให้ค่ะ'
                    : 'ต้องโอนและแนบสลิปให้ผ่านภายในเวลานี้ ไม่งั้นรถจะถูกปล่อยให้คนอื่น'}
                </div>
              </div>
              <div style={{ textAlign: 'center' }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qrImageUrl || `/api/line/qr?branch=${branchId}&amount=${hold.fee}`} alt="QR รับเงิน"
                  style={{ width: qrImageUrl ? 260 : 220, maxWidth: '100%', objectFit: 'contain', border: '1px solid var(--border)', borderRadius: 12 }} />
                <div style={{ fontSize: 12, color: 'var(--gray)', marginTop: 6 }}>
                  {qrImageUrl
                    ? `เปิดแอปธนาคารสแกน แล้วพิมพ์ยอด ฿${hold.fee.toLocaleString()}`
                    : 'PromptPay · เปิดแอปธนาคารแล้วสแกน (ยอดล็อกไว้แล้ว)'}
                </div>
              </div>

              <div style={{ borderTop: '1px solid var(--border)', margin: '16px 0 12px' }} />

              <label className="field-label">แนบสลิปการโอน</label>
              {slipPreview ? (
                <label style={{ display: 'block', cursor: 'pointer' }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={slipPreview} alt="สลิป" style={{ width: '100%', borderRadius: 10, border: '1px solid var(--border)' }} />
                  <input type="file" accept="image/*" hidden onChange={onSlipFile} />
                  <div style={{ fontSize: 12, color: 'var(--red)', textAlign: 'center', marginTop: 6 }}>แตะเพื่อเปลี่ยนรูป</div>
                </label>
              ) : (
                <label className="upload-box" style={{ display: 'block' }}>
                  <div className="icon"><Icon name="clip" size={28} /></div>
                  แตะเพื่อถ่าย/เลือกรูปสลิป
                  <input type="file" accept="image/*" hidden onChange={onSlipFile} />
                </label>
              )}

              <button className="btn btn-primary" style={{ marginTop: 14 }} disabled={busy || !slipB64} onClick={doSlip}>
                {busy ? 'กำลังตรวจสลิป…' : 'ยืนยันการโอน'}
              </button>
              <div style={{ fontSize: 11, color: 'var(--gray)', textAlign: 'center', marginTop: 8 }}>
                ระบบตรวจสลิปอัตโนมัติ — โอนแล้วแนบสลิปได้เลยค่ะ
              </div>
            </>
          )}
        </div>
      )}

      {/* ── 5. สำเร็จ ── */}
      {step === 'done' && result && (
        <div className="card" style={{ textAlign: 'center' }}>
          <div style={{ color: 'var(--green)', display: 'flex', justifyContent: 'center' }}><Icon name="check" size={52} /></div>
          <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--green)', margin: '6px 0' }}>จองสำเร็จแล้ว!</div>
          <div style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 14 }}>เลขการจองของคุณ</div>
          <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: 1, color: 'var(--text)', background: 'var(--gray-lt)', borderRadius: 10, padding: '10px 0', marginBottom: 16 }}>
            {result.booking_ref}
          </div>
          <div style={{ textAlign: 'left', background: 'var(--green-lt)', borderRadius: 10, padding: 14, fontSize: 13, lineHeight: 1.7, color: '#166534' }}>
            <Icon name="pin" size={15} style={INLINE_IC} />รับรถที่ร้าน สาขา{branchName}<br />
            <Icon name="scooter" size={15} style={INLINE_IC} />ทางร้านจัดรถรุ่นที่จองให้ในวันรับรถค่ะ<br />
            <Icon name="id" size={15} style={INLINE_IC} />นำ <b>บัตรประชาชน + ใบขับขี่</b> ตัวจริงมาด้วย<br />
            <Icon name="price" size={15} style={INLINE_IC} />ค่าเช่าส่วนที่เหลือ (หักค่าจอง ฿{fee.toLocaleString()} แล้ว) จ่ายวันรับรถ<br />
            <Icon name="phone" size={15} style={INLINE_IC} />มีคำถามทักแอดมินผ่าน LINE ได้เลยค่ะ
          </div>
          <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 14, lineHeight: 1.6 }}>
            <Icon name="info" size={15} style={INLINE_IC} />เก็บเลขจองไว้ดูสถานะภายหลังได้ที่หน้า <b>“ตรวจสอบการจอง”</b> (กรอกเลขจอง + เบอร์โทร)
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <a href={`/book/${slug}/status`} className="btn" style={{ flex: 1, background: 'var(--text)', color: '#fff', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>ดูสถานะการจอง</a>
            <button className="btn" style={{ flex: 1, background: 'var(--border)', color: 'var(--text)' }} onClick={resetToSearch}>กลับหน้าแรก</button>
          </div>
        </div>
      )}
    </div>
  )
}

function StepBar({ step }: { step: Step }) {
  const order: Step[] = ['search', 'select', 'form', 'pay', 'done']
  const labels: Record<Step, string> = { search: 'ค้นหา', select: 'เลือกรุ่น', form: 'ข้อมูล', pay: 'จ่ายเงิน', done: 'เสร็จ' }
  const cur = order.indexOf(step)
  return (
    <div style={{ display: 'flex', gap: 4, padding: '10px 12px', background: '#fff', borderBottom: '1px solid var(--border)' }}>
      {order.map((s, i) => (
        <div key={s} style={{ flex: 1, textAlign: 'center' }}>
          <div style={{ height: 4, borderRadius: 2, background: i <= cur ? 'var(--red)' : 'var(--border)' }} />
          <div style={{ fontSize: 10, marginTop: 4, fontWeight: i === cur ? 700 : 400, color: i <= cur ? 'var(--red)' : 'var(--gray)' }}>{labels[s]}</div>
        </div>
      ))}
    </div>
  )
}

// ─────────── styles (ขั้นตอนจอง) — รีแบรนด์ให้แนวเดียวกับ landing เฉพาะ .kflow ───────────
// นิยาม design token ใหม่ในขอบเขต .kflow → inline style เดิมที่อ้าง var(--red)/var(--border) รีแบรนด์ตามอัตโนมัติ
// ไม่กระทบแอปหลังบ้าน (global .card/.btn ไม่ถูกแตะ)
const flowStyles = `@import url('https://fonts.googleapis.com/css2?family=Kanit:wght@400;500;600;700;800&display=swap');
  .kflow { font-family:'Kanit',sans-serif;
    --red:#e0121f; --red-dk:#b30d18; --red-lt:#fff1f2;
    --text:#18181b; --text2:#52525b; --gray:#9ca3af; --border:#ededf1; }
  .kflow, .kflow button, .kflow input, .kflow select, .kflow textarea { font-family:'Kanit',sans-serif; }
  .kflow .card { border:1px solid var(--border); border-radius:16px; box-shadow:0 6px 20px rgba(17,24,39,.06); }
  .kflow .card-title { font-size:15px; font-weight:800; color:var(--text); }
  .kflow .field-label { font-weight:700; color:var(--text2); font-size:13px; }
  .kflow .field-input { border:1.5px solid var(--border); border-radius:10px; padding:12px; font-size:15px; transition:border-color .15s, box-shadow .15s; }
  .kflow .field-input:focus { outline:none; border-color:var(--red); box-shadow:0 0 0 3px rgba(224,18,31,.12); }
  .kflow .btn-primary { background:var(--red); color:#fff; border:none; border-radius:12px; padding:15px; font-size:16px; font-weight:800; box-shadow:0 8px 20px rgba(224,18,31,.28); transition:background .15s, box-shadow .15s; }
  .kflow .btn-primary:hover { background:var(--red-dk); }
  .kflow .btn-primary:disabled { opacity:.5; box-shadow:none; }
  .kflow .app-header-back { border-radius:999px; width:36px; height:36px; display:inline-flex; align-items:center; justify-content:center; }
  .kflow .kmodelcard { box-shadow:0 4px 14px rgba(17,24,39,.06); transition:transform .15s, box-shadow .15s; }
  .kflow .kmodelcard:hover { transform:translateY(-2px); box-shadow:0 12px 26px rgba(224,18,31,.12); }
`

// ───────────────────────── styles (landing) ─────────────────────────
const styles = `@import url('https://fonts.googleapis.com/css2?family=Kanit:ital,wght@0,400;0,500;0,600;0,700;0,800;1,700;1,800&display=swap');
  /* DARK CINEMATIC THEME — ทับ design token เฉพาะขอบเขต .kw (ไม่กระทบ flow จอง) */
  .kw { max-width: 100%; margin: 0 auto; background: #070708; color: #fff; scroll-behavior: smooth; overflow-x: hidden;
    --text: #ffffff; --text2: rgba(255,255,255,.72); --gray: rgba(255,255,255,.5);
    --gray-lt: rgba(255,255,255,.06); --border: rgba(255,255,255,.12);
    --red: #e0121f; --red-dk: #b30d18; --kred: #e0121f; --kacc: #ff4a3d;
    --kline: rgba(255,255,255,.12); --kpanel: #101014; }
  .kw * { box-sizing: border-box; }
  .kw h1, .kw h2, .kw h3 { font-family: 'Kanit', sans-serif; }

  /* scroll reveal (IntersectionObserver เติมคลาส .kin ตอนเลื่อนเข้าจอ) */
  .kreveal { opacity: 0; transform: translateY(26px); transition: opacity .7s cubic-bezier(.22,.61,.36,1), transform .7s cubic-bezier(.22,.61,.36,1); will-change: opacity, transform; }
  .kreveal.kin { opacity: 1; transform: none; }
  @media (prefers-reduced-motion: reduce) { .kreveal { opacity: 1 !important; transform: none !important; transition: none; } }

  /* NAV */
  .knav { position: sticky; top: 0; z-index: 50; display: flex; align-items: center; justify-content: space-between;
    padding: 10px 16px; background: rgba(255,255,255,.92); backdrop-filter: blur(10px); border-bottom: 1px solid var(--border); }
  .knav-logo { display: flex; align-items: center; gap: 8px; text-decoration: none; color: var(--text); font-weight: 800; }
  .knav-logo img { height: 38px; width: auto; object-fit: contain; }
  .knav-logo span { display: flex; flex-direction: column; line-height: 1.05; font-size: 16px; }
  .knav-logo small { font-size: 10px; font-weight: 600; color: var(--gray); }
  .knav-links { display: none; gap: 22px; }
  .knav-links a { text-decoration: none; color: var(--text2); font-size: 14px; font-weight: 600; }
  .knav-links a:hover { color: var(--red); }
  .knav-check { display: inline-flex; align-items: center; gap: 4px; text-decoration: none; color: var(--text2);
    font-size: 13px; font-weight: 700; white-space: nowrap; }
  .knav-check:hover { color: var(--red); }
  .knav-cta { background: var(--red); color: #fff; text-decoration: none; font-weight: 700; font-size: 14px;
    padding: 9px 18px; border-radius: 999px; box-shadow: 0 4px 14px rgba(225,29,72,.3); }
  .knav-cta:hover { background: var(--red-dk); }
  @media (min-width: 820px) { .knav-links { display: flex; } .knav-check { display: none; } .knav { padding: 12px 40px; } }

  /* HERO */
  .khero { position: relative; background: linear-gradient(135deg, #f43f5e 0%, #e11d48 45%, #9f1239 100%); color: #fff; overflow: hidden; }
  .khero::after { content: ''; position: absolute; inset: 0; background: radial-gradient(circle at 80% 20%, rgba(255,255,255,.18), transparent 45%); pointer-events: none; }
  .khero-inner { position: relative; max-width: 760px; margin: 0 auto; padding: 48px 20px 56px; text-align: center; }
  .kbadge { display: inline-block; background: rgba(255,255,255,.18); border: 1px solid rgba(255,255,255,.3); padding: 6px 14px; border-radius: 999px; font-size: 13px; font-weight: 600; }
  .khero h1 { font-family: 'Trirong', Georgia, serif; font-size: 36px; font-weight: 800; line-height: 1.12; letter-spacing: .3px; margin: 16px 0 10px; }
  .khero p { font-size: 15px; opacity: .95; margin-bottom: 26px; }
  @media (min-width: 820px) { .khero h1 { font-size: 46px; } .khero-inner { padding: 70px 20px 80px; } }

  /* SEARCH CARD */
  .ksearch { background: #fff; border-radius: 18px; padding: 18px; box-shadow: 0 20px 50px rgba(0,0,0,.25); text-align: left; color: var(--text); }
  .ksearch-chips { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 14px; }
  .ksearch-chips button { background: var(--red-lt); color: var(--red); border: 1px solid #fecdd3; border-radius: 999px; padding: 7px 14px; font-size: 13px; font-weight: 700; cursor: pointer; }
  .ksearch-chips button:hover { background: var(--red); color: #fff; }
  .ksearch-fields { display: grid; grid-template-columns: 1fr; gap: 12px; }
  .ksearch-fields label { display: flex; flex-direction: column; gap: 5px; }
  .ksearch-fields span { font-size: 12px; font-weight: 700; color: var(--text2); }
  .ksearch-fields input { border: 1px solid var(--border); border-radius: 10px; padding: 12px; font-size: 15px; font-family: inherit; width: 100%; }
  .ksearch-fields input:focus { outline: none; border-color: var(--red); }
  .ksearch-btn { width: 100%; display: inline-flex; align-items: center; justify-content: center; gap: 8px; margin-top: 14px; background: var(--red); color: #fff; border: none; border-radius: 12px; padding: 15px; font-size: 16px; font-weight: 800; cursor: pointer; box-shadow: 0 8px 20px rgba(225,29,72,.3); }
  .ksearch-btn:hover { background: var(--red-dk); } .ksearch-btn:disabled { opacity: .6; cursor: default; }
  .ksearch-note { font-size: 11px; color: var(--gray); margin-top: 10px; text-align: center; }
  .kerr { margin-top: 12px; background: var(--danger-lt); color: #991b1b; border-radius: 8px; padding: 10px 12px; font-size: 13px; }
  @media (min-width: 560px) { .ksearch-fields { grid-template-columns: 1fr 1fr; } }

  /* STATS */
  .kstats { display: grid; grid-template-columns: repeat(2, 1fr); gap: 1px; background: var(--border); border-bottom: 1px solid var(--border); }
  .kstats > div { background: #fff; padding: 20px 10px; text-align: center; }
  .kstats strong { display: block; font-family: 'Trirong', Georgia, serif; font-size: 26px; font-weight: 800; color: var(--red); }
  .kstats span { font-size: 12px; color: var(--gray); }
  @media (min-width: 820px) { .kstats { grid-template-columns: repeat(4, 1fr); } }

  /* SECTIONS */
  .ksec { max-width: 1040px; margin: 0 auto; padding: 48px 20px; }
  .ksec-alt { max-width: 100%; background: var(--gray-lt); }
  .ksec-alt > * { max-width: 1040px; margin-left: auto; margin-right: auto; }
  .ksec-head { text-align: center; margin-bottom: 30px; }
  .ksec-head h2 { font-family: 'Trirong', Georgia, serif; font-size: 28px; font-weight: 800; color: var(--text); letter-spacing: .2px; }
  .ksec-head p { font-size: 14px; color: var(--gray); margin-top: 6px; }

  /* FLEET */
  .kfleet { display: grid; grid-template-columns: repeat(2, 1fr); gap: 14px; }
  .kfleet-card { background: #fff; border: 1px solid var(--border); border-radius: 16px; padding: 18px; text-align: center; transition: transform .15s, box-shadow .15s; }
  .kfleet-card:hover { transform: translateY(-6px); box-shadow: 0 16px 36px rgba(159,18,57,.12); border-color: #fecdd3; }
  .kfleet-emoji { color: var(--red); line-height: 0; }
  .kfleet-name { font-size: 15px; font-weight: 800; margin-top: 6px; }
  .kfleet-price { font-size: 22px; font-weight: 900; color: var(--red); margin: 10px 0 14px; }
  .kfleet-price small { font-size: 11px; font-weight: 600; color: var(--gray); }
  .kfleet-btn { display: block; background: var(--red-lt); color: var(--red); text-decoration: none; font-weight: 700; font-size: 14px; padding: 10px; border-radius: 10px; }
  .kfleet-btn:hover { background: var(--red); color: #fff; }
  @media (min-width: 640px) { .kfleet { grid-template-columns: repeat(3, 1fr); } }
  @media (min-width: 920px) { .kfleet { grid-template-columns: repeat(4, 1fr); } }

  /* WHY */
  .kwhy { display: grid; grid-template-columns: repeat(2, 1fr); gap: 14px; }
  .kwhy-card { background: #fff; border: 1px solid var(--border); border-radius: 16px; padding: 22px 18px; text-align: center; }
  .kwhy-i { color: var(--red); display: flex; justify-content: center; } .kwhy-t { font-size: 15px; font-weight: 800; margin: 10px 0 6px; }
  .kwhy-d { font-size: 13px; color: var(--text2); line-height: 1.6; }
  @media (min-width: 820px) { .kwhy { grid-template-columns: repeat(4, 1fr); } }

  /* STEPS */
  .ksteps { display: grid; grid-template-columns: 1fr; gap: 14px; max-width: 640px; margin: 0 auto; }
  .kstep { display: flex; align-items: center; gap: 16px; background: #fff; border: 1px solid var(--border); border-radius: 14px; padding: 16px 18px; }
  .kstep-n { flex-shrink: 0; width: 42px; height: 42px; border-radius: 50%; background: var(--red); color: #fff; font-size: 20px; font-weight: 900; display: flex; align-items: center; justify-content: center; }
  .kstep-t { font-size: 15px; font-weight: 800; } .kstep-d { font-size: 13px; color: var(--text2); margin-top: 2px; }

  /* REVIEWS */
  .krating { display: flex; align-items: center; justify-content: center; gap: 10px; flex-wrap: wrap; margin: 0 auto 22px; padding: 12px 20px; max-width: 420px; background: #fff; border: 1px solid var(--border); border-radius: 999px; text-decoration: none; }
  .krating-num { font-family: 'Trirong', Georgia, serif; font-size: 28px; font-weight: 800; color: var(--text); }
  .krating-stars { color: #f59e0b; font-size: 20px; letter-spacing: 1px; }
  .krating-count { font-size: 13px; color: var(--gray); font-weight: 600; }
  .kreviews { display: grid; grid-template-columns: 1fr; gap: 14px; }
  .krev-card { background: #fff; border: 1px solid var(--border); border-radius: 16px; padding: 20px; }
  .krev-stars { color: #f59e0b; font-size: 18px; letter-spacing: 2px; }
  .krev-card p { font-size: 14px; color: var(--text); line-height: 1.6; margin: 10px 0; }
  .krev-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .krev-name { font-size: 13px; font-weight: 700; color: var(--gray); }
  .krev-date { font-size: 12px; color: var(--gray); opacity: .7; flex-shrink: 0; }
  .krev-more { color: var(--red); font-weight: 700; text-decoration: none; font-size: 14px; }
  /* เอกสาร & เงื่อนไข */
  .kterms-grid { display: grid; grid-template-columns: 1fr; gap: 14px; }
  .kterms-card { background: #fff; border: 1px solid var(--border); border-radius: 16px; padding: 18px; }
  .kterms-h { display: flex; align-items: center; gap: 8px; font-weight: 800; font-size: 15px; color: var(--red); margin-bottom: 10px; }
  .kterms-card ul { margin: 0; padding-left: 18px; }
  .kterms-card li { font-size: 13.5px; color: var(--text2); line-height: 1.7; }
  .krules { display: grid; grid-template-columns: 1fr; gap: 10px; margin-top: 16px; }
  .krule { display: flex; gap: 12px; align-items: flex-start; background: #fff; border: 1px solid var(--border); border-radius: 12px; padding: 14px; }
  .krule > svg { color: var(--red); margin-top: 2px; }
  .krule-t { font-weight: 700; font-size: 14px; }
  .krule-d { font-size: 13px; color: var(--text2); line-height: 1.6; margin-top: 2px; }
  .kterms-toggle { display: inline-flex; align-items: center; gap: 6px; margin-top: 16px; background: none; border: none; color: var(--red); font-weight: 700; font-size: 14px; cursor: pointer; font-family: inherit; }
  .kterms-reserve { margin: 12px 0 0; padding: 0; list-style: none; }
  .kterms-reserve li { font-size: 12.5px; color: var(--gray); line-height: 1.7; margin-bottom: 8px; }
  @media (min-width: 760px) { .kterms-grid { grid-template-columns: repeat(3, 1fr); } .krules { grid-template-columns: repeat(2, 1fr); } }
  @media (min-width: 820px) { .kreviews { grid-template-columns: repeat(3, 1fr); } }
  /* รูปรีวิว — แถบเลื่อนอัตโนมัติ */
  .krevphotos { margin-top: 22px; overflow: hidden; position: relative;
    -webkit-mask-image: linear-gradient(90deg, transparent, #000 6%, #000 94%, transparent);
            mask-image: linear-gradient(90deg, transparent, #000 6%, #000 94%, transparent); }
  .krevphotos-track { display: flex; gap: 14px; width: max-content; animation: krevscroll 55s linear infinite; }
  .krevphotos:hover .krevphotos-track { animation-play-state: paused; }
  .krevphotos img { width: 230px; height: 230px; flex-shrink: 0; border-radius: 16px; object-fit: cover;
    border: 1px solid var(--border); box-shadow: 0 10px 28px rgba(0,0,0,.12); }
  @keyframes krevscroll { from { transform: translateX(0); } to { transform: translateX(-50%); } }
  @media (prefers-reduced-motion: reduce) { .krevphotos-track { animation: none; } .krevphotos { overflow-x: auto; -webkit-overflow-scrolling: touch; } }
  @media (min-width: 820px) { .krevphotos img { width: 280px; height: 280px; } }

  /* CONTACT */
  .kcontact { display: grid; grid-template-columns: 1fr; gap: 16px; }
  .kcontact-info { background: #fff; border: 1px solid var(--border); border-radius: 16px; padding: 22px; }
  .kcontact-info > div { display: flex; gap: 10px; padding: 9px 0; font-size: 14px; border-bottom: 1px solid var(--gray-lt); }
  .kcontact-info > div span { width: 108px; flex-shrink: 0; color: var(--gray); font-weight: 600; display: inline-flex; align-items: center; gap: 6px; }
  .kcontact-info a { color: var(--red); text-decoration: none; font-weight: 600; }
  .kicx { vertical-align: -0.18em; margin-right: 5px; }
  .kline-btn { display: flex; align-items: center; justify-content: center; gap: 8px; margin-top: 16px; background: #06c755; color: #fff; text-align: center; text-decoration: none; font-weight: 800; padding: 14px; border-radius: 12px; border-bottom: none; }
  .kmap { display: flex; flex-direction: column; border: 1px solid var(--border); border-radius: 16px; overflow: hidden; min-height: 260px; }
  .kmap iframe { width: 100%; flex: 1; min-height: 220px; border: 0; display: block; }
  .kmap-link { display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 12px; background: #fff; color: var(--red); text-decoration: none; font-weight: 700; font-size: 13px; border-top: 1px solid var(--border); }
  @media (min-width: 760px) { .kcontact { grid-template-columns: 1fr 1fr; } }

  /* FOOTER */
  .kfooter { background: var(--dark); color: #fff; text-align: center; padding: 30px 20px; }
  .kfooter img { height: 54px; object-fit: contain; }
  .kfooter div { font-size: 14px; font-weight: 700; margin-top: 8px; }
  .kfooter small { font-size: 12px; opacity: .6; display: block; margin-top: 6px; }

  /* ─────────── DARK CINEMATIC OVERRIDES (Velocity-inspired) ─────────── */
  /* panels → ดำ */
  .kw .ksearch, .kw .kstats > div, .kw .kfleet-card, .kw .kwhy-card, .kw .kstep,
  .kw .krating, .kw .krev-card, .kw .kcontact-info { background: var(--kpanel); border-color: var(--kline); }
  .kw .kcontact-info a { color: #fff; }
  .kw .kterms-card, .kw .krule { background: var(--kpanel); border-color: var(--kline); }
  .kw .kmap { border-color: var(--kline); }
  .kw .kmap-link { background: var(--kpanel); border-color: var(--kline); color: #fff; }
  .kw .kstats { background: var(--kline); }
  .kw .knav { background: rgba(8,8,10,.72); border-bottom: 1px solid var(--kline); }

  /* HERO cinematic + รูปสกู๊ตเตอร์ */
  .kw .khero { background: #070708; }
  .kw .khero::after { display: none; }
  .kw .khero-media { position: absolute; inset: 0; z-index: 0; }
  .kw .khero-media img { width: 100%; height: 100%; object-fit: cover; object-position: center right; }
  .kw .khero-scrim { position: absolute; inset: 0;
    background: linear-gradient(180deg, rgba(7,7,8,.45) 0%, rgba(7,7,8,.3) 35%, rgba(7,7,8,.95) 100%),
                linear-gradient(90deg, rgba(7,7,8,.82) 0%, rgba(7,7,8,.15) 65%); }
  .kw .khero-inner { position: relative; z-index: 2; text-align: left; max-width: 1040px; padding: 80px 20px 44px; }
  .kw .kbadge { background: rgba(224,18,31,.16); border: 1px solid rgba(224,18,31,.55); color: #fff;
    text-transform: uppercase; letter-spacing: .18em; font-size: 11px; }
  .kw .khero h1 { font-family: 'Kanit', sans-serif; font-style: italic; font-weight: 800; text-transform: uppercase;
    font-size: 44px; line-height: .98; letter-spacing: -.5px; margin: 16px 0 12px; }
  .kw .khero h1 .khl { color: var(--kred); }
  .kw .khero p { color: rgba(255,255,255,.78); max-width: 440px; }
  @media (min-width: 820px) { .kw .khero h1 { font-size: 72px; } .kw .khero-inner { padding: 120px 40px 72px; } }

  /* SEARCH card = dark glass */
  .kw .ksearch { background: rgba(14,14,18,.82); backdrop-filter: blur(12px); color: #fff; max-width: 560px;
    box-shadow: 0 24px 60px rgba(0,0,0,.55); }
  .kw .ksearch-fields input { background: #08080b; border-color: var(--kline); color: #fff; color-scheme: dark; }
  .kw .ksearch-chips button { background: rgba(224,18,31,.12); border: 1px solid rgba(224,18,31,.45); color: var(--kacc); }
  .kw .ksearch-chips button:hover { background: var(--kred); color: #fff; }

  /* STATS + section heads = Kanit เอียง */
  .kw .kstats strong { font-family: 'Kanit', sans-serif; font-style: italic; color: #fff; }
  .kw .ksec-alt { background: #0b0b0e; }
  .kw .ksec-head h2 { font-family: 'Kanit', sans-serif; font-style: italic; font-weight: 800;
    text-transform: uppercase; letter-spacing: .5px; color: #fff; }
  .kw .krating-num { font-family: 'Kanit', sans-serif; font-style: italic; color: #fff; }

  /* FLEET cards */
  .kw .kfleet-card:hover { border-color: rgba(224,18,31,.55); box-shadow: 0 16px 40px rgba(0,0,0,.55); transform: translateY(-6px); }
  .kw .kfleet-btn { background: rgba(224,18,31,.12); color: var(--kacc); }
  .kw .kfleet-btn:hover { background: var(--kred); color: #fff; }

  /* FEATURE BAND (รูปเด่น + หัวข้อทับ) */
  .kw .kfeature { position: relative; min-height: 380px; display: flex; align-items: flex-end; overflow: hidden; }
  .kw .kfeature img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; z-index: 0; }
  .kw .kfeature-scrim { position: absolute; inset: 0; z-index: 1;
    background: linear-gradient(180deg, rgba(7,7,8,.15), rgba(7,7,8,.9)); }
  .kw .kfeature-in { position: relative; z-index: 2; width: 100%; max-width: 1040px; margin: 0 auto; padding: 40px 20px; }
  .kw .kfeature-ey { color: var(--kred); font-weight: 700; letter-spacing: .2em; font-size: 12px; text-transform: uppercase; }
  .kw .kfeature h2 { font-family: 'Kanit', sans-serif; font-style: italic; font-weight: 800; text-transform: uppercase;
    font-size: 34px; line-height: 1; margin-top: 8px; color: #fff; }
  @media (min-width: 820px) { .kw .kfeature { min-height: 460px; } .kw .kfeature h2 { font-size: 56px; } }

  /* FOOTER */
  .kw .kfooter { background: #060608; border-top: 1px solid var(--kline); }
`
