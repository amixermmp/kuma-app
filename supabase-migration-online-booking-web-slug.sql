-- จองออนไลน์ Kuma เฟส 2.2: slug ของสาขาสำหรับ URL หน้าเว็บจอง (/book/<slug>) — per-branch ไม่ hardcode
-- รันหลัง supabase-migration-online-booking-slip.sql
-- หลังรัน: ตั้งค่าสาขาบางแสน เช่น  UPDATE branch_settings SET web_slug='bangsaen' WHERE branch_id='<bangsaen branch id>';

ALTER TABLE branch_settings ADD COLUMN IF NOT EXISTS web_slug TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_branch_settings_web_slug ON branch_settings(web_slug) WHERE web_slug IS NOT NULL;
