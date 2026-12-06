-- จองออนไลน์ Kuma (นำร่องบางแสน): ล็อกรถชั่วคราวตอนลูกค้ากดยืนยันจอง — กันจองซ้อน/แย่งคันสุดท้าย
-- hold = กักรถ 10 นาทีรอจ่ายค่าจอง (lazy expiry ไม่ใช้ cron) · atomic ผ่าน RPC ที่ล็อกแถวรถก่อนจอง
-- ทุกตารางเข้าถึงผ่านเซิร์ฟเวอร์ (service role) เท่านั้น — เปิด RLS ไว้โดยไม่มี policy

-- 1) สวิตช์เปิด "จองออนไลน์" ต่อสาขา — เปิดเฉพาะบางแสนก่อน (ไม่ hardcode สาขาในโค้ด)
ALTER TABLE branch_settings ADD COLUMN IF NOT EXISTS web_booking_enabled BOOLEAN NOT NULL DEFAULT false;

-- 2) ตารางล็อกรถชั่วคราว (1 แถว = 1 การกักช่วงเวลาหนึ่งของรถคันหนึ่ง)
CREATE TABLE IF NOT EXISTS booking_holds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bike_id UUID NOT NULL REFERENCES bikes(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  start_datetime TIMESTAMPTZ NOT NULL,
  end_datetime TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_booking_holds_bike ON booking_holds(bike_id, expires_at);
CREATE INDEX IF NOT EXISTS idx_booking_holds_expires ON booking_holds(expires_at);
ALTER TABLE booking_holds ENABLE ROW LEVEL SECURITY;

-- 3) สร้าง hold แบบ atomic — ล็อกแถวรถก่อน เช็กว่าง "ครั้งสุดท้าย" แล้วค่อยจอง
--    กันคน 2 คน (หรือเว็บ + พนักงาน) คว้าคันเดียวจังหวะเดียว: คนแรกได้ คนที่สองได้ BIKE_TAKEN
--    เช็กทุกแหล่งที่ทำให้รถไม่ว่าง เหมือน getBusyBikeIds ในแอป แต่เจาะจงคันนี้
CREATE OR REPLACE FUNCTION create_booking_hold(
  p_bike_id UUID,
  p_from TIMESTAMPTZ,
  p_to TIMESTAMPTZ,
  p_ttl_minutes INT DEFAULT 10
) RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  v_branch UUID;
  v_status TEXT;
  v_buffer INTERVAL := INTERVAL '3 hours';   -- ตรงกับ BUFFER_MS (เว้นเตรียมรถก่อนรับ/หลังคืน)
  v_now TIMESTAMPTZ := now();
  v_expires TIMESTAMPTZ;
  v_hold UUID;
BEGIN
  -- ล็อกแถวรถ → บังคับให้คำขอของคันเดียวกันต่อคิวทีละราย (หัวใจของการกัน race)
  SELECT branch_id, status INTO v_branch, v_status FROM bikes WHERE id = p_bike_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'BIKE_NOT_FOUND'); END IF;
  IF v_status IN ('repair','maintenance','locked','retired','inactive') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'BIKE_UNAVAILABLE');
  END IF;

  IF EXISTS (
    -- สัญญารายวันเปิดอยู่: เกินกำหนดยังไม่คืน หรือช่วงเวลาทับ (รวม buffer)
    SELECT 1 FROM rentals r WHERE r.bike_id = p_bike_id AND r.status IN ('active','extended')
      AND (r.expected_end_datetime <= v_now
           OR (r.start_datetime < p_to + v_buffer AND r.expected_end_datetime > p_from - v_buffer))
  ) OR EXISTS (
    -- รายเดือนเปิดอยู่ = ไม่ว่างเสมอ
    SELECT 1 FROM monthly_rentals m WHERE m.bike_id = p_bike_id AND m.status = 'active'
  ) OR EXISTS (
    -- คิวจองที่เจาะจงคันนี้แล้ว ช่วงเวลาทับ
    SELECT 1 FROM bookings b WHERE b.bike_id = p_bike_id AND b.status = 'confirmed'
      AND b.start_datetime < p_to + v_buffer AND b.end_datetime > p_from - v_buffer
  ) OR EXISTS (
    -- พนักงานกำลังทำสัญญาคันนี้ (งานค้าง นิ่ง < 10 นาที)
    SELECT 1 FROM contract_drafts d WHERE d.bike_id = p_bike_id
      AND d.last_active_at > v_now - INTERVAL '10 minutes'
  ) OR EXISTS (
    -- มีคน hold คันนี้ช่วงทับกันอยู่ (ยังไม่หมดอายุ)
    SELECT 1 FROM booking_holds h WHERE h.bike_id = p_bike_id AND h.expires_at > v_now
      AND h.start_datetime < p_to + v_buffer AND h.end_datetime > p_from - v_buffer
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'BIKE_TAKEN');
  END IF;

  v_expires := v_now + make_interval(mins => GREATEST(1, p_ttl_minutes));
  INSERT INTO booking_holds (bike_id, branch_id, start_datetime, end_datetime, expires_at)
  VALUES (p_bike_id, v_branch, p_from, p_to, v_expires)
  RETURNING id INTO v_hold;

  RETURN jsonb_build_object('ok', true, 'hold_id', v_hold, 'expires_at', v_expires);
END;
$$;
