// ── สัญญาเช่ารถมอเตอร์ไซค์ (ฮาร์ดโค้ดสำหรับสาขาบางแสน) ──
// เรียบเรียงจากไฟล์สัญญาต้นฉบับของร้าน รักษาถ้อยคำเดิมทุกข้อ
// ใช้แสดงใน modal "อ่านเงื่อนไข & สัญญาเช่า" (scroll-to-accept) ก่อนยืนยันจอง
// version นี้ถูกบันทึกเป็นหลักฐานการยอมรับใน web_payload.terms

export const CONTRACT_VERSION = 'bangsaen-contract-2026-12'

export type ContractSection = { no: number; head: string; th: string[]; en: string }

export const RENTAL_CONTRACT: {
  titleTh: string
  titleEn: string
  branch: string
  intro: string
  emergency: string
  sections: ContractSection[]
  remarks: string[]
  ackTh: string
  ackEn: string
  hours: string
} = {
  titleTh: 'สัญญาเช่ารถมอเตอร์ไซค์',
  titleEn: 'HIRING AGREEMENT — MOTOR BIKE',
  branch: 'คุมะ สาขาบางแสน',
  intro: 'สัญญาฉบับนี้ทำขึ้นระหว่าง นางสาวปิ่นปินัทธ์ ทองใบ ในฐานะ “ผู้ให้เช่า” กับผู้เช่าตามรายละเอียดการจองนี้ โดยผู้เช่ายอมรับเงื่อนไขทั้งหมดดังต่อไปนี้',
  emergency: '087-447-7111',
  sections: [
    {
      no: 1,
      head: 'ขอบเขตพื้นที่ และเวลาให้บริการช่วยเหลือฉุกเฉินนอกสถานที่ / Radius Limit & Roadside Support',
      th: [
        'การซัพพอร์ตช่วยเหลือเมื่อรถเสีย: ร้านมีบริการออกไปดูแลรถเสียนอกสถานที่เฉพาะช่วงเวลา 08.00 – 21.00 น. เท่านั้น (กรณีอุบัติเหตุฉุกเฉินร้ายแรงนอกเหนือเวลาดังกล่าว ติดต่อเบอร์พิเศษ 087-447-7111)',
        'ข้อจำกัดพื้นที่: ห้ามนำรถไปใช้งานนอกรัศมี 15 กิโลเมตรจากร้านโดยเด็ดขาด หากฝ่าฝืนจนเกิดปัญหารถเสียหรืออุบัติเหตุ ร้านจะไม่ส่งพนักงานไปดูแลทุกกรณี ผู้เช่าต้องรับผิดชอบค่ายกกลับร้านหรือดูแลซ่อมแซมเองทั้งหมด',
        'นโยบายการคืนรถล่าช้า (เลท): คิดค่าปรับชั่วโมงละ 50 บาท และผู้เช่าต้องนำรถกลับมาส่งคืนภายใน “เวลาเปิดทำการของหน้าร้านปกติ” (09.00 – 20.00 น.) เท่านั้น ห้ามนำมาคืนนอกเวลาเปิดร้านเด็ดขาด',
      ],
      en: 'Boundary Limit: Do not drive beyond a 15 km radius; renter covers all towing costs if an issue occurs outside this limit. Late Returns: Subject to a 50 Baht/hour fine, and the vehicle must be returned during standard shop hours (09:00 AM – 08:00 PM) only. After-hours returns are strictly prohibited.',
    },
    {
      no: 2,
      head: 'สถานะของประกันภัยและ พ.ร.บ. (รถไม่มีประกัน) / Insurance Status (No Commercial Insurance)',
      th: [
        'ผู้เช่ารับทราบและยอมรับว่า รถเช่าคันนี้ไม่มีประกันภัยภาคสมัครใจ (ไม่มีประกันชั้น 1, 2 หรือ 3) มีเพียงความคุ้มครองจาก พ.ร.บ. ภาคบังคับตามกฎหมายกำหนดเท่านั้น ซึ่งคุ้มครองเฉพาะค่ารักษาพยาบาลเบื้องต้นเมื่อเกิดอุบัติเหตุ ไม่คุ้มครองค่าซ่อมแซมตัวรถ',
      ],
      en: 'The renter acknowledges that this vehicle has NO voluntary commercial insurance. It is covered ONLY by the Compulsory Motor Insurance (Por.Ror.Bor.) under Thai law, which covers basic medical expenses for injuries only and does NOT cover any vehicle repairs.',
    },
    {
      no: 3,
      head: 'ความรับผิดชอบต่ออุบัติเหตุ ความเสียหาย และสภาพรถ / Liability for Accident, Damage & Bike Condition',
      th: [
        'ผู้เช่าได้ตรวจสอบและยอมรับว่ารถเช่ามีสภาพสมบูรณ์และระบบความปลอดภัยพร้อมใช้งานอย่างปกติทุกประการก่อนรับรถ หากระหว่างการเช่ารถเกิดอาการขัดข้อง ผู้เช่าต้องหยุดใช้งานและแจ้งร้านทันที ห้ามฝืนขับขี่ต่อแล้วนำมาอ้างเป็นเหตุแห่งอุบัติเหตุโดยเด็ดขาด ในกรณีเกิดอุบัติเหตุ ชำรุด บุบ รอยขีดข่วน หรือรถสูญหาย/ถูกโจรกรรม ผู้เช่าตกลงรับผิดชอบชดใช้ค่าใช้จ่ายและค่าเสียหายทั้งหมดให้แก่ผู้ให้เช่าและคู่กรณีภายนอกแต่เพียงผู้เดียว',
      ],
      en: 'The renter has inspected and accepts that the vehicle is in perfect condition with all safety mechanics working properly before departure. If any defect arises, the renter must stop riding and notify the shop immediately. Continuing to ride a defective bike and blaming it for an accident is strictly prohibited. The renter bears sole financial liability for all accidents, damages, scratches, or vehicle loss under all circumstances.',
    },
    {
      no: 4,
      head: 'นโยบายน้ำมันเชื้อเพลิง (ต้องเติมแก๊สโซฮอล์ 95 เท่านั้น) / Fuel Policy (Gasohol 95 Only)',
      th: [
        'ทางร้านส่งมอบรถพร้อมน้ำมันเต็มถัง ในวันคืนรถผู้เช่าต้องเติมน้ำมันกลับคืนให้เต็มถังเช่นเดียวกัน โดยผู้เช่าต้องชำระเติมเฉพาะน้ำมันแก๊สโซฮอล์ 95 เท่านั้น หากเติมน้ำมันผิดประเภทจนเกิดความเสียหายต่อเครื่องยนต์ หรือไม่เติมกลับคืนให้เต็มถัง ผู้เช่าจะต้องชดเชยค่าเสียหายและค่าปรับตามที่ร้านกำหนด',
      ],
      en: 'The vehicle is delivered with a full tank. Upon return, the renter must return it with a full tank. The renter MUST refill with GASOHOL 95 ONLY. If the wrong fuel type is filled or the tank is not full, the renter shall be liable for all repair costs and penalties.',
    },
    {
      no: 5,
      head: 'การต่ออายุสัญญาเช่า / Contract Extension',
      th: [
        'หากสิ้นสุดกำหนดเวลาตามสัญญา แต่ผู้เช่ามีการโอนเงินชำระค่าเช่าต่อเวลาและทางร้านได้รับยอดแล้ว ให้ถือว่าสัญญารวมถึงเงื่อนไขความรับผิดชอบฉบับนี้ยังมีผลผูกพันและบังคับใช้ต่อไปทุกประการตลอดระยะเวลาที่ต่ออายุนั้น ทั้งนี้ ในวันสิ้นสุดการต่อเวลา ผู้เช่าต้องนำรถกลับคืนร้านภายในเวลาทำการเปิดร้านปกติเท่านั้น',
      ],
      en: 'If the contract period expires but an extension payment is made via bank transfer and accepted by the shop, this agreement remains fully effective and binding under the same terms. Upon final extension expiration, the vehicle must be returned within standard shop operating hours only.',
    },
    {
      no: 6,
      head: 'ข้อห้ามเช่าช่วง และอุปกรณ์สูญหาย / Prohibitions & Loss Fees',
      th: [
        'ไม่อนุญาตให้เช่าช่วง และไม่อนุญาตให้นำรถไปใช้ทำงานทุกประเภท (เช่น วิ่งไรเดอร์ ส่งอาหาร ส่งสินค้า) ให้ใช้เพื่อการท่องเที่ยวส่วนบุคคลเท่านั้น หากทำอุปกรณ์ชำรุด/สูญหาย ผู้เช่าตกลงจ่ายค่าปรับดังนี้: กุญแจธรรมดา 500 บาท / รีโมท 2,000 บาท / หมวกกันน็อค ใบละ 250 บาท',
      ],
      en: 'Subleasing and commercial/delivery use (e.g. food delivery, rider) are strictly prohibited. The bike is for leisure only. Equipment loss fines: Standard key 500B / Remote key 2,000B / Helmet 250B per piece.',
    },
    {
      no: 7,
      head: 'เงื่อนไขราคาและการคืนรถก่อนกำหนด / Rates & Early Return Policy',
      th: [
        'ราคารายสัปดาห์/รายเดือนเป็นราคาเหมาจ่ายพิเศษ ต้องชำระเต็มจำนวนในครั้งเดียว (ไม่สามารถสะสมยอดจากรายวันได้) หากคืนรถก่อนกำหนด จะปรับมาคิดเงินตาม “ราคารายวันปกติของรถรุ่นนั้นๆ” ตามจริง และคืนส่วนที่เหลือ (ถ้ามี) ทั้งนี้ หากคำนวณแล้วไม่มีเงินคืน การใช้รถจนครบสัญญาจะคุ้มค่าที่สุด',
      ],
      en: 'Weekly/monthly rates are special packages and must be paid upfront in a single transaction (cannot be accumulated from daily rentals). If returned early, the fee will be recalculated based on the standard daily rate of that model for actual days used, and the balance refunded (if any). If no refund applies, keeping the vehicle for the full period is more cost-effective.',
    },
    {
      no: 8,
      head: 'การบำรุงรักษาและนโยบายเรื่องยาง / Vehicle Maintenance & Tire Policy',
      th: [
        'ร้านดูแลปัญหาเครื่องยนต์ให้ทั้งหมด หากเกิดปัญหาผู้เช่าต้องแจ้งพนักงานและนำรถเข้ามาตรวจสอบทันที รวมถึงต้องเข้าเช็กระยะตามรอบแจ้ง หากผิดนัดเกิน 3 วันหรือขับเกินระยะ ผู้เช่าต้องรับผิดชอบค่าเสียหายทั้งหมด',
        '[นโยบายเรื่องยาง] ร้านรับผิดชอบหากยางแบน/เสียหายจากสภาพเก่า ดอกยางหมด หรือเสื่อมสภาพตามอายุ (เปลี่ยนฟรี) แต่ผู้เช่ารับผิดชอบหากยางรั่ว/แบนจากการโดนสิ่งของทิ่มแทง หรือขี่ในพื้นที่ขรุขระจนเกิดบาดแผล (ในขณะที่ยางยังใหม่) ผู้เช่าต้องจ่ายค่าปะยางเอง หากปะไม่ได้ต้องรับผิดชอบค่าเปลี่ยนยางใหม่ทั้งหมด',
      ],
      en: 'Shop covers mechanical issues; renter must bring the bike for service on time (3-day max delay or mileage limit) or bear all repair costs. Tire policy: Shop covers natural wear / old-age flats (free replacement). Renter covers flats/punctures from nails, sharp objects, or rough terrain while the tire is still good; renter pays for repairs/replacement.',
    },
  ],
  remarks: [
    'ห้ามขับขี่รถลงบนผืนหาดทรายโดยเด็ดขาด / ห้ามดื่มแอลกอฮอล์ขณะขับขี่ — DO NOT ride on the beach sand. / DO NOT drink and drive.',
    'ผู้เช่าต้องปฏิบัติตามกฎจราจรอย่างเคร่งครัด หากมีใบสั่งจราจรหรือค่าปรับย้อนหลังในระหว่างช่วงเวลาเช่า ผู้เช่าต้องเป็นผู้รับผิดชอบค่าปรับนั้นทั้งหมด — Renter must strictly obey traffic laws and is fully responsible for all traffic tickets or retroactive fines incurred during the rental period.',
  ],
  ackTh: 'ข้าพเจ้าได้ตรวจสอบสภาพรถเช่าและระบบความปลอดภัยจนเป็นที่พอใจแล้ว และยอมรับเงื่อนไขข้อตกลงในสัญญานี้อย่างชัดเจนทุกประการ (รวมทั้งการจำกัดระยะ 15 กม. การรับผิดชอบต่ออุบัติเหตุ นโยบายคืนรถก่อนกำหนด และเรื่องยาง)',
  ackEn: 'I have inspected the vehicle, confirmed its safety mechanics, and agreed to all terms in this contract.',
  hours: '09.00 – 20.00 น.',
}
