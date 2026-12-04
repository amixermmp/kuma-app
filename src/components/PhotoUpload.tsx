'use client'

import { useState, useRef, useEffect } from 'react'
import { compressImage, makeThumbnail } from '@/lib/compressImage'

type Props = {
  icon: string
  hint: string
  folder: string
  onUpload: (url: string, path: string) => void
  onRemove?: () => void
  uploadEndpoint?: string
  // high = ชัด (บัตร/สลิปที่ต้องอ่านตัวหนังสือ) — normal = รูปทั่วไป ย่อเล็กกว่า เบากว่า
  quality?: 'high' | 'normal'
}

export default function PhotoUpload({ icon, hint, folder, onUpload, onRemove, uploadEndpoint = '/api/staff/upload', quality = 'high' }: Props) {
  const [status, setStatus] = useState<'idle' | 'uploading' | 'done'>('idle')
  const [preview, setPreview] = useState<string | null>(null)
  const [uploadedPath, setUploadedPath] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const previewUrlRef = useRef<string | null>(null)
  // คืนหน่วยความจำ object URL ของพรีวิวตอน component ถูกถอด — กันรูปค้างในหน่วยความจำ iPhone
  useEffect(() => () => { if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current) }, [])

  // iOS Safari: file input ตัวเดิมที่เปิด picker แล้วกดยกเลิก มักเปิดซ้ำไม่ได้ (ต้องรอนาน) — remount input ใหม่
  // หลังปิด picker ทุกครั้ง (เลือกไฟล์ = onChange, กดยกเลิก = event 'cancel') ให้การแตะครั้งถัดไปได้ input สดเสมอ
  const [inputKey, setInputKey] = useState(0)
  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    const onCancel = () => setInputKey(k => k + 1)
    el.addEventListener('cancel', onCancel)
    return () => el.removeEventListener('cancel', onCancel)
  }, [inputKey, status])

  const handleFile = async (file: File) => {
    setStatus('uploading')
    try {
      const compressed = quality === 'normal' ? await compressImage(file, 130, 1280) : await compressImage(file, 200)
      // พรีวิวใช้รูปย่อ ~480px (เบากว่ารูปเต็ม ~90%) — <img> รูปเต็มหลายใบค้างในแรมต่อแท็บของ Safari จนแท็บรีเฟรช/จอขาว
      // (รูปที่อัปโหลด/เก็บยังเป็น compressed ตัวเต็ม ชัดเท่าเดิม)
      let thumb: Blob = compressed
      try { thumb = await makeThumbnail(compressed, 480) } catch { /* fallback รูปเต็ม */ }
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
      const localPreview = URL.createObjectURL(thumb)
      previewUrlRef.current = localPreview
      setPreview(localPreview)

      const fd = new FormData()
      fd.append('file', new File([compressed], 'photo.jpg', { type: 'image/jpeg' }))
      fd.append('folder', folder)

      const res = await fetch(uploadEndpoint, { method: 'POST', body: fd })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)

      onUpload(data.url, data.path)
      setUploadedPath(data.path)
      setStatus('done')
    } catch (err) {
      console.error('Upload failed:', err)
      setStatus('idle')
      setPreview(null)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  if (status === 'uploading') {
    return (
      <div className="upload-box" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        <div style={{
          width: '20px', height: '20px', flexShrink: 0,
          border: '2px solid #e5e7eb', borderTopColor: '#e11d48',
          borderRadius: '50%', animation: 'spin 0.7s linear infinite',
        }} />
        <span style={{ fontSize: '13px', color: '#6b7280' }}>บีบอัดและอัพโหลด…</span>
      </div>
    )
  }

  if (status === 'done' && preview) {
    return (
      <div style={{ position: 'relative', borderRadius: '10px', overflow: 'hidden' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={preview} alt="uploaded" decoding="async" style={{ width: '100%', maxHeight: '200px', objectFit: 'cover', display: 'block' }} />
        <button
          onClick={() => {
            if (previewUrlRef.current) { URL.revokeObjectURL(previewUrlRef.current); previewUrlRef.current = null }
            setStatus('idle')
            setPreview(null)
            if (inputRef.current) inputRef.current.value = ''
            onRemove?.()
            // รูปที่เพิ่งอัพโหลดแล้วกดลบ = ไม่มีใครใช้แล้ว ลบไฟล์จริงด้วย ไม่งั้นค้างในที่เก็บไฟล์ (ล้มเหลวก็ปล่อยผ่าน ไม่กระทบฟอร์ม)
            if (uploadedPath && uploadEndpoint === '/api/staff/upload') {
              fetch('/api/staff/upload/remove', {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: uploadedPath }),
              }).catch(() => {})
            }
            setUploadedPath(null)
          }}
          style={{
            position: 'absolute', top: '8px', right: '8px',
            background: 'rgba(0,0,0,0.55)', color: '#fff',
            border: 'none', borderRadius: '50%',
            width: '28px', height: '28px', cursor: 'pointer',
            fontSize: '14px', display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >✕</button>
        <div style={{
          position: 'absolute', bottom: '8px', left: '8px',
          background: 'rgba(22,163,74,0.9)', color: '#fff',
          fontSize: '11px', fontWeight: 700, padding: '3px 8px',
          borderRadius: '20px',
        }}>✓ อัพโหลดแล้ว</div>
      </div>
    )
  }

  return (
    <label className="upload-box" style={{ cursor: 'pointer', display: 'block' }}>
      <input
        key={inputKey}
        ref={inputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={e => {
          const file = e.target.files?.[0]
          if (file) handleFile(file)
          setInputKey(k => k + 1) // remount input ใหม่หลังเลือกไฟล์ — เปิดซ้ำได้ + เลือกไฟล์เดิมซ้ำได้
        }}
      />
      <div className="icon">{icon}</div>
      {hint}
    </label>
  )
}
