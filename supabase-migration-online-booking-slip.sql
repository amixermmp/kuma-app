-- จองออนไลน์ Kuma เฟส 2.1b: ตรวจสลิป (SlipOK) ผ่านแล้ว → แปลง hold เป็นใบจองจริง (atomic)
-- รันหลัง supabase-migration-online-booking-draft.sql

-- ใบจองที่มาจากเว็บเก็บหลักฐานค่าจอง + ร่างข้อมูลลูกค้า + LINE id (ถ้าเปิดจาก LIFF)
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS web_payload JSONB;              -- ลูกค้า+เอกสาร+quote ที่เก็บตอนกดยืนยันจอง
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS booking_fee_paid NUMERIC(10,2); -- ค่าจองที่จ่ายมาแล้ว (49) — จ่ายล่วงหน้าของค่าเช่า หักตอนทำสัญญา
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS slip_trans_ref TEXT;           -- เลขอ้างอิงสลิปจาก SlipOK (กันสลิปซ้ำฝั่งเราอีกชั้น)
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS slip_paid_at TIMESTAMPTZ;      -- เวลายืนยันสลิปสำเร็จ (= วันที่รับรู้รายได้ค่าจอง)
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS line_user_id TEXT;

-- จองออนไลน์ไม่มีพนักงานเป็นคนบันทึก (ปล่อย staff_id ว่างได้) — no-op ถ้าว่างได้อยู่แล้ว
ALTER TABLE bookings ALTER COLUMN staff_id DROP NOT NULL;

-- สลิปหนึ่งใบ = ใบจองได้ใบเดียว (กันนำสลิปเดิมมาใช้ซ้ำ)
CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_slip_trans_ref ON bookings(slip_trans_ref) WHERE slip_trans_ref IS NOT NULL;

-- แปลง hold → ใบจอง ในทรานแซกชันเดียว (atomic):
--   ล็อกแถว hold + แถวรถ → เช็กว่ารถยังว่างจริง (เผื่อ hold หมดอายุไปแล้วมีคนแย่ง) → insert ใบจอง → ลบ hold
--   idempotent: ถ้า ref นี้ถูกแปลงไปแล้ว (ยิงซ้ำ/double submit) คืนใบจองเดิม ไม่สร้างซ้ำ
CREATE OR REPLACE FUNCTION convert_hold_to_booking(
  p_ref TEXT,
  p_trans_ref TEXT,
  p_fee NUMERIC
) RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  v_hold booking_holds%ROWTYPE;
  v_buffer INTERVAL := INTERVAL '3 hours';
  v_now TIMESTAMPTZ := now();
  v_bike_status TEXT;
  v_bike_daily NUMERIC;
  v_existing UUID;
  v_booking_id UUID;
  v_payload JSONB;
  v_cust JSONB;
  v_quote JSONB;
  v_total_days INT;
  v_daily NUMERIC;
  v_total NUMERIC;
  v_notes TEXT;
BEGIN
  -- แปลงไปแล้วหรือยัง (ยิงซ้ำ) — คืนใบเดิม
  SELECT id INTO v_existing FROM bookings WHERE booking_ref = p_ref AND source = 'web' LIMIT 1;
  IF v_existing IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'already', true, 'booking_id', v_existing);
  END IF;

  -- ล็อกแถว hold
  SELECT * INTO v_hold FROM booking_holds WHERE ref = p_ref FOR UPDATE;
  IF NOT FOUND THEN
    -- อาจถูกแปลงโดยคำขอคู่ขนานที่เพิ่ง commit ไป — เช็กซ้ำอีกที
    SELECT id INTO v_existing FROM bookings WHERE booking_ref = p_ref AND source = 'web' LIMIT 1;
    IF v_existing IS NOT NULL THEN
      RETURN jsonb_build_object('ok', true, 'already', true, 'booking_id', v_existing);
    END IF;
    RETURN jsonb_build_object('ok', false, 'error', 'HOLD_GONE');
  END IF;

  -- ล็อกแถวรถ + เช็กว่ายังว่างจริง (กันเคส hold หมดอายุแล้วคันถูกคนอื่นคว้าไป)
  SELECT status, daily_rate INTO v_bike_status, v_bike_daily FROM bikes WHERE id = v_hold.bike_id FOR UPDATE;
  IF v_bike_status IN ('repair','maintenance','locked','retired','inactive') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'BIKE_TAKEN');
  END IF;

  IF EXISTS (
    SELECT 1 FROM rentals r WHERE r.bike_id = v_hold.bike_id AND r.status IN ('active','extended')
      AND (r.expected_end_datetime <= v_now
           OR (r.start_datetime < v_hold.end_datetime + v_buffer AND r.expected_end_datetime > v_hold.start_datetime - v_buffer))
  ) OR EXISTS (
    SELECT 1 FROM monthly_rentals m WHERE m.bike_id = v_hold.bike_id AND m.status = 'active'
  ) OR EXISTS (
    SELECT 1 FROM bookings b WHERE b.bike_id = v_hold.bike_id AND b.status = 'confirmed'
      AND b.start_datetime < v_hold.end_datetime + v_buffer AND b.end_datetime > v_hold.start_datetime - v_buffer
  ) OR EXISTS (
    SELECT 1 FROM booking_holds h WHERE h.bike_id = v_hold.bike_id AND h.id <> v_hold.id AND h.expires_at > v_now
      AND h.start_datetime < v_hold.end_datetime + v_buffer AND h.end_datetime > v_hold.start_datetime - v_buffer
  ) THEN
    -- คันนี้ถูกคว้าไปแล้ว — ไม่สร้างใบจอง (ลูกค้าจ่ายค่าจองมาแล้ว เจ้าของต้องคืนเงินให้ / ติดต่อกลับ)
    RETURN jsonb_build_object('ok', false, 'error', 'BIKE_TAKEN');
  END IF;

  v_payload := COALESCE(v_hold.payload, '{}'::jsonb);
  v_cust := COALESCE(v_payload->'customer', '{}'::jsonb);
  v_quote := v_payload->'quote';

  -- จำนวนวัน: ใช้ quote ที่โชว์ลูกค้า ถ้าไม่มีคำนวณจากช่วงเวลา (ปัดขึ้น)
  v_total_days := CEIL(EXTRACT(EPOCH FROM (v_hold.end_datetime - v_hold.start_datetime)) / 86400.0)::INT;
  IF v_total_days < 1 THEN v_total_days := 1; END IF;

  IF v_quote IS NOT NULL AND NULLIF(v_quote->>'total_amount','') IS NOT NULL THEN
    v_daily := NULLIF(v_quote->>'daily_rate','')::NUMERIC;
    v_total_days := COALESCE(NULLIF(v_quote->>'total_days','')::INT, v_total_days);
    v_total := NULLIF(v_quote->>'total_amount','')::NUMERIC;
  ELSE
    v_daily := v_bike_daily;
    v_total := COALESCE(v_bike_daily, 0) * v_total_days;
  END IF;

  v_notes := '🌐 จองออนไลน์ผ่านเว็บ';
  IF NULLIF(v_cust->>'province','') IS NOT NULL THEN v_notes := v_notes || ' — จังหวัด ' || (v_cust->>'province'); END IF;
  IF NULLIF(v_cust->>'email','') IS NOT NULL THEN v_notes := v_notes || ' — อีเมล ' || (v_cust->>'email'); END IF;
  IF NULLIF(v_cust->>'note','') IS NOT NULL THEN v_notes := v_notes || ' — หมายเหตุ: ' || (v_cust->>'note'); END IF;

  INSERT INTO bookings (
    branch_id, bike_id, staff_id,
    customer_name, customer_phone,
    start_datetime, end_datetime,
    total_days, daily_rate, total_amount, discount,
    source, notes, status, booking_ref, delivery_type,
    web_payload, booking_fee_paid, slip_trans_ref, slip_paid_at, line_user_id
  ) VALUES (
    v_hold.branch_id, v_hold.bike_id, NULL,
    v_cust->>'name', v_cust->>'phone',
    v_hold.start_datetime, v_hold.end_datetime,
    v_total_days, v_daily, v_total, 0,
    'web', v_notes, 'confirmed', p_ref, 'shop',
    v_payload, p_fee, p_trans_ref, v_now, v_hold.line_user_id
  ) RETURNING id INTO v_booking_id;

  DELETE FROM booking_holds WHERE id = v_hold.id;

  RETURN jsonb_build_object('ok', true, 'booking_id', v_booking_id, 'ref', p_ref);
END;
$$;
