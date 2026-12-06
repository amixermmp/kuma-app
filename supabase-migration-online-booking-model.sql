-- จองออนไลน์ Kuma เฟส 2.3: จอง "ระดับรุ่น" (ลูกค้าเลือกรุ่น ไม่เจาะจงคัน — พนักงานกำหนดคันจริงตอนส่งรถ)
-- ตอน hold ยังล็อก "คัน" ชั่วคราวด้วยแกนเดิม (atomic) แต่ตอนแปลงเป็นใบจอง → ลงเป็น "ระดับรุ่น" (bike_id = NULL
-- + requested_brand/model) ให้ไหลเข้าคิวเดียวกับใบจองรุ่นของพนักงาน (หน้า assign คัน + คิวมีปัญหา)
-- เหตุผล: คันที่แอบล็อก 10 นาทีถ้าเสีย/ไม่ว่าง ก็ไม่กระทบใบจอง (ใบจองไม่ผูกคันนั้น) + ทั้งร้านใช้ตรรกะเดียวกัน
-- รันหลัง supabase-migration-online-booking-slip.sql — ไม่แตะ schema เดิม (อ่านรุ่น/ราคาจาก hold.payload ที่มีอยู่แล้ว)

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

  v_notes := '🌐 จองออนไลน์ผ่านเว็บ (ระบุรุ่น — กำหนดคันตอนส่งรถ)';
  IF NULLIF(v_cust->>'province','') IS NOT NULL THEN v_notes := v_notes || ' — จังหวัด ' || (v_cust->>'province'); END IF;
  IF NULLIF(v_cust->>'email','') IS NOT NULL THEN v_notes := v_notes || ' — อีเมล ' || (v_cust->>'email'); END IF;
  IF NULLIF(v_cust->>'note','') IS NOT NULL THEN v_notes := v_notes || ' — หมายเหตุ: ' || (v_cust->>'note'); END IF;

  -- ใบจองระดับรุ่น: bike_id = NULL + requested_brand/model (เหมือนพนักงานจองรุ่น) → assign คันหน้างาน
  INSERT INTO bookings (
    branch_id, bike_id, requested_brand, requested_model, requested_daily_rate, staff_id,
    customer_name, customer_phone,
    start_datetime, end_datetime,
    total_days, daily_rate, total_amount, discount,
    source, notes, status, booking_ref, delivery_type,
    web_payload, booking_fee_paid, slip_trans_ref, slip_paid_at, line_user_id
  ) VALUES (
    v_hold.branch_id, NULL, v_brand, v_model, v_daily, NULL,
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
