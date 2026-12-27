export type UserRole =
  | 'SUPER_ADMIN'
  | 'SCHOOL_ADMIN'
  | 'ACCOUNTANT'
  | 'TEACHER'
  | 'PARENT'
  | 'STUDENT'
  | 'VENDOR'
  | 'DRIVER';

export interface TenantBranding {
  id: string;
  slug: string;
  name: string;
  shortName: string | null;
  tagline: string | null;
  board: string;
  customDomain: string | null;
  primaryColor: string;
  secondaryColor: string;
  logoUrl: string | null;
  city: string | null;
  state: string | null;
  academicYear: string;
}

export interface AuthUser {
  id: string;
  schoolId: string | null;
  role: UserRole;
  fullName: string;
  phone: string;
  email: string | null;
  designation: string | null;
}

export interface StudentRecord {
  id: string;
  admission_no: string;
  roll_no: string | null;
  full_name: string;
  class_id: string | null;
  grade: string | null;
  section: string | null;
  class_name: string | null;
  parent_name: string | null;
  parent_phone: string;
  gender: 'M' | 'F' | 'O' | null;
  dob: string | null;
  status: 'ACTIVE' | 'INACTIVE' | 'TC_ISSUED' | 'ALUMNI';
  fee_lock_override?: boolean;
}

export interface FeeInvoiceRecord {
  id: string;
  invoice_no: string;
  student_id: string;
  student_name: string;
  admission_no: string;
  class_name: string | null;
  academic_year: string;
  term_label: string;
  description: string;
  amount_paise: number;
  late_fee_paise: number;
  discount_paise: number;
  paid_paise: number;
  balance_paise: number;
  due_date: string;
  status: 'PENDING' | 'PARTIAL' | 'PAID' | 'OVERDUE' | 'CANCELLED';
  payment_method: string | null;
  paid_at: string | null;
}

export type EnquiryStatus =
  | 'NEW'
  | 'CONTACTED'
  | 'VISIT_SCHEDULED'
  | 'ASSESSMENT_DONE'
  | 'OFFERED'
  | 'ADMITTED'
  | 'CLOSED';

export interface AdmissionEnquiry {
  id: string;
  enquiry_no: string;
  student_name: string;
  applying_grade: string;
  parent_name: string;
  parent_phone: string;
  parent_email: string | null;
  previous_school: string | null;
  source: string;
  status: EnquiryStatus;
  follow_up_date: string | null;
  address: string | null;
  converted_student_id: string | null;
  notes: string | null;
  created_at: string;
}

export interface SchoolRoom {
  id: string;
  room_code: string;
  name: string;
  building: string | null;
  room_type: string;
  capacity: number;
}

export interface TimetableSlot {
  id: string;
  class_id: string;
  class_name: string;
  room_id: string | null;
  room_code: string | null;
  room_name: string | null;
  teacher_id: string | null;
  teacher_name: string | null;
  day_of_week: number;
  period_no: number;
  start_time: string;
  end_time: string;
  subject_name: string;
}

export interface SubstitutionCandidate {
  teacherId: string;
  fullName: string;
  designation: string | null;
  attendanceStatus: string;
  periodsToday: number;
  substitutionsToday: number;
  teachesSubject: boolean;
  score: number;
  reasons: string[];
}

export interface ExamTerm {
  id: string;
  academic_year: string;
  name: string;
  code: string;
  start_date: string | null;
  end_date: string | null;
  is_published: boolean;
}

export interface IssuedCertificate {
  id: string;
  student_id: string;
  student_name: string;
  admission_no: string;
  certificate_type: 'BONAFIDE' | 'TRANSFER' | 'CHARACTER' | 'FEE_CLEARANCE' | 'STUDY';
  certificate_no: string;
  verification_code: string;
  qr_payload: string;
  issued_at: string;
  is_revoked: boolean;
}

export interface PayslipRecord {
  id: string;
  staff_user_id: string;
  staff_name: string;
  employee_code: string | null;
  pay_month: number;
  pay_year: number;
  working_days: number;
  payable_days: number;
  lop_days: number;
  basic_paise: number;
  hra_paise: number;
  allowances_paise: number;
  gross_paise: number;
  epf_paise: number;
  esi_paise: number;
  tds_paise: number;
  lop_deduction_paise: number;
  deductions_paise: number;
  net_paise: number;
  status: 'DRAFT' | 'FINALIZED' | 'PAID';
}

export interface LeaveRequestRecord {
  id: string;
  staff_user_id: string;
  staff_name: string;
  designation: string | null;
  leave_type: 'CASUAL' | 'SICK' | 'EARNED' | 'MATERNITY' | 'UNPAID';
  start_date: string;
  end_date: string;
  total_days: number;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
}

export interface VendorRecord {
  id: string;
  business_name: string;
  category: string;
  gstin: string | null;
  contact_name: string;
  contact_phone: string;
  razorpay_linked_account_id: string | null;
  commission_bps: number;
  status: string;
}

export interface MarketplaceProduct {
  id: string;
  vendor_id: string;
  vendor_name: string;
  sku: string;
  title: string;
  description: string | null;
  category: string;
  price_paise: number;
  mrp_paise: number | null;
  stock_qty: number;
  metadata?: {
    classGrade?: string;
    gender?: 'ALL' | 'BOYS' | 'GIRLS';
    size?: string;
  };
}

export interface PackingSlip {
  vendor_order_id: string;
  order_no: string;
  checkout_no: string;
  payment_status: string;
  fulfillment_status: string;
  vendor_name: string;
  student_name: string | null;
  admission_no: string | null;
  roll_no: string | null;
  class_name: string | null;
  parent_name: string;
  parent_phone: string;
  items: Array<{
    productId: string;
    sku: string;
    title: string;
    quantity: number;
    unitPricePaise: number;
    lineTotalPaise: number;
  }>;
  subtotal_paise: number;
}

export interface SaasTenantRecord {
  id: string;
  slug: string;
  name: string;
  short_name: string | null;
  board: string;
  primary_color: string;
  secondary_color: string;
  city: string | null;
  state: string | null;
  subscription_plan: string;
  is_active: boolean;
  active_students_count: number;
}

export interface SaasInvoiceRecord {
  id: string;
  school_id: string;
  school_slug: string;
  school_name: string;
  invoice_no: string;
  billing_period_start: string;
  billing_period_end: string;
  active_students_count: number;
  amount_paise: number;
  gst_paise: number;
  total_paise: number;
  status: string;
}

export interface StudentPortalResponse {
  school: {
    slug: string;
    name: string;
    primaryColor: string;
    secondaryColor: string;
    board: string;
    academicYear: string;
  };
  student: {
    id: string;
    admissionNo: string;
    rollNo: string | null;
    fullName: string;
    classId: string | null;
    className: string | null;
    gender: string | null;
    dob: string | null;
    bloodGroup: string | null;
    routeCode: string | null;
    routeName: string | null;
    stopName: string | null;
  };
  attendance: {
    presentDays: number;
    absentDays: number;
    lateDays: number;
    totalMarked: number;
    percentage: number;
    recent: Array<{
      attendance_date: string;
      status: string;
      remarks: string | null;
    }>;
  };
  timetable: Array<{
    id: string;
    day_of_week: number;
    period_no: number;
    start_time: string;
    end_time: string;
    subject_name: string;
    teacher_name: string | null;
    room_code: string | null;
    room_name: string | null;
  }>;
  homework: Array<{
    id: string;
    subject: string;
    title: string;
    description: string;
    due_date: string | null;
    created_at: string;
    teacher_name: string | null;
  }>;
  results: {
    marksLocked: boolean;
    lockNotice: string | null;
    marks: Array<{
      term_id: string;
      term_name: string;
      academic_year: string;
      subject_name: string;
      subject_code: string | null;
      max_marks: string;
      marks_obtained: string;
      grade: string | null;
      remarks: string | null;
    }>;
  };
}
