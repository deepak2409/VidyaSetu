-- VidyaSetu Idempotent Seed Data (002_seed.sql)
-- Safe to run repeatedly; deterministic UUIDs with ON CONFLICT DO NOTHING / DO UPDATE.
-- Password for all seeded staff and parent accounts: Password@123

-- ============================================================================
-- 1. SCHOOLS
-- ============================================================================
INSERT INTO schools (
  id, slug, name, short_name, tagline, board, affiliation_no, school_code,
  custom_domain, primary_color, secondary_color, logo_url,
  address, city, state, pincode, phone, email, principal_name, academic_year, subscription_plan
)
VALUES
  (
    '11111111-1111-4111-8111-111111111101',
    'stxavierjaipur',
    'St. Xavier''s Senior Secondary School, Jaipur',
    'St. Xavier''s Jaipur',
    'Nihil Ultra — Nothing Beyond',
    'CBSE',
    '1730001',
    '10401',
    'portal.stxavierjaipur.edu.in',
    '#1E40AF',
    '#0F172A',
    'https://cdn.vidyasetu.in/schools/stxavierjaipur/logo.png',
    'Bhagwan Das Road, C-Scheme',
    'Jaipur',
    'Rajasthan',
    '302001',
    '0141-2372336',
    'office@stxavierjaipur.edu.in',
    'Fr. Dr. Vincent D''Souza',
    '2026-27',
    'ENTERPRISE'
  ),
  (
    '11111111-1111-4111-8111-111111111102',
    'msbsjaipur',
    'Mahaveer Swami Balika Shiksha Sansthan, Jaipur',
    'MSBS Jaipur',
    'Empowering Future Leaders',
    'CBSE',
    '1730452',
    '10884',
    'portal.msbsjaipur.edu.in',
    '#047857',
    '#064E3B',
    'https://cdn.vidyasetu.in/schools/msbsjaipur/logo.png',
    'JLN Marg, Malviya Nagar',
    'Jaipur',
    'Rajasthan',
    '302017',
    '0141-2521900',
    'admin@msbsjaipur.edu.in',
    'Dr. Sunita Rathore',
    '2026-27',
    'GROWTH'
  )
ON CONFLICT (slug) DO UPDATE SET
  primary_color = EXCLUDED.primary_color,
  secondary_color = EXCLUDED.secondary_color,
  name = EXCLUDED.name,
  updated_at = NOW();

-- ============================================================================
-- 2. USERS (Staff 9829011100-9829011109 + Parent 9829012345)
-- Bcrypt hash (cost 10) for: Password@123
-- ============================================================================
INSERT INTO users (
  id, school_id, role, full_name, phone, email, password_hash, designation, is_active
)
VALUES
  -- Staff 9829011100 .. 9829011105 & 9829011109 (stxavierjaipur)
  (
    '22222222-2222-4222-8222-222222221100',
    '11111111-1111-4111-8111-111111111101',
    'SUPER_ADMIN',
    'Vikramaditya Rathore',
    '9829011100',
    'superadmin@vidyasetu.in',
    '$2a$10$2dSlUEiF5HRIdZHRTRYd/exAKnLWf3dpVPgD5DspNh6cdiwryBX2m',
    'Platform Super Administrator',
    TRUE
  ),
  (
    '22222222-2222-4222-8222-222222221101',
    '11111111-1111-4111-8111-111111111101',
    'SCHOOL_ADMIN',
    'Fr. Vincent D''Souza',
    '9829011101',
    'principal@stxavierjaipur.edu.in',
    '$2a$10$2dSlUEiF5HRIdZHRTRYd/exAKnLWf3dpVPgD5DspNh6cdiwryBX2m',
    'Principal',
    TRUE
  ),
  (
    '22222222-2222-4222-8222-222222221102',
    '11111111-1111-4111-8111-111111111101',
    'ACCOUNTANT',
    'Mahesh Khandelwal',
    '9829011102',
    'accounts@stxavierjaipur.edu.in',
    '$2a$10$2dSlUEiF5HRIdZHRTRYd/exAKnLWf3dpVPgD5DspNh6cdiwryBX2m',
    'Senior Accounts Officer',
    TRUE
  ),
  (
    '22222222-2222-4222-8222-222222221103',
    '11111111-1111-4111-8111-111111111101',
    'TEACHER',
    'Priya Joshi',
    '9829011103',
    'priya.joshi@stxavierjaipur.edu.in',
    '$2a$10$2dSlUEiF5HRIdZHRTRYd/exAKnLWf3dpVPgD5DspNh6cdiwryBX2m',
    'PRT Mathematics (Class 5-A)',
    TRUE
  ),
  (
    '22222222-2222-4222-8222-222222221104',
    '11111111-1111-4111-8111-111111111101',
    'TEACHER',
    'Nitin Agarwal',
    '9829011104',
    'nitin.agarwal@stxavierjaipur.edu.in',
    '$2a$10$2dSlUEiF5HRIdZHRTRYd/exAKnLWf3dpVPgD5DspNh6cdiwryBX2m',
    'TGT Science (Class 8-B)',
    TRUE
  ),
  (
    '22222222-2222-4222-8222-222222221105',
    '11111111-1111-4111-8111-111111111101',
    'DRIVER',
    'Rameshwar Meena',
    '9829011105',
    'driver.route04@stxavierjaipur.edu.in',
    '$2a$10$2dSlUEiF5HRIdZHRTRYd/exAKnLWf3dpVPgD5DspNh6cdiwryBX2m',
    'Senior Bus Driver (ROUTE-04)',
    TRUE
  ),
  -- Staff 9829011106 .. 9829011108 (msbsjaipur)
  (
    '22222222-2222-4222-8222-222222221106',
    '11111111-1111-4111-8111-111111111102',
    'SCHOOL_ADMIN',
    'Dr. Sunita Rathore',
    '9829011106',
    'principal@msbsjaipur.edu.in',
    '$2a$10$2dSlUEiF5HRIdZHRTRYd/exAKnLWf3dpVPgD5DspNh6cdiwryBX2m',
    'Principal',
    TRUE
  ),
  (
    '22222222-2222-4222-8222-222222221107',
    '11111111-1111-4111-8111-111111111102',
    'ACCOUNTANT',
    'Deepak Jain',
    '9829011107',
    'accounts@msbsjaipur.edu.in',
    '$2a$10$2dSlUEiF5HRIdZHRTRYd/exAKnLWf3dpVPgD5DspNh6cdiwryBX2m',
    'Accounts Manager',
    TRUE
  ),
  (
    '22222222-2222-4222-8222-222222221108',
    '11111111-1111-4111-8111-111111111102',
    'TEACHER',
    'Kavita Shekhawat',
    '9829011108',
    'kavita@msbsjaipur.edu.in',
    '$2a$10$2dSlUEiF5HRIdZHRTRYd/exAKnLWf3dpVPgD5DspNh6cdiwryBX2m',
    'PGT English',
    TRUE
  ),
  -- Vendor user 9829011109 (stxavierjaipur)
  (
    '22222222-2222-4222-8222-222222221109',
    '11111111-1111-4111-8111-111111111101',
    'VENDOR',
    'Suresh Gupta',
    '9829011109',
    'sales@jaipuruniforms.in',
    '$2a$10$2dSlUEiF5HRIdZHRTRYd/exAKnLWf3dpVPgD5DspNh6cdiwryBX2m',
    'Approved Marketplace Vendor',
    TRUE
  ),
  -- Parent 9829012345 (stxavierjaipur)
  (
    '22222222-2222-4222-8222-222222222345',
    '11111111-1111-4111-8111-111111111101',
    'PARENT',
    'Rajesh Sharma',
    '9829012345',
    'rajesh.sharma@example.com',
    '$2a$10$2dSlUEiF5HRIdZHRTRYd/exAKnLWf3dpVPgD5DspNh6cdiwryBX2m',
    'Parent',
    TRUE
  )
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- 3. CLASSES
-- ============================================================================
INSERT INTO classes (id, school_id, academic_year, grade, section, display_name, class_teacher_id, capacity)
VALUES
  (
    '33333333-3333-4333-8333-333333330051',
    '11111111-1111-4111-8111-111111111101',
    '2026-27',
    '5',
    'A',
    'Class 5-A',
    '22222222-2222-4222-8222-222222221103',
    40
  ),
  (
    '33333333-3333-4333-8333-333333330082',
    '11111111-1111-4111-8111-111111111101',
    '2026-27',
    '8',
    'B',
    'Class 8-B',
    '22222222-2222-4222-8222-222222221104',
    42
  ),
  (
    '33333333-3333-4333-8333-333333330251',
    '11111111-1111-4111-8111-111111111102',
    '2026-27',
    '6',
    'A',
    'Class 6-A',
    '22222222-2222-4222-8222-222222221108',
    38
  )
ON CONFLICT (school_id, academic_year, grade, section) DO NOTHING;

-- ============================================================================
-- 4. TRANSPORT ROUTE (ROUTE-04) & STOPS
-- ============================================================================
INSERT INTO transport_routes (
  id, school_id, route_code, route_name, vehicle_number, driver_user_id,
  attendant_name, attendant_phone, capacity, is_active
)
VALUES
  (
    '44444444-4444-4444-8444-444444440004',
    '11111111-1111-4111-8111-111111111101',
    'ROUTE-04',
    'Vaishali Nagar - Civil Lines - C-Scheme Express',
    'RJ-14-PB-4024',
    '22222222-2222-4222-8222-222222221105',
    'Mohan Singh',
    '9829099404',
    42,
    TRUE
  )
ON CONFLICT (school_id, route_code) DO NOTHING;

INSERT INTO transport_stops (
  id, school_id, route_id, stop_order, stop_name, latitude, longitude,
  pickup_time, drop_time, monthly_fee_paise
)
VALUES
  (
    '44444444-4444-4444-8444-444444440401',
    '11111111-1111-4111-8111-111111111101',
    '44444444-4444-4444-8444-444444440004',
    1,
    'Vaishali Nagar Amrapali Circle',
    26.911400,
    75.744500,
    '07:10:00',
    '14:25:00',
    180000
  ),
  (
    '44444444-4444-4444-8444-444444440402',
    '11111111-1111-4111-8111-111111111101',
    '44444444-4444-4444-8444-444444440004',
    2,
    'Civil Lines Metro Gate',
    26.905200,
    75.783100,
    '07:25:00',
    '14:10:00',
    150000
  ),
  (
    '44444444-4444-4444-8444-444444440403',
    '11111111-1111-4111-8111-111111111101',
    '44444444-4444-4444-8444-444444440004',
    3,
    'St. Xavier''s Campus Gate',
    26.908900,
    75.806800,
    '07:45:00',
    '13:50:00',
    0
  )
ON CONFLICT (school_id, route_id, stop_order) DO NOTHING;

-- ============================================================================
-- 5. STUDENTS (Siblings Aarav & Ananya for Parent 9829012345 + Ananya STUDENT login)
-- ============================================================================
INSERT INTO users (
  id, school_id, role, full_name, phone, email, password_hash, designation, is_active
)
VALUES
  (
    '22222222-2222-4222-8222-222222229209',
    '11111111-1111-4111-8111-111111111101',
    'STUDENT',
    'Ananya Sharma',
    '9829099209',
    'ananya.209@stxavierjaipur.edu.in',
    '$2a$10$2dSlUEiF5HRIdZHRTRYd/exAKnLWf3dpVPgD5DspNh6cdiwryBX2m',
    'Student (Class 8-B)',
    TRUE
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO students (
  id, school_id, admission_no, roll_no, full_name, class_id,
  parent_user_id, student_user_id, parent_name, parent_phone, gender, dob, blood_group,
  address, transport_route_id, transport_stop_id, status
)
VALUES
  (
    '55555555-5555-4555-8555-555555550001',
    '11111111-1111-4111-8111-111111111101',
    'SXJ-2022-0501',
    '12',
    'Aarav Sharma',
    '33333333-3333-4333-8333-333333330051',
    '22222222-2222-4222-8222-222222222345',
    NULL,
    'Rajesh Sharma',
    '9829012345',
    'M',
    '2016-04-18',
    'B+',
    'B-42, Vaishali Nagar, Jaipur',
    '44444444-4444-4444-8444-444444440004',
    '44444444-4444-4444-8444-444444440401',
    'ACTIVE'
  ),
  (
    '55555555-5555-4555-8555-555555550002',
    '11111111-1111-4111-8111-111111111101',
    'VS2026-209',
    '07',
    'Ananya Sharma',
    '33333333-3333-4333-8333-333333330082',
    '22222222-2222-4222-8222-222222222345',
    '22222222-2222-4222-8222-222222229209',
    'Rajesh Sharma',
    '9829012345',
    'F',
    '2013-09-11',
    'O+',
    'B-42, Vaishali Nagar, Jaipur',
    '44444444-4444-4444-8444-444444440004',
    '44444444-4444-4444-8444-444444440401',
    'ACTIVE'
  )
ON CONFLICT (id) DO UPDATE SET
  admission_no = EXCLUDED.admission_no,
  student_user_id = COALESCE(EXCLUDED.student_user_id, students.student_user_id);

-- ============================================================================
-- 6. FEE INVOICES (Aarav: All Paid | Ananya: Q3 Overdue Rs 7,350 = 735000 paise)
-- ============================================================================
INSERT INTO fee_invoices (
  id, school_id, student_id, invoice_no, academic_year, term_label, description,
  line_items, amount_paise, late_fee_paise, discount_paise, paid_paise,
  currency, due_date, status, payment_method, paid_at
)
VALUES
  (
    '66666666-6666-4666-8666-666666660101',
    '11111111-1111-4111-8111-111111111101',
    '55555555-5555-4555-8555-555555550001',
    'INV-SXJ-2627-0001',
    '2026-27',
    'Q1',
    'Q1 Tuition & Activity Fee (Apr - Jun 2026)',
    '[{"label":"Tuition Fee","amountPaise":550000},{"label":"Smart Class & Activity","amountPaise":100000}]'::jsonb,
    650000,
    0,
    0,
    650000,
    'INR',
    '2026-04-15',
    'PAID',
    'UPI',
    '2026-04-10T10:30:00Z'
  ),
  (
    '66666666-6666-4666-8666-666666660102',
    '11111111-1111-4111-8111-111111111101',
    '55555555-5555-4555-8555-555555550001',
    'INV-SXJ-2627-0101',
    '2026-27',
    'Q2',
    'Q2 Tuition & Activity Fee (Jul - Sep 2026)',
    '[{"label":"Tuition Fee","amountPaise":550000},{"label":"Smart Class & Activity","amountPaise":100000}]'::jsonb,
    650000,
    0,
    0,
    650000,
    'INR',
    '2026-07-15',
    'PAID',
    'NETBANKING',
    '2026-07-11T09:15:00Z'
  ),
  (
    '66666666-6666-4666-8666-666666660103',
    '11111111-1111-4111-8111-111111111101',
    '55555555-5555-4555-8555-555555550001',
    'INV-SXJ-2627-0201',
    '2026-27',
    'Q3',
    'Q3 Tuition & Activity Fee (Oct - Dec 2026)',
    '[{"label":"Tuition Fee","amountPaise":550000},{"label":"Smart Class & Activity","amountPaise":100000}]'::jsonb,
    650000,
    0,
    0,
    650000,
    'INR',
    '2026-10-15',
    'PAID',
    'UPI',
    '2026-10-12T11:40:00Z'
  ),
  (
    '66666666-6666-4666-8666-666666660201',
    '11111111-1111-4111-8111-111111111101',
    '55555555-5555-4555-8555-555555550002',
    'INV-SXJ-2627-0002',
    '2026-27',
    'Q1',
    'Q1 Tuition & Lab Fee (Apr - Jun 2026)',
    '[{"label":"Tuition Fee","amountPaise":620000},{"label":"Science & Computer Lab","amountPaise":90000}]'::jsonb,
    710000,
    0,
    0,
    710000,
    'INR',
    '2026-04-15',
    'PAID',
    'UPI',
    '2026-04-10T10:35:00Z'
  ),
  (
    '66666666-6666-4666-8666-666666660202',
    '11111111-1111-4111-8111-111111111101',
    '55555555-5555-4555-8555-555555550002',
    'INV-SXJ-2627-0102',
    '2026-27',
    'Q2',
    'Q2 Tuition & Lab Fee (Jul - Sep 2026)',
    '[{"label":"Tuition Fee","amountPaise":620000},{"label":"Science & Computer Lab","amountPaise":90000}]'::jsonb,
    710000,
    0,
    0,
    710000,
    'INR',
    '2026-07-15',
    'PAID',
    'CARD',
    '2026-07-14T16:20:00Z'
  ),
  (
    '66666666-6666-4666-8666-666666660203',
    '11111111-1111-4111-8111-111111111101',
    '55555555-5555-4555-8555-555555550002',
    'INV-SXJ-2627-0202',
    '2026-27',
    'Q3',
    'Q3 Tuition & Lab Fee (Oct - Dec 2026) - Overdue',
    '[{"label":"Tuition Fee","amountPaise":620000},{"label":"Science & Computer Lab","amountPaise":90000},{"label":"Late Fee","amountPaise":25000}]'::jsonb,
    710000,
    25000,
    0,
    0,
    'INR',
    '2026-11-10',
    'OVERDUE',
    NULL,
    NULL
  )
ON CONFLICT (school_id, invoice_no) DO NOTHING;

-- ============================================================================
-- 7. APPROVED MARKETPLACE VENDORS & PRODUCTS
-- ============================================================================
INSERT INTO vendors (
  id, school_id, user_id, business_name, category, gstin,
  contact_name, contact_phone, contact_email, address, razorpay_linked_account_id,
  commission_bps, status, approved_by, approved_at
)
VALUES
  (
    '77777777-7777-4777-8777-777777770001',
    '11111111-1111-4111-8111-111111111101',
    '22222222-2222-4222-8222-222222221109',
    'Jaipur School Uniforms & Apparel',
    'UNIFORM',
    '08AABCU9603R1ZM',
    'Suresh Gupta',
    '9829011109',
    'sales@jaipuruniforms.in',
    'MI Road, Jaipur',
    'acc_TestVendorUniform01',
    500,
    'APPROVED',
    '22222222-2222-4222-8222-222222221101',
    NOW()
  ),
  (
    '77777777-7777-4777-8777-777777770002',
    '11111111-1111-4111-8111-111111111101',
    NULL,
    'Vidya Mandir Books & Stationery',
    'BOOKS',
    '08AAACV4412D1Z8',
    'Anil Bhargava',
    '9829055112',
    'orders@vidyamandirbooks.in',
    'Chaura Rasta, Jaipur',
    'acc_TestVendorBooks02',
    400,
    'APPROVED',
    '22222222-2222-4222-8222-222222221101',
    NOW()
  ),
  (
    '77777777-7777-4777-8777-777777770003',
    '11111111-1111-4111-8111-111111111102',
    NULL,
    'Malviya Educational Emporium',
    'UNIFORM',
    '08AABCM8821K1Z2',
    'Ritu Bansal',
    '9829066221',
    'contact@malviyaemporium.in',
    'Malviya Nagar, Jaipur',
    'acc_TestVendorMsbs03',
    500,
    'APPROVED',
    '22222222-2222-4222-8222-222222221106',
    NOW()
  )
ON CONFLICT (school_id, business_name) DO UPDATE SET
  razorpay_linked_account_id = COALESCE(vendors.razorpay_linked_account_id, EXCLUDED.razorpay_linked_account_id);

INSERT INTO marketplace_products (
  id, school_id, vendor_id, sku, title, description, category,
  price_paise, mrp_paise, stock_qty, is_active
)
VALUES
  (
    '77777777-7777-4777-8777-777777771001',
    '11111111-1111-4111-8111-111111111101',
    '77777777-7777-4777-8777-777777770001',
    'SXJ-UNI-WINTER-BLZ',
    'St. Xavier''s Navy Winter Blazer',
    'Official embroidered wool-blend winter blazer with house crest',
    'UNIFORM',
    185000,
    210000,
    120,
    TRUE
  ),
  (
    '77777777-7777-4777-8777-777777771002',
    '11111111-1111-4111-8111-111111111101',
    '77777777-7777-4777-8777-777777770002',
    'SXJ-BK-CLS8-BUNDLE',
    'Class 8 CBSE Complete Book & Notebook Bundle',
    'Full NCERT + Reference set with 12 ruled registers',
    'BOOKS',
    245000,
    280000,
    85,
    TRUE
  )
ON CONFLICT (school_id, vendor_id, sku) DO NOTHING;

-- ============================================================================
-- 8. EXAM TERM 1 & MARKS (Aarav & Ananya)
-- ============================================================================
INSERT INTO exam_terms (
  id, school_id, academic_year, name, code, start_date, end_date, is_published
)
VALUES
  (
    '88888888-8888-4888-8888-888888880001',
    '11111111-1111-4111-8111-111111111101',
    '2026-27',
    'Term 1 Examination',
    'TERM_1',
    '2026-09-14',
    '2026-09-26',
    TRUE
  )
ON CONFLICT (school_id, academic_year, code) DO NOTHING;

INSERT INTO exam_subject_marks (
  id, school_id, exam_term_id, student_id, class_id,
  subject_name, subject_code, max_marks, marks_obtained, grade, remarks, entered_by
)
VALUES
  -- Aarav (Class 5-A) Term 1 Marks
  (
    '88888888-8888-4888-8888-888888880101',
    '11111111-1111-4111-8111-111111111101',
    '88888888-8888-4888-8888-888888880001',
    '55555555-5555-4555-8555-555555550001',
    '33333333-3333-4333-8333-333333330051',
    'Mathematics', 'MATH-05', 100, 92, 'A1', 'Strong analytical skills',
    '22222222-2222-4222-8222-222222221103'
  ),
  (
    '88888888-8888-4888-8888-888888880102',
    '11111111-1111-4111-8111-111111111101',
    '88888888-8888-4888-8888-888888880001',
    '55555555-5555-4555-8555-555555550001',
    '33333333-3333-4333-8333-333333330051',
    'English', 'ENG-05', 100, 88, 'A2', 'Participates actively in reading',
    '22222222-2222-4222-8222-222222221103'
  ),
  (
    '88888888-8888-4888-8888-888888880103',
    '11111111-1111-4111-8111-111111111101',
    '88888888-8888-4888-8888-888888880001',
    '55555555-5555-4555-8555-555555550001',
    '33333333-3333-4333-8333-333333330051',
    'Environmental Studies', 'EVS-05', 100, 90, 'A2', 'Curious and observant',
    '22222222-2222-4222-8222-222222221103'
  ),
  (
    '88888888-8888-4888-8888-888888880104',
    '11111111-1111-4111-8111-111111111101',
    '88888888-8888-4888-8888-888888880001',
    '55555555-5555-4555-8555-555555550001',
    '33333333-3333-4333-8333-333333330051',
    'Hindi', 'HIN-05', 100, 84, 'A2', 'Good vocabulary',
    '22222222-2222-4222-8222-222222221103'
  ),
  -- Ananya (Class 8-B) Term 1 Marks
  (
    '88888888-8888-4888-8888-888888880201',
    '11111111-1111-4111-8111-111111111101',
    '88888888-8888-4888-8888-888888880001',
    '55555555-5555-4555-8555-555555550002',
    '33333333-3333-4333-8333-333333330082',
    'Mathematics', 'MATH-08', 100, 95, 'A1', 'Top scorer in algebra',
    '22222222-2222-4222-8222-222222221104'
  ),
  (
    '88888888-8888-4888-8888-888888880202',
    '11111111-1111-4111-8111-111111111101',
    '88888888-8888-4888-8888-888888880001',
    '55555555-5555-4555-8555-555555550002',
    '33333333-3333-4333-8333-333333330082',
    'Science', 'SCI-08', 100, 91, 'A1', 'Excellent lab project work',
    '22222222-2222-4222-8222-222222221104'
  ),
  (
    '88888888-8888-4888-8888-888888880203',
    '11111111-1111-4111-8111-111111111101',
    '88888888-8888-4888-8888-888888880001',
    '55555555-5555-4555-8555-555555550002',
    '33333333-3333-4333-8333-333333330082',
    'English', 'ENG-08', 100, 89, 'A2', 'Commendable essay writing',
    '22222222-2222-4222-8222-222222221104'
  ),
  (
    '88888888-8888-4888-8888-888888880204',
    '11111111-1111-4111-8111-111111111101',
    '88888888-8888-4888-8888-888888880001',
    '55555555-5555-4555-8555-555555550002',
    '33333333-3333-4333-8333-333333330082',
    'Social Science', 'SST-08', 100, 87, 'A2', 'Consistent performance',
    '22222222-2222-4222-8222-222222221104'
  )
ON CONFLICT (school_id, exam_term_id, student_id, subject_name) DO NOTHING;

-- ============================================================================
-- 9. SUPPORTING SEED DATA (Certificate Counters & School Rooms)
-- ============================================================================
INSERT INTO school_certificate_counters (school_id, certificate_type, prefix, academic_year, last_seq)
VALUES
  ('11111111-1111-4111-8111-111111111101', 'BONAFIDE', 'SXJ/BON/26-27/', '2026-27', 0),
  ('11111111-1111-4111-8111-111111111101', 'TRANSFER', 'SXJ/TC/26-27/', '2026-27', 0),
  ('11111111-1111-4111-8111-111111111102', 'BONAFIDE', 'MSBS/BON/26-27/', '2026-27', 0)
ON CONFLICT (school_id, certificate_type, academic_year) DO NOTHING;

INSERT INTO school_rooms (id, school_id, room_code, name, building, floor, room_type, capacity)
VALUES
  (
    '99999999-9999-4999-8999-999999990101',
    '11111111-1111-4111-8111-111111111101',
    'B1-101',
    'Room 101 (Class 5-A)',
    'Junior Block',
    'First Floor',
    'CLASSROOM',
    40
  ),
  (
    '99999999-9999-4999-8999-999999990102',
    '11111111-1111-4111-8111-111111111101',
    'B2-204',
    'Room 204 (Class 8-B)',
    'Senior Block',
    'Second Floor',
    'CLASSROOM',
    42
  )
ON CONFLICT (school_id, room_code) DO NOTHING;

-- Teacher Mr. Rajendra Singh + initial Monday Period 1 timetable slot + payroll profile
INSERT INTO users (
  id, school_id, role, full_name, phone, email, password_hash, designation, is_active
)
VALUES
  (
    '22222222-2222-4222-8222-222222221110',
    '11111111-1111-4111-8111-111111111101',
    'TEACHER',
    'Mr. Rajendra Singh',
    '9829011110',
    'rajendra.singh@stxavierjaipur.edu.in',
    '$2a$10$2dSlUEiF5HRIdZHRTRYd/exAKnLWf3dpVPgD5DspNh6cdiwryBX2m',
    'PGT Mathematics',
    TRUE
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO timetable_slots (
  id, school_id, class_id, room_id, teacher_id,
  day_of_week, period_no, start_time, end_time, subject_name
)
VALUES
  (
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0101',
    '11111111-1111-4111-8111-111111111101',
    '33333333-3333-4333-8333-333333330051',
    '99999999-9999-4999-8999-999999990101',
    '22222222-2222-4222-8222-222222221110',
    1,
    1,
    '08:00:00',
    '08:45:00',
    'Mathematics'
  )
ON CONFLICT (school_id, class_id, day_of_week, period_no) DO NOTHING;

INSERT INTO staff_payroll_profiles (
  school_id, staff_user_id, employee_code, bank_account_last4, ifsc_code,
  pan_number, basic_paise, hra_paise, allowances_paise, pf_deduction_paise, tds_deduction_paise
)
VALUES
  (
    '11111111-1111-4111-8111-111111111101',
    '22222222-2222-4222-8222-222222221103',
    'SXJ-EMP-103',
    '4821',
    'HDFC0000141',
    'ABCDE1234F',
    1400000,
    400000,
    200000,
    168000,
    0
  )
ON CONFLICT (school_id, staff_user_id) DO NOTHING;

-- Class 8-B timetable, homework & attendance seed for Ananya Student Portal
INSERT INTO timetable_slots (
  id, school_id, class_id, room_id, teacher_id,
  day_of_week, period_no, start_time, end_time, subject_name
)
VALUES
  (
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0801',
    '11111111-1111-4111-8111-111111111101',
    '33333333-3333-4333-8333-333333330082',
    '99999999-9999-4999-8999-999999990102',
    '22222222-2222-4222-8222-222222221104',
    1,
    2,
    '08:45:00',
    '09:30:00',
    'Science'
  ),
  (
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0802',
    '11111111-1111-4111-8111-111111111101',
    '33333333-3333-4333-8333-333333330082',
    '99999999-9999-4999-8999-999999990102',
    '22222222-2222-4222-8222-222222221110',
    2,
    1,
    '08:00:00',
    '08:45:00',
    'Mathematics'
  )
ON CONFLICT (school_id, class_id, day_of_week, period_no) DO NOTHING;

INSERT INTO homework_posts (
  id, school_id, class_id, teacher_id, subject, title, description, due_date
)
VALUES
  (
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbb0801',
    '11111111-1111-4111-8111-111111111101',
    '33333333-3333-4333-8333-333333330082',
    '22222222-2222-4222-8222-222222221104',
    'Science',
    'NCERT Ch. 6 Combustion & Flame Worksheet',
    'Complete questions 1 to 8 with neat labelled diagrams of candle flame zones.',
    '2026-12-18'
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO student_attendance (
  id, school_id, student_id, class_id, attendance_date, status, marked_by
)
VALUES
  (
    'cccccccc-cccc-4ccc-8ccc-cccccccc0801',
    '11111111-1111-4111-8111-111111111101',
    '55555555-5555-4555-8555-555555550002',
    '33333333-3333-4333-8333-333333330082',
    '2026-12-11',
    'PRESENT',
    '22222222-2222-4222-8222-222222221104'
  ),
  (
    'cccccccc-cccc-4ccc-8ccc-cccccccc0802',
    '11111111-1111-4111-8111-111111111101',
    '55555555-5555-4555-8555-555555550002',
    '33333333-3333-4333-8333-333333330082',
    '2026-12-12',
    'PRESENT',
    '22222222-2222-4222-8222-222222221104'
  )
ON CONFLICT (school_id, student_id, attendance_date) DO NOTHING;
