-- จองออนไลน์ Kuma เฟส 2.5: รับ-ส่งรถถึงที่ (delivery) แบบปักหมุด + จำกัดรัศมีบริการต่อสาขา
-- ต่อยอดของเดิม: ใช้ bookings.delivery_type='offsite' + delivery_address (คิวส่งรถโชว์อยู่แล้ว)
-- ค่าส่งเก็บหน้างาน (ไม่แตะ QR/SlipOK) — เว็บแค่โชว์ + เก็บพิกัดไว้ให้พนักงานกดนำทาง
-- รันหลัง supabase-migration-online-booking-model.sql

-- 1) ตั้งค่า delivery ต่อสาขา (per-branch ไม่ hardcode)
ALTER TABLE branch_settings ADD COLUMN IF NOT EXISTS delivery_enabled    BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE branch_settings ADD COLUMN IF NOT EXISTS delivery_fee        NUMERIC;              -- ค่าบริการส่ง (เก็บหน้างาน)
ALTER TABLE branch_settings ADD COLUMN IF NOT EXISTS delivery_radius_km  NUMERIC;              -- รัศมีบริการสูงสุด (กม.)
ALTER TABLE branch_settings ADD COLUMN IF NOT EXISTS shop_lat            DOUBLE PRECISION;     -- พิกัดร้าน (จุดวัดระยะ)
ALTER TABLE branch_settings ADD COLUMN IF NOT EXISTS shop_lng            DOUBLE PRECISION;

-- 2) เปิด + ตั้งค่าสาขาบางแสน (พิกัดจาก Google Business ของร้าน)
UPDATE branch_settings SET
  delivery_enabled   = true,
  delivery_fee       = 70,
  delivery_radius_km = 5,
  shop_lat           = 13.2864882,
  shop_lng           = 100.9245668
WHERE web_slug = 'bangsaen';

-- 3) convert RPC รองรับ delivery: อ่าน payload->'delivery' → ลง delivery_type/delivery_address
--    (type='offsite' = ส่งถึงที่, อื่นๆ = รับที่ร้าน 'shop'); ค่าส่ง/พิกัดเก็บใน web_payload อยู่แล้ว
CREATE OR REPLACE FUNCTION convert_hold_to_model_booking(
  p_ref TEXT,
  p_trans_ref TEXT,
  p_fee NUMERIC
) RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  v_hold booking_holds%ROWTYPE;
  v_now TIMESTAMPTZ := now();
  v_existing UUID;
  v_booking_id UUID;
  v_payload JSONB;
  v_cust JSONB;
  v_quote JSONB;
  v_bike JSONB;
  v_delivery JSONB;
  v_deliv_type TEXT;
  v_deliv_addr TEXT;
  v_svc TEXT;
  v_brand TEXT;
  v_model TEXT;
  v_total_days INT;
  v_daily NUMERIC;
  v_total NUMERIC;
  v_notes TEXT;
BEGIN
  -- แปลงไปแล้วหรือยัง (ยิงซ้ำ/double submit) — คืนใบเดิม ไม่สร้างซ้ำ
  SELECT id INTO v_existing FROM bookings WHERE booking_ref = p_ref AND source = 'web' LIMIT 1;
  IF v_existing IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'already', true, 'booking_id', v_existing);
  END IF;

  -- ล็อกแถว hold (ไม่กรองหมดอายุ — สลิปจ่ายแล้ว เผื่อแนบช้าเลยเวลานิดหน่อยยังให้ได้ ถ้าไม่โดนแปลงไปแล้ว)
  SELECT * INTO v_hold FROM booking_holds WHERE ref = p_ref FOR UPDATE;
  IF NOT FOUND THEN
    -- อาจถูกแปลงโดยคำขอคู่ขนานที่เพิ่ง commit ไป — เช็กซ้ำอีกที
    SELECT id INTO v_existing FROM bookings WHERE booking_ref = p_ref AND source = 'web' LIMIT 1;
    IF v_existing IS NOT NULL THEN
      RETURN jsonb_build_object('ok', true, 'already', true, 'booking_id', v_existing);
    END IF;
    RETURN jsonb_build_object('ok', false, 'error', 'HOLD_GONE');
  END IF;

  v_payload := COALESCE(v_hold.payload, '{}'::jsonb);
  v_cust := COALESCE(v_payload->'customer', '{}'::jsonb);
  v_quote := v_payload->'quote';
  v_bike := v_payload->'bike';
  v_delivery := v_payload->'delivery';
  v_brand := NULLIF(v_bike->>'brand','');
  v_model := NULLIF(v_bike->>'model','');

  -- ปลอดภัย: ถ้า payload ไม่มีรุ่น (ไม่ควรเกิดกับ flow ใหม่) ดึงจากคันที่ hold ไว้
  IF v_brand IS NULL OR v_model IS NULL THEN
    SELECT brand, model INTO v_brand, v_model FROM bikes WHERE id = v_hold.bike_id;
  END IF;

  -- จำนวนวัน/ราคา: ใช้ quote ที่โชว์ลูกค้า ถ้าไม่มีคำนวณจากช่วงเวลา (ปัดขึ้น)
  v_total_days := CEIL(EXTRACT(EPOCH FROM (v_hold.end_datetime - v_hold.start_datetime)) / 86400.0)::INT;
  IF v_total_days < 1 THEN v_total_days := 1; END IF;

  IF v_quote IS NOT NULL AND NULLIF(v_quote->>'total_amount','') IS NOT NULL THEN
    v_daily := NULLIF(v_quote->>'daily_rate','')::NUMERIC;
    v_total_days := COALESCE(NULLIF(v_quote->>'total_days','')::INT, v_total_days);
    v_total := NULLIF(v_quote->>'total_amount','')::NUMERIC;
  ELSE
    SELECT daily_rate INTO v_daily FROM bikes WHERE id = v_hold.bike_id;
    v_total := COALESCE(v_daily, 0) * v_total_days;
  END IF;

  -- วิธีรับรถ: offsite = ส่งถึงที่ (เก็บชื่อสถานที่ลง delivery_address ให้คิวส่งรถโชว์)
  IF v_delivery IS NOT NULL AND v_delivery->>'type' = 'offsite' THEN
    v_deliv_type := 'offsite';
    v_deliv_addr := NULLIF(v_delivery->>'place_name','');
  ELSE
    v_deliv_type := 'shop';
    v_deliv_addr := NULL;
  END IF;

  v_notes := '🌐 จองออนไลน์ผ่านเว็บ (ระบุรุ่น — กำหนดคันตอนส่งรถ)';
  IF v_deliv_type = 'offsite' THEN
    -- สรุปบริการที่เลือก: ส่งรถถึงที่ / มารับรถคืน / ทั้งคู่
    v_svc := '';
    IF (v_delivery->>'dropoff') = 'true' THEN v_svc := 'ส่งรถถึงที่'; END IF;
    IF (v_delivery->>'pickup') = 'true' THEN
      v_svc := CASE WHEN v_svc = '' THEN 'มารับรถคืนถึงที่' ELSE v_svc || ' + มารับรถคืน' END;
    END IF;
    IF v_svc = '' THEN v_svc := 'รับ-ส่งถึงที่'; END IF;
    v_notes := v_notes || ' — 🛵 ' || v_svc ||
      CASE WHEN v_deliv_addr IS NOT NULL THEN ' (' || v_deliv_addr || ')' ELSE '' END ||
      CASE WHEN NULLIF(v_delivery->>'fee','') IS NOT NULL THEN ' ค่าบริการ ' || (v_delivery->>'fee') || ' บาท (เก็บหน้างาน)' ELSE '' END;
  END IF;
  IF NULLIF(v_cust->>'province','') IS NOT NULL THEN v_notes := v_notes || ' — จังหวัด ' || (v_cust->>'province'); END IF;
  IF NULLIF(v_cust->>'email','') IS NOT NULL THEN v_notes := v_notes || ' — อีเมล ' || (v_cust->>'email'); END IF;
  IF NULLIF(v_cust->>'note','') IS NOT NULL THEN v_notes := v_notes || ' — หมายเหตุ: ' || (v_cust->>'note'); END IF;

  -- ใบจองระดับรุ่น: bike_id = NULL + requested_brand/model (เหมือนพนักงานจองรุ่น) → assign คันหน้างาน
  INSERT INTO bookings (
    branch_id, bike_id, requested_brand, requested_model, requested_daily_rate, staff_id,
    customer_name, customer_phone,
    start_datetime, end_datetime,
    total_days, daily_rate, total_amount, discount,
    source, notes, status, booking_ref, delivery_type, delivery_address,
    web_payload, booking_fee_paid, slip_trans_ref, slip_paid_at, line_user_id
  ) VALUES (
    v_hold.branch_id, NULL, v_brand, v_model, v_daily, NULL,
    v_cust->>'name', v_cust->>'phone',
    v_hold.start_datetime, v_hold.end_datetime,
    v_total_days, v_daily, v_total, 0,
    'web', v_notes, 'confirmed', p_ref, v_deliv_type, v_deliv_addr,
    v_payload, p_fee, p_trans_ref, v_now, v_hold.line_user_id
  ) RETURNING id INTO v_booking_id;

  DELETE FROM booking_holds WHERE id = v_hold.id;

  RETURN jsonb_build_object('ok', true, 'booking_id', v_booking_id, 'ref', p_ref);
END;
$$;
