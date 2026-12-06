-- จองออนไลน์ Kuma เฟส 2.2b: รูป QR รับเงินต่อสาขา (รองรับ KShop/ร้านค้า QR ที่สร้างเองจากเบอร์ไม่ได้)
-- ถ้าตั้ง web_qr_url → หน้าเว็บโชว์รูปนี้ให้ลูกค้าสแกน (static, ลูกค้าพิมพ์ยอดเอง)
-- ถ้าไม่ตั้ง → ใช้ promptpay_id สร้าง QR พร้อมเพย์แบบระบุยอดอัตโนมัติเหมือนเดิม
-- รันหลัง supabase-migration-online-booking-web-slug.sql

ALTER TABLE branch_settings ADD COLUMN IF NOT EXISTS web_qr_url TEXT;
