-- VidyaSetu Multi-Tenant School SaaS Database Schema
-- Strict school_id tenant isolation across all tenant-scoped tables.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. SCHOOLS (Tenants)
-- ============================================================================
CREATE TABLE IF NOT EXISTS schools (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  short_name TEXT,
  tagline TEXT,
  board TEXT NOT NULL DEFAULT 'CBSE',
  affiliation_no TEXT,
  school_code TEXT,
  custom_domain TEXT UNIQUE,
  primary_color TEXT NOT NULL DEFAULT '#1E40AF',
  secondary_color TEXT NOT NULL DEFAULT '#0F172A',
  logo_url TEXT,
  address TEXT,
  city TEXT,
  state TEXT,
  pincode TEXT,
  phone TEXT,
  email TEXT,
  principal_name TEXT,
  academic_year TEXT NOT NULL DEFAULT '2026-27',
  razorpay_account_id TEXT,
  whatsapp_phone_number_id TEXT,
  subscription_plan TEXT NOT NULL DEFAULT 'GROWTH',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_schools_slug ON schools (slug);
CREATE INDEX IF NOT EXISTS idx_schools_custom_domain ON schools (custom_domain) WHERE custom_domain IS NOT NULL;

-- ============================================================================
-- 2. USERS
-- ============================================================================
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID REFERENCES schools(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (
    role IN (
      'SUPER_ADMIN',
      'SCHOOL_ADMIN',
      'ACCOUNTANT',
      'TEACHER',
      'PARENT',
      'STUDENT',
      'VENDOR',
      'DRIVER'
    )
  ),
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT,
  password_hash TEXT NOT NULL,
  avatar_url TEXT,
  designation TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT users_tenant_isolation_chk CHECK (role = 'SUPER_ADMIN' OR school_id IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_school_phone
  ON users (school_id, phone)
  WHERE school_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_superadmin_phone
  ON users (phone)
  WHERE school_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_users_school_role ON users (school_id, role);
CREATE INDEX IF NOT EXISTS idx_users_phone ON users (phone);

-- ============================================================================
-- 3. CLASSES
-- ============================================================================
CREATE TABLE IF NOT EXISTS classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_year TEXT NOT NULL DEFAULT '2026-27',
  grade TEXT NOT NULL,
  section TEXT NOT NULL,
  display_name TEXT NOT NULL,
  class_teacher_id UUID REFERENCES users(id) ON DELETE SET NULL,
  capacity INTEGER NOT NULL DEFAULT 40 CHECK (capacity > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, academic_year, grade, section)
);

CREATE INDEX IF NOT EXISTS idx_classes_school_id ON classes (school_id);

-- ============================================================================
-- 4. TRANSPORT ROUTES & STOPS (Defined before students for FK references)
-- ============================================================================
CREATE TABLE IF NOT EXISTS transport_routes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  route_code TEXT NOT NULL,
  route_name TEXT NOT NULL,
  vehicle_number TEXT NOT NULL,
  driver_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  attendant_name TEXT,
  attendant_phone TEXT,
  capacity INTEGER NOT NULL DEFAULT 40 CHECK (capacity > 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, route_code)
);

CREATE INDEX IF NOT EXISTS idx_transport_routes_school_id ON transport_routes (school_id);

CREATE TABLE IF NOT EXISTS transport_stops (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  route_id UUID NOT NULL REFERENCES transport_routes(id) ON DELETE CASCADE,
  stop_order SMALLINT NOT NULL CHECK (stop_order > 0),
  stop_name TEXT NOT NULL,
  latitude NUMERIC(9, 6),
  longitude NUMERIC(9, 6),
  pickup_time TIME,
  drop_time TIME,
  monthly_fee_paise INTEGER NOT NULL DEFAULT 0 CHECK (monthly_fee_paise >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, route_id, stop_order)
);

CREATE INDEX IF NOT EXISTS idx_transport_stops_school_route ON transport_stops (school_id, route_id);

-- ============================================================================
-- 5. STUDENTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  admission_no TEXT NOT NULL,
  roll_no TEXT,
  full_name TEXT NOT NULL,
  class_id UUID REFERENCES classes(id) ON DELETE SET NULL,
  parent_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  student_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  parent_name TEXT,
  parent_phone TEXT NOT NULL,
  gender TEXT CHECK (gender IN ('M', 'F', 'O')),
  dob DATE,
  blood_group TEXT,
  address TEXT,
  transport_route_id UUID REFERENCES transport_routes(id) ON DELETE SET NULL,
  transport_stop_id UUID REFERENCES transport_stops(id) ON DELETE SET NULL,
  fee_lock_override BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'TC_ISSUED', 'ALUMNI')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, admission_no)
);

CREATE INDEX IF NOT EXISTS idx_students_school_class ON students (school_id, class_id);
CREATE INDEX IF NOT EXISTS idx_students_school_parent ON students (school_id, parent_user_id);
CREATE INDEX IF NOT EXISTS idx_students_school_student_user ON students (school_id, student_user_id);
CREATE INDEX IF NOT EXISTS idx_students_school_phone ON students (school_id, parent_phone);

-- ============================================================================
-- 6. FEE INVOICES
-- ============================================================================
CREATE TABLE IF NOT EXISTS fee_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  invoice_no TEXT NOT NULL,
  academic_year TEXT NOT NULL DEFAULT '2026-27',
  term_label TEXT NOT NULL,
  description TEXT NOT NULL,
  line_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
  late_fee_paise INTEGER NOT NULL DEFAULT 0 CHECK (late_fee_paise >= 0),
  discount_paise INTEGER NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  paid_paise INTEGER NOT NULL DEFAULT 0 CHECK (paid_paise >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  due_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PARTIAL', 'PAID', 'OVERDUE', 'CANCELLED')),
  razorpay_order_id TEXT,
  razorpay_payment_id TEXT,
  payment_method TEXT,
  paid_at TIMESTAMPTZ,
  receipt_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, invoice_no)
);

CREATE INDEX IF NOT EXISTS idx_fee_invoices_school_student ON fee_invoices (school_id, student_id);
CREATE INDEX IF NOT EXISTS idx_fee_invoices_school_status ON fee_invoices (school_id, status);
CREATE INDEX IF NOT EXISTS idx_fee_invoices_rzp_order ON fee_invoices (razorpay_order_id) WHERE razorpay_order_id IS NOT NULL;

-- ============================================================================
-- 7. MARKETPLACE (Vendors, Products, Checkouts, Vendor Orders)
-- ============================================================================
CREATE TABLE IF NOT EXISTS vendors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  business_name TEXT NOT NULL,
  category TEXT NOT NULL,
  gstin TEXT,
  contact_name TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  contact_email TEXT,
  address TEXT,
  razorpay_linked_account_id TEXT,
  commission_bps INTEGER NOT NULL DEFAULT 500 CHECK (commission_bps >= 0 AND commission_bps <= 5000),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'SUSPENDED', 'REJECTED')),
  approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, business_name)
);

CREATE INDEX IF NOT EXISTS idx_vendors_school_status ON vendors (school_id, status);

CREATE TABLE IF NOT EXISTS marketplace_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  vendor_id UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL,
  price_paise INTEGER NOT NULL CHECK (price_paise >= 0),
  mrp_paise INTEGER CHECK (mrp_paise >= 0),
  stock_qty INTEGER NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  image_url TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, vendor_id, sku)
);

CREATE INDEX IF NOT EXISTS idx_marketplace_products_school ON marketplace_products (school_id, is_active);

CREATE TABLE IF NOT EXISTS marketplace_checkouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  parent_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  student_id UUID REFERENCES students(id) ON DELETE SET NULL,
  checkout_no TEXT NOT NULL,
  total_paise INTEGER NOT NULL CHECK (total_paise >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  payment_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (payment_status IN ('PENDING', 'PAID', 'FAILED', 'REFUNDED')),
  razorpay_order_id TEXT,
  razorpay_payment_id TEXT,
  delivery_address TEXT,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, checkout_no)
);

CREATE INDEX IF NOT EXISTS idx_marketplace_checkouts_school_parent ON marketplace_checkouts (school_id, parent_user_id);
CREATE INDEX IF NOT EXISTS idx_marketplace_checkouts_rzp_order ON marketplace_checkouts (razorpay_order_id) WHERE razorpay_order_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS marketplace_vendor_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  checkout_id UUID NOT NULL REFERENCES marketplace_checkouts(id) ON DELETE CASCADE,
  vendor_id UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  order_no TEXT NOT NULL,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  subtotal_paise INTEGER NOT NULL CHECK (subtotal_paise >= 0),
  platform_fee_paise INTEGER NOT NULL DEFAULT 0 CHECK (platform_fee_paise >= 0),
  fulfillment_status TEXT NOT NULL DEFAULT 'PLACED' CHECK (fulfillment_status IN ('PLACED', 'CONFIRMED', 'PACKED', 'DISPATCHED', 'DELIVERED', 'CANCELLED')),
  tracking_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, order_no)
);

CREATE INDEX IF NOT EXISTS idx_marketplace_vendor_orders_school_vendor ON marketplace_vendor_orders (school_id, vendor_id);

-- ============================================================================
-- 8. ATTENDANCE, HOMEWORK & CIRCULARS
-- ============================================================================
CREATE TABLE IF NOT EXISTS student_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'EXCUSED')),
  remarks TEXT,
  marked_by UUID REFERENCES users(id) ON DELETE SET NULL,
  whatsapp_alert_sent BOOLEAN NOT NULL DEFAULT FALSE,
  whatsapp_message_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, student_id, attendance_date)
);

CREATE INDEX IF NOT EXISTS idx_student_attendance_school_class_date ON student_attendance (school_id, class_id, attendance_date);

CREATE TABLE IF NOT EXISTS homework_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  teacher_id UUID REFERENCES users(id) ON DELETE SET NULL,
  subject TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  due_date DATE,
  attachment_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_homework_posts_school_class ON homework_posts (school_id, class_id);

CREATE TABLE IF NOT EXISTS homework_parent_acknowledgements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  homework_id UUID NOT NULL REFERENCES homework_posts(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  parent_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  note TEXT,
  acknowledged_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, homework_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_homework_ack_school ON homework_parent_acknowledgements (school_id, homework_id);

CREATE TABLE IF NOT EXISTS school_circulars (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  target_audience TEXT NOT NULL DEFAULT 'ALL' CHECK (target_audience IN ('ALL', 'PARENTS', 'TEACHERS', 'CLASS')),
  target_class_id UUID REFERENCES classes(id) ON DELETE SET NULL,
  attachment_url TEXT,
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  published_by UUID REFERENCES users(id) ON DELETE SET NULL,
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_school_circulars_school_published ON school_circulars (school_id, published_at DESC);

-- ============================================================================
-- 9. EXAMS & NEP 2020 HOLISTIC PROGRESS CARD (HPC)
-- ============================================================================
CREATE TABLE IF NOT EXISTS exam_terms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_year TEXT NOT NULL DEFAULT '2026-27',
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  start_date DATE,
  end_date DATE,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, academic_year, code)
);

CREATE INDEX IF NOT EXISTS idx_exam_terms_school ON exam_terms (school_id, academic_year);

CREATE TABLE IF NOT EXISTS exam_subject_marks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  exam_term_id UUID NOT NULL REFERENCES exam_terms(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  subject_name TEXT NOT NULL,
  subject_code TEXT,
  max_marks NUMERIC(6, 2) NOT NULL DEFAULT 100 CHECK (max_marks > 0),
  marks_obtained NUMERIC(6, 2) NOT NULL CHECK (marks_obtained >= 0),
  grade TEXT,
  remarks TEXT,
  entered_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, exam_term_id, student_id, subject_name)
);

CREATE INDEX IF NOT EXISTS idx_exam_marks_school_student ON exam_subject_marks (school_id, student_id, exam_term_id);

CREATE TABLE IF NOT EXISTS nep_holistic_assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  exam_term_id UUID NOT NULL REFERENCES exam_terms(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  domain TEXT NOT NULL,
  competency_code TEXT NOT NULL,
  proficiency_level TEXT NOT NULL CHECK (proficiency_level IN ('BEGINNER', 'PROGRESSING', 'PROFICIENT', 'EXEMPLARY')),
  teacher_observation TEXT,
  peer_feedback TEXT,
  self_reflection TEXT,
  assessed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, exam_term_id, student_id, domain, competency_code)
);

CREATE INDEX IF NOT EXISTS idx_nep_holistic_school_student ON nep_holistic_assessments (school_id, student_id);

-- ============================================================================
-- 10. ADMISSIONS CRM
-- ============================================================================
CREATE TABLE IF NOT EXISTS admission_enquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  enquiry_no TEXT NOT NULL,
  student_name TEXT NOT NULL,
  applying_grade TEXT NOT NULL,
  parent_name TEXT NOT NULL,
  parent_phone TEXT NOT NULL,
  parent_email TEXT,
  previous_school TEXT,
  source TEXT NOT NULL DEFAULT 'WALK_IN',
  status TEXT NOT NULL DEFAULT 'NEW' CHECK (
    status IN ('NEW', 'CONTACTED', 'VISIT_SCHEDULED', 'ASSESSMENT_DONE', 'OFFERED', 'ADMITTED', 'CLOSED')
  ),
  assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
  follow_up_date DATE,
  address TEXT,
  converted_student_id UUID REFERENCES students(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, enquiry_no)
);

CREATE INDEX IF NOT EXISTS idx_admission_enquiries_school_status ON admission_enquiries (school_id, status);

-- ============================================================================
-- 11. INFRASTRUCTURE, TIMETABLE & SUBSTITUTIONS
-- ============================================================================
CREATE TABLE IF NOT EXISTS school_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  room_code TEXT NOT NULL,
  name TEXT NOT NULL,
  building TEXT,
  floor TEXT,
  room_type TEXT NOT NULL DEFAULT 'CLASSROOM' CHECK (room_type IN ('CLASSROOM', 'LAB', 'LIBRARY', 'AUDITORIUM', 'SPORTS')),
  capacity INTEGER NOT NULL DEFAULT 40 CHECK (capacity > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, room_code)
);

CREATE INDEX IF NOT EXISTS idx_school_rooms_school ON school_rooms (school_id);

CREATE TABLE IF NOT EXISTS timetable_slots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  room_id UUID REFERENCES school_rooms(id) ON DELETE SET NULL,
  teacher_id UUID REFERENCES users(id) ON DELETE SET NULL,
  day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
  period_no SMALLINT NOT NULL CHECK (period_no > 0),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  subject_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, class_id, day_of_week, period_no)
);

CREATE INDEX IF NOT EXISTS idx_timetable_slots_school_teacher ON timetable_slots (school_id, teacher_id, day_of_week);

CREATE TABLE IF NOT EXISTS staff_daily_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  staff_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PRESENT', 'ABSENT', 'ON_LEAVE', 'HALF_DAY', 'LATE')),
  check_in_at TIMESTAMPTZ,
  check_out_at TIMESTAMPTZ,
  remarks TEXT,
  marked_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, staff_user_id, attendance_date)
);

CREATE INDEX IF NOT EXISTS idx_staff_daily_attendance_school_date ON staff_daily_attendance (school_id, attendance_date);

CREATE TABLE IF NOT EXISTS daily_substitutions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  substitution_date DATE NOT NULL,
  timetable_slot_id UUID NOT NULL REFERENCES timetable_slots(id) ON DELETE CASCADE,
  absent_teacher_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  substitute_teacher_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'ASSIGNED' CHECK (status IN ('ASSIGNED', 'ACCEPTED', 'COMPLETED', 'CANCELLED')),
  notes TEXT,
  assigned_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, substitution_date, timetable_slot_id)
);

CREATE INDEX IF NOT EXISTS idx_daily_substitutions_school_date ON daily_substitutions (school_id, substitution_date);

-- ============================================================================
-- 12. CERTIFICATES (QR-Verified Bonafide / TC / Character)
-- ============================================================================
CREATE TABLE IF NOT EXISTS school_certificate_counters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  certificate_type TEXT NOT NULL CHECK (certificate_type IN ('BONAFIDE', 'TRANSFER', 'CHARACTER', 'FEE_CLEARANCE', 'STUDY')),
  prefix TEXT NOT NULL,
  academic_year TEXT NOT NULL DEFAULT '2026-27',
  last_seq INTEGER NOT NULL DEFAULT 0 CHECK (last_seq >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, certificate_type, academic_year)
);

CREATE TABLE IF NOT EXISTS issued_certificates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  certificate_type TEXT NOT NULL CHECK (certificate_type IN ('BONAFIDE', 'TRANSFER', 'CHARACTER', 'FEE_CLEARANCE', 'STUDY')),
  certificate_no TEXT NOT NULL,
  verification_code TEXT NOT NULL,
  qr_payload TEXT NOT NULL,
  pdf_s3_key TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  issued_by UUID REFERENCES users(id) ON DELETE SET NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (school_id, certificate_no),
  UNIQUE (school_id, verification_code)
);

CREATE INDEX IF NOT EXISTS idx_issued_certificates_school_student ON issued_certificates (school_id, student_id);

-- ============================================================================
-- 13. STAFF HR, PAYROLL & LEAVE
-- ============================================================================
CREATE TABLE IF NOT EXISTS staff_payroll_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  staff_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  employee_code TEXT NOT NULL,
  bank_account_last4 TEXT,
  ifsc_code TEXT,
  pan_number TEXT,
  uan_number TEXT,
  basic_paise INTEGER NOT NULL CHECK (basic_paise >= 0),
  hra_paise INTEGER NOT NULL DEFAULT 0 CHECK (hra_paise >= 0),
  allowances_paise INTEGER NOT NULL DEFAULT 0 CHECK (allowances_paise >= 0),
  pf_deduction_paise INTEGER NOT NULL DEFAULT 0 CHECK (pf_deduction_paise >= 0),
  tds_deduction_paise INTEGER NOT NULL DEFAULT 0 CHECK (tds_deduction_paise >= 0),
  effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, staff_user_id),
  UNIQUE (school_id, employee_code)
);

CREATE TABLE IF NOT EXISTS staff_leave_balances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  staff_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  academic_year TEXT NOT NULL DEFAULT '2026-27',
  leave_type TEXT NOT NULL CHECK (leave_type IN ('CASUAL', 'SICK', 'EARNED', 'MATERNITY', 'UNPAID')),
  total_allocated NUMERIC(5, 1) NOT NULL DEFAULT 0 CHECK (total_allocated >= 0),
  used_days NUMERIC(5, 1) NOT NULL DEFAULT 0 CHECK (used_days >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, staff_user_id, academic_year, leave_type)
);

CREATE TABLE IF NOT EXISTS staff_leave_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  staff_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  leave_type TEXT NOT NULL CHECK (leave_type IN ('CASUAL', 'SICK', 'EARNED', 'MATERNITY', 'UNPAID')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  total_days NUMERIC(5, 1) NOT NULL CHECK (total_days > 0),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED')),
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_staff_leave_requests_school_status ON staff_leave_requests (school_id, status);

CREATE TABLE IF NOT EXISTS staff_monthly_payslips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  staff_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pay_month SMALLINT NOT NULL CHECK (pay_month BETWEEN 1 AND 12),
  pay_year SMALLINT NOT NULL,
  working_days NUMERIC(5, 1) NOT NULL DEFAULT 30 CHECK (working_days > 0),
  payable_days NUMERIC(5, 1) NOT NULL DEFAULT 30 CHECK (payable_days >= 0),
  basic_paise INTEGER NOT NULL DEFAULT 0 CHECK (basic_paise >= 0),
  hra_paise INTEGER NOT NULL DEFAULT 0 CHECK (hra_paise >= 0),
  allowances_paise INTEGER NOT NULL DEFAULT 0 CHECK (allowances_paise >= 0),
  gross_paise INTEGER NOT NULL CHECK (gross_paise >= 0),
  epf_paise INTEGER NOT NULL DEFAULT 0 CHECK (epf_paise >= 0),
  esi_paise INTEGER NOT NULL DEFAULT 0 CHECK (esi_paise >= 0),
  tds_paise INTEGER NOT NULL DEFAULT 0 CHECK (tds_paise >= 0),
  lop_deduction_paise INTEGER NOT NULL DEFAULT 0 CHECK (lop_deduction_paise >= 0),
  deductions_paise INTEGER NOT NULL DEFAULT 0 CHECK (deductions_paise >= 0),
  net_paise INTEGER NOT NULL CHECK (net_paise >= 0),
  lop_days NUMERIC(5, 1) NOT NULL DEFAULT 0 CHECK (lop_days >= 0),
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'FINALIZED', 'PAID')),
  pdf_s3_key TEXT,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, staff_user_id, pay_year, pay_month)
);

-- ============================================================================
-- 14. TRANSPORT TRIPS & BOARDING LOGS
-- ============================================================================
CREATE TABLE IF NOT EXISTS transport_trips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  route_id UUID NOT NULL REFERENCES transport_routes(id) ON DELETE CASCADE,
  driver_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  trip_date DATE NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('MORNING_PICKUP', 'AFTERNOON_DROP')),
  status TEXT NOT NULL DEFAULT 'SCHEDULED' CHECK (status IN ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
  started_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  last_latitude NUMERIC(9, 6),
  last_longitude NUMERIC(9, 6),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, route_id, trip_date, direction)
);

CREATE INDEX IF NOT EXISTS idx_transport_trips_school_date ON transport_trips (school_id, trip_date);

CREATE TABLE IF NOT EXISTS transport_boarding_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  trip_id UUID NOT NULL REFERENCES transport_trips(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  stop_id UUID REFERENCES transport_stops(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('BOARDED', 'ALIGHTED', 'ABSENT')),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  recorded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE (school_id, trip_id, student_id, event_type)
);

CREATE INDEX IF NOT EXISTS idx_transport_boarding_school_trip ON transport_boarding_logs (school_id, trip_id);

-- ============================================================================
-- 15. SAAS PLATFORM BILLING
-- ============================================================================
CREATE TABLE IF NOT EXISTS saas_school_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  invoice_no TEXT NOT NULL UNIQUE,
  billing_period_start DATE NOT NULL,
  billing_period_end DATE NOT NULL,
  active_students_count INTEGER NOT NULL DEFAULT 0 CHECK (active_students_count >= 0),
  amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
  gst_paise INTEGER NOT NULL DEFAULT 0 CHECK (gst_paise >= 0),
  total_paise INTEGER NOT NULL CHECK (total_paise >= 0),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PAID', 'OVERDUE', 'VOID')),
  razorpay_invoice_id TEXT,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_saas_school_invoices_school ON saas_school_invoices (school_id, status);
