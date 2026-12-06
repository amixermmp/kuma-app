-- จองออนไลน์ Kuma เฟส 2.1: ให้ hold เก็บ "ร่างใบจอง" ก่อนจ่ายเงิน (ลูกค้า+เอกสาร+เลขจอง) + ค่าจองต่อสาขา
-- รันหลัง supabase-migration-online-booking-holds.sql

-- ค่าจองต่อสาขา (บางแสน = 49) — ตั้งได้ ไม่ hardcode
ALTER TABLE branch_settings ADD COLUMN IF NOT EXISTS web_booking_fee NUMERIC(10,2) NOT NULL DEFAULT 49;

-- hold เก็บข้อมูลลูกค้า/เอกสาร (payload jsonb) + เลขจอง (ref) + LINE id (ถ้าเปิดจาก LIFF)
ALTER TABLE booking_holds ADD COLUMN IF NOT EXISTS ref TEXT;
ALTER TABLE booking_holds ADD COLUMN IF NOT EXISTS payload JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE booking_holds ADD COLUMN IF NOT EXISTS line_user_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_booking_holds_ref ON booking_holds(ref) WHERE ref IS NOT NULL;

-- RPC เวอร์ชันใหม่: รับ ref/payload/line_user_id เพิ่ม (ยัง atomic เหมือนเดิม) — เก็บร่างใบจองพร้อมกับกักรถในช็อตเดียว
DROP FUNCTION IF EXISTS create_booking_hold(UUID, TIMESTAMPTZ, TIMESTAMPTZ, INT);
CREATE OR REPLACE FUNCTION create_booking_hold(
  p_bike_id UUID,
  p_from TIMESTAMPTZ,
  p_to TIMESTAMPTZ,
  p_ttl_minutes INT DEFAULT 10,
  p_ref TEXT DEFAULT NULL,
  p_payload JSONB DEFAULT '{}'::jsonb,
  p_line_user_id TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  v_branch UUID;
  v_status TEXT;
  v_buffer INTERVAL := INTERVAL '3 hours';
  v_now TIMESTAMPTZ := now();
  v_expires TIMESTAMPTZ;
  v_hold UUID;
BEGIN
  SELECT branch_id, status INTO v_branch, v_status FROM bikes WHERE id = p_bike_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'BIKE_NOT_FOUND'); END IF;
  IF v_status IN ('repair','maintenance','locked','retired','inactive') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'BIKE_UNAVAILABLE');
  END IF;

  IF EXISTS (
    SELECT 1 FROM rentals r WHERE r.bike_id = p_bike_id AND r.status IN ('active','extended')
      AND (r.expected_end_datetime <= v_now
           OR (r.start_datetime < p_to + v_buffer AND r.expected_end_datetime > p_from - v_buffer))
  ) OR EXISTS (
    SELECT 1 FROM monthly_rentals m WHERE m.bike_id = p_bike_id AND m.status = 'active'
  ) OR EXISTS (
    SELECT 1 FROM bookings b WHERE b.bike_id = p_bike_id AND b.status = 'confirmed'
      AND b.start_datetime < p_to + v_buffer AND b.end_datetime > p_from - v_buffer
  ) OR EXISTS (
    SELECT 1 FROM contract_drafts d WHERE d.bike_id = p_bike_id
      AND d.last_active_at > v_now - INTERVAL '10 minutes'
  ) OR EXISTS (
    SELECT 1 FROM booking_holds h WHERE h.bike_id = p_bike_id AND h.expires_at > v_now
      AND h.start_datetime < p_to + v_buffer AND h.end_datetime > p_from - v_buffer
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'BIKE_TAKEN');
  END IF;

  v_expires := v_now + make_interval(mins => GREATEST(1, p_ttl_minutes));
  INSERT INTO booking_holds (bike_id, branch_id, start_datetime, end_datetime, expires_at, ref, payload, line_user_id)
  VALUES (p_bike_id, v_branch, p_from, p_to, v_expires, p_ref, COALESCE(p_payload, '{}'::jsonb), p_line_user_id)
  RETURNING id INTO v_hold;

  RETURN jsonb_build_object('ok', true, 'hold_id', v_hold, 'expires_at', v_expires, 'ref', p_ref);
END;
$$;
