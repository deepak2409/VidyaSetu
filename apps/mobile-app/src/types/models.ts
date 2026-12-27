export type UserRole =
  | 'SUPER_ADMIN'
  | 'SCHOOL_ADMIN'
  | 'ACCOUNTANT'
  | 'TEACHER'
  | 'PARENT'
  | 'VENDOR'
  | 'DRIVER';

export interface SchoolTheme {
  id: string;
  slug: string;
  name: string;
  short_name?: string | null;
  primary_color: string;
  secondary_color: string;
  logo_url?: string | null;
  academic_year: string;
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

export interface FeeInvoiceItem {
  id: string;
  invoice_no: string;
  term_label: string;
  description: string;
  amount_paise: number;
  late_fee_paise: number;
  discount_paise: number;
  paid_paise: number;
  balance_paise: number;
  due_date: string;
  status: 'PENDING' | 'PARTIAL' | 'PAID' | 'OVERDUE' | 'CANCELLED';
}

export interface ExamMarkSummary {
  term_id: string;
  term_name: string;
  subject_name: string;
  max_marks: number;
  marks_obtained: number;
  grade: string | null;
}

export interface SiblingChild {
  id: string;
  admission_no: string;
  roll_no: string | null;
  full_name: string;
  class_id: string | null;
  class_name: string | null;
  gender?: 'M' | 'F' | 'O' | null;
  fee_lock_override: boolean;
  transport_route_id: string | null;
  route_code: string | null;
  route_name: string | null;
  stop_name: string | null;
  fees: {
    pendingPaise: number;
    overduePaise: number;
    invoices: FeeInvoiceItem[];
  };
  attendance: {
    presentDays: number;
    absentDays: number;
    totalMarked: number;
    todayStatus: string | null;
  };
  recentMarks: ExamMarkSummary[];
  unacknowledgedHomeworkCount: number;
}

export interface CircularItem {
  id: string;
  title: string;
  body: string;
  target_audience: string;
  is_pinned: boolean;
  published_at: string;
}

export interface TransportTripItem {
  id: string;
  route_id: string;
  route_code: string;
  route_name: string;
  direction: 'MORNING_PICKUP' | 'AFTERNOON_DROP';
  status: 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  last_latitude: string | number | null;
  last_longitude: string | number | null;
  started_at: string | null;
}

export interface ParentHomeResponse {
  school: SchoolTheme | null;
  children: SiblingChild[];
  circulars: CircularItem[];
  transportTripsToday: TransportTripItem[];
}

export interface HomeworkItem {
  id: string;
  class_id: string;
  class_name: string;
  teacher_name: string | null;
  subject: string;
  title: string;
  description: string;
  due_date: string | null;
  attachment_urls: string[];
  student_id?: string;
  student_name?: string;
  acknowledged?: boolean;
  acknowledged_at?: string | null;
  created_at: string;
}

export interface MarketplaceProductItem {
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

export interface TransportStopItem {
  id: string;
  stop_order: number;
  stop_name: string;
  latitude: string | number | null;
  longitude: string | number | null;
  pickup_time: string | null;
  drop_time: string | null;
}

export interface TransportRouteItem {
  id: string;
  route_code: string;
  route_name: string;
  vehicle_number: string;
  driver_name: string | null;
  driver_phone: string | null;
  stops: TransportStopItem[];
}

export interface ClassStudentItem {
  id: string;
  admission_no: string;
  roll_no: string | null;
  full_name: string;
  class_id: string | null;
  class_name: string | null;
  parent_phone: string;
  gender: 'M' | 'F' | 'O' | null;
}
