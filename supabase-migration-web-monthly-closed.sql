-- ปิดรายเดือนชั่วคราวบนเว็บหน้าร้าน (per-branch) — ซ่อนราคารายเดือน + ขึ้นแบนเนอร์แจ้ง
-- web_monthly_closed: เปิด = ปิดรับรายเดือน / web_monthly_back_month: เดือนที่กลับมา (1-12, ว่าง = ยังไม่ระบุ)
ALTER TABLE branch_settings ADD COLUMN IF NOT EXISTS web_monthly_closed BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE branch_settings ADD COLUMN IF NOT EXISTS web_monthly_back_month SMALLINT;
