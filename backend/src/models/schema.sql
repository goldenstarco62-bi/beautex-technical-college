-- Users table for authentication
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  email TEXT UNIQUE NOT NULL,
  password TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('superadmin', 'admin', 'teacher', 'student')),
  status TEXT DEFAULT 'Active' CHECK(status IN ('Active', 'Inactive', 'Suspended', 'Pending Approval')),
  photo TEXT,
  phone TEXT,
  address TEXT,
  bio TEXT,
  must_change_password BOOLEAN DEFAULT 1,
  reset_token TEXT,
  reset_token_expiry DATETIME,
  last_login DATETIME,
  last_seen_at DATETIME,
  can_edit_finance BOOLEAN DEFAULT 0,
  can_edit_students BOOLEAN DEFAULT 0,
  can_issue_certificates BOOLEAN DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Students table
CREATE TABLE IF NOT EXISTS students (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  course TEXT NOT NULL,
  registration_type TEXT CHECK(registration_type IS NULL OR registration_type IN ('Diploma', 'Short Course')),
  programme_id TEXT,
  intake TEXT,
  gpa REAL DEFAULT 0.0,
  status TEXT DEFAULT 'Active' CHECK(status IN ('Active', 'Inactive', 'Graduated')),
  contact TEXT,
  photo TEXT,
  dob DATE,
  address TEXT,
  guardian_name TEXT,
  guardian_contact TEXT,
  blood_group TEXT,
  enrolled_date DATE DEFAULT (date('now')),
  completion_date DATE,
  id_status TEXT DEFAULT 'Not Generated',
  passport_status TEXT DEFAULT 'Not Generated',
  bio TEXT,
  phone TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Courses table
CREATE TABLE IF NOT EXISTS courses (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  department TEXT NOT NULL,
  instructor TEXT NOT NULL,
  duration TEXT,
  enrolled INTEGER DEFAULT 0,
  capacity INTEGER NOT NULL,
  schedule TEXT,
  room TEXT,
  status TEXT DEFAULT 'Active' CHECK(status IN ('Active', 'Inactive')),
  programme_type TEXT NOT NULL DEFAULT 'Short Course' CHECK(programme_type IN ('Diploma', 'Short Course')),
  parent_id TEXT REFERENCES courses(id) ON DELETE SET NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Streams a diploma covers (e.g. Cosmetology -> Beauty Therapy + Hairdressing)
CREATE TABLE IF NOT EXISTS diploma_streams (
  diploma_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  sort_order INTEGER DEFAULT 0,
  PRIMARY KEY (diploma_id, course_id)
);

-- Certificates module
CREATE TABLE IF NOT EXISTS certificates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  certificate_number TEXT UNIQUE NOT NULL,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  programme_id TEXT REFERENCES courses(id) ON DELETE SET NULL,
  category TEXT NOT NULL CHECK(category IN ('Diploma','Certificate','Short Course')),
  student_name TEXT NOT NULL,
  course_name TEXT NOT NULL,
  admission_number TEXT,
  completion_date DATE,
  award_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'Issued' CHECK(status IN ('Issued','Revoked')),
  template_version TEXT,
  issued_by TEXT,
  issued_by_name TEXT,
  revoke_reason TEXT,
  revoked_at DATETIME,
  grade TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_certificates_student ON certificates(student_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_certificates_active ON certificates(student_id, programme_id) WHERE status = 'Issued';

CREATE TABLE IF NOT EXISTS certificate_sequences (
  category TEXT NOT NULL,
  year INTEGER NOT NULL,
  last_number INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (category, year)
);

-- Faculty table
CREATE TABLE IF NOT EXISTS faculty (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  department TEXT NOT NULL,
  position TEXT,
  specialization TEXT,
  courses TEXT, -- JSON array of course names
  contact TEXT,
  photo TEXT,
  passport TEXT, -- Passport number for trainers
  address TEXT,
  bio TEXT,
  phone TEXT,
  status TEXT DEFAULT 'Active' CHECK(status IN ('Active', 'Inactive')),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Attendance table
CREATE TABLE IF NOT EXISTS attendance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id TEXT NOT NULL,
  course TEXT NOT NULL,
  date DATE NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('Present', 'Absent', 'Late', 'Sick', 'Excused')),
  academic_period_id INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  UNIQUE(student_id, course, date)
);

-- Generated attendance PDFs (content is base64; never SELECT it in lists)
CREATE TABLE IF NOT EXISTS attendance_reports (
  id TEXT PRIMARY KEY,
  department TEXT NOT NULL,
  report_date TEXT NOT NULL,
  filename TEXT NOT NULL,
  file_size INTEGER,
  content TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(department, report_date)
);

CREATE INDEX IF NOT EXISTS idx_attendance_reports_created ON attendance_reports(created_at);

-- Daily trainer attendance register
CREATE TABLE IF NOT EXISTS trainer_attendance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  faculty_id TEXT,
  trainer_name TEXT NOT NULL,
  trainer_email TEXT,
  department TEXT,
  date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'Present' CHECK(status IN ('Present', 'Absent', 'Late', 'Sick', 'Excused')),
  notes TEXT,
  marked_by TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Grades table
CREATE TABLE IF NOT EXISTS grades (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id TEXT NOT NULL,
  course TEXT NOT NULL,
  assignment TEXT NOT NULL,
  month TEXT,
  score REAL NOT NULL,
  max_score REAL NOT NULL,
  remarks TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

-- Course Units table (competency-based modules per course)
CREATE TABLE IF NOT EXISTS course_units (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id TEXT NOT NULL,
  name TEXT NOT NULL,
  sort_order INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
);

-- Student Unit Marks table
CREATE TABLE IF NOT EXISTS student_unit_marks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  unit_id INTEGER NOT NULL,
  unit_name TEXT NOT NULL,
  marks REAL,
  grade TEXT CHECK(grade IN ('Distinction', 'Credit', 'Pass', 'Fail')),
  lecturer TEXT,
  recorded_date DATETIME DEFAULT CURRENT_TIMESTAMP,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
  FOREIGN KEY (unit_id) REFERENCES course_units(id) ON DELETE CASCADE,
  UNIQUE(student_id, course_id, unit_id)
);

-- One final exam per student per course (unlocked after every course unit has a mark)
CREATE TABLE IF NOT EXISTS course_final_exams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  marks REAL NOT NULL,
  grade TEXT NOT NULL CHECK(grade IN ('Distinction', 'Credit', 'Pass', 'Fail')),
  examiner TEXT,
  recorded_date DATETIME DEFAULT CURRENT_TIMESTAMP,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
  UNIQUE(student_id, course_id)
);

-- Announcements table
CREATE TABLE IF NOT EXISTS announcements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  author TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('General', 'Academic', 'Facilities', 'Events')),
  priority TEXT NOT NULL CHECK(priority IN ('High', 'Medium', 'Low')),
  date DATE DEFAULT (date('now')),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Sessions (Schedule) table
CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  day TEXT NOT NULL,
  time TEXT NOT NULL,
  course TEXT NOT NULL,
  room TEXT NOT NULL,
  instructor TEXT NOT NULL,
  teacher_email TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);


-- Academic Reports table (Student Performance)
CREATE TABLE IF NOT EXISTS academic_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id TEXT NOT NULL,
  student_name TEXT NOT NULL,
  registration_number TEXT NOT NULL,
  course_unit TEXT NOT NULL,
  trainer_name TEXT NOT NULL,
  trainer_email TEXT NOT NULL,
  reporting_period TEXT NOT NULL, -- e.g., "Week 1", "February"
  
  -- Attendance
  total_lessons INTEGER DEFAULT 0,
  attended_lessons INTEGER DEFAULT 0,
  attendance_percentage REAL DEFAULT 0.0,
  
  -- Theory Assessment
  theory_topics TEXT,
  theory_score REAL,
  theory_remarks TEXT,
  
  -- Practical Assessment
  practical_tasks TEXT,
  equipment_used TEXT,
  skill_level TEXT,
  safety_compliance TEXT,
  
  -- Discipline & Conduct
  discipline_issues TEXT,
  trainer_observations TEXT,
  
  -- Overall
  progress_summary TEXT,
  recommendation TEXT,
  
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Daily Activity Reports
CREATE TABLE IF NOT EXISTS daily_activity_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  report_date DATE NOT NULL,
  reported_by TEXT NOT NULL,
  department TEXT,
  
  -- Attendance Summary
  total_students_expected INTEGER DEFAULT 0,
  total_students_present INTEGER DEFAULT 0,
  total_students_absent INTEGER DEFAULT 0,
  absent_students_list TEXT,
  staff_present INTEGER DEFAULT 0,
  staff_absent INTEGER DEFAULT 0,
  late_arrivals INTEGER DEFAULT 0,
  
  -- Academic Activities
  classes_conducted TEXT,
  topics_covered TEXT,
  practical_sessions TEXT,
  assessments_conducted INTEGER DEFAULT 0,
  total_attendance_percentage REAL DEFAULT 0.0,
  
  -- Administrative Activities
  meetings_held TEXT,
  admissions_registrations TEXT,
  new_enrollments INTEGER DEFAULT 0,
  fees_collection_summary TEXT,
  
  -- Student Affairs
  disciplinary_cases INTEGER DEFAULT 0,
  discipline_issues TEXT,
  student_feedback TEXT,
  counseling_support TEXT,
  
  -- Facilities & Operations
  facilities_issues TEXT,
  equipment_maintenance TEXT,
  cleaning_maintenance TEXT,
  internet_ict_status TEXT,
  
  -- Marketing & Outreach
  inquiries_received INTEGER DEFAULT 0,
  walk_ins INTEGER DEFAULT 0,
  social_media_activities TEXT,
  
  -- Operational Intelligence
  challenges_faced TEXT,
  actions_taken TEXT,
  plans_for_next_day TEXT,
  notable_events TEXT,
  incidents TEXT,
  achievements TEXT,
  additional_notes TEXT,
  
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(report_date, department)
);

-- Weekly Summary Reports
CREATE TABLE IF NOT EXISTS weekly_summary_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  week_start_date DATE NOT NULL,
  week_end_date DATE NOT NULL,
  reported_by TEXT NOT NULL,
  
  -- Aggregated Statistics
  total_classes_conducted INTEGER DEFAULT 0,
  average_attendance REAL DEFAULT 0.0,
  total_assessments INTEGER DEFAULT 0,
  
  -- Student Metrics
  active_students INTEGER DEFAULT 0,
  avg_student_attendance REAL DEFAULT 0.0,
  disciplinary_cases INTEGER DEFAULT 0,
  
  -- Academic Progress
  courses_completed INTEGER DEFAULT 0,
  new_enrollments INTEGER DEFAULT 0,
  
  -- Highlights & Challenges
  key_achievements TEXT,
  challenges_faced TEXT,
  action_items TEXT,
  
  -- Financial (optional for future)
  revenue_collected REAL DEFAULT 0.0,
  
  notes TEXT,
  
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(week_start_date, week_end_date)
);

-- Monthly Summary Reports
CREATE TABLE IF NOT EXISTS monthly_summary_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  month TEXT NOT NULL,
  month_start_date DATE NOT NULL,
  month_end_date DATE NOT NULL,
  reported_by TEXT NOT NULL,
  
  -- Enrollment Statistics
  total_students INTEGER DEFAULT 0,
  new_enrollments INTEGER DEFAULT 0,
  graduations INTEGER DEFAULT 0,
  dropouts INTEGER DEFAULT 0,
  
  -- Academic Performance
  total_classes INTEGER DEFAULT 0,
  average_attendance REAL DEFAULT 0.0,
  total_assessments INTEGER DEFAULT 0,
  average_pass_rate REAL DEFAULT 0.0,
  
  -- Faculty & Staff
  total_faculty INTEGER DEFAULT 0,
  new_hires INTEGER DEFAULT 0,
  faculty_departures INTEGER DEFAULT 0,
  
  -- Financial Summary
  revenue REAL DEFAULT 0.0,
  expenses REAL DEFAULT 0.0,
  
  -- Strategic Overview
  major_achievements TEXT,
  challenges TEXT,
  strategic_initiatives TEXT,
  goals_next_month TEXT,
  
  additional_notes TEXT,
  
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(month_start_date, month_end_date)
);

-- System Settings table
CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value TEXT,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Insert default settings
INSERT OR IGNORE INTO system_settings (key, value) VALUES 
('college_name', 'Beautex Technical College'),
('college_abbr', 'BTC'),
('academic_year', '2025/2026'),
('semester', 'Semester 1'),
('contact_email', 'admin@beautex.edu'),
('maintenance_mode', 'false'),
('student_portal_enabled', 'true'),
('teacher_portal_enabled', 'true'),
('parent_portal_enabled', 'true'),
('allow_registration', 'true'),
('grading_system', 'standard'),
('att_excellent', '95'),
('att_good', '85'),
('att_fair', '75');

-- Audit Logs table
CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_email TEXT NOT NULL,
  action TEXT NOT NULL,
  resource TEXT,
  resource_id TEXT,
  details TEXT,
  ip_address TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Departments table
CREATE TABLE IF NOT EXISTS departments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT UNIQUE NOT NULL,
  head_of_department TEXT,
  description TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Fee Structures table
CREATE TABLE IF NOT EXISTS fee_structures (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id TEXT NOT NULL,
  amount REAL NOT NULL,
  category TEXT NOT NULL, -- e.g., "Tuition", "Exam", "Registration"
  semester TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
);

-- Student Fees table (Summary)
CREATE TABLE IF NOT EXISTS student_fees (
  student_id TEXT PRIMARY KEY,
  total_due REAL DEFAULT 0.0,
  total_paid REAL DEFAULT 0.0,
  balance REAL DEFAULT 0.0,
  last_payment_date DATETIME,
  status TEXT DEFAULT 'Pending' CHECK(status IN ('Paid', 'Partial', 'Pending', 'Overdue')),
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

-- Payments table
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id TEXT NOT NULL,
  amount REAL NOT NULL,
  method TEXT NOT NULL CHECK(method IN ('M-Pesa', 'Bank', 'Cash', 'Bank Transfer', 'Cheque', 'Other')),
  transaction_ref TEXT UNIQUE,
  payment_date DATETIME DEFAULT CURRENT_TIMESTAMP,
  recorded_by TEXT, -- Admin email
  category TEXT DEFAULT 'Tuition Fee',
  semester TEXT,
  academic_year TEXT,
  remarks TEXT,
  status TEXT DEFAULT 'Completed' CHECK(status IN ('Completed', 'Pending', 'Failed')),
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

-- Course Materials table
CREATE TABLE IF NOT EXISTS course_materials (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  file_url TEXT NOT NULL,
  file_name TEXT,
  file_size INTEGER,
  mime_type TEXT,
  uploaded_by TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
);

-- Academic Periods table
CREATE TABLE IF NOT EXISTS academic_periods (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, -- e.g., "Term 1 2026"
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  is_active BOOLEAN DEFAULT 0,
  status TEXT DEFAULT 'Upcoming' CHECK(status IN ('Upcoming', 'Ongoing', 'Completed')),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Interactions (Comments & Reactions)
CREATE TABLE IF NOT EXISTS interactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  user_photo TEXT,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  reactions TEXT, -- JSON string
  parent_id INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (parent_id) REFERENCES interactions(id) ON DELETE CASCADE
);

-- Trainer Daily Reports & Record of Work
CREATE TABLE IF NOT EXISTS trainer_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trainer_id TEXT NOT NULL,
  trainer_name TEXT NOT NULL,
  week_number TEXT NOT NULL,
  report_date DATE NOT NULL,
  daily_report TEXT NOT NULL,
  record_of_work TEXT NOT NULL,
  course_id TEXT,
  status TEXT DEFAULT 'Submitted',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Student Daily Progress Reports
CREATE TABLE IF NOT EXISTS student_daily_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id TEXT NOT NULL,
  student_name TEXT NOT NULL,
  course TEXT NOT NULL,
  report_date DATE NOT NULL,
  topics_covered TEXT,
  trainer_remarks TEXT,
  trainer_name TEXT NOT NULL,
  trainer_email TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

-- Global Units (Stand-alone units)
CREATE TABLE IF NOT EXISTS global_units (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    unit_code TEXT UNIQUE NOT NULL,
    unit_name TEXT NOT NULL,
    description TEXT,
    status TEXT DEFAULT 'Active',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Program Units (Junction mapping units to courses)
CREATE TABLE IF NOT EXISTS program_units (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    course_id TEXT NOT NULL,
    unit_id INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
    FOREIGN KEY (unit_id) REFERENCES global_units(id) ON DELETE CASCADE,
    UNIQUE(course_id, unit_id)
);

-- Assessments Configuration
CREATE TABLE IF NOT EXISTS assessments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    course_id TEXT NOT NULL,
    unit_id INTEGER NOT NULL,
    assessment_name TEXT NOT NULL,
    assessment_type TEXT NOT NULL,
    max_marks REAL NOT NULL,
    weight REAL NOT NULL,
    term TEXT,
    academic_year TEXT,
    status TEXT DEFAULT 'Active',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
    FOREIGN KEY (unit_id) REFERENCES global_units(id) ON DELETE CASCADE
);

-- Assessment Results
CREATE TABLE IF NOT EXISTS assessment_results (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id TEXT NOT NULL,
    course_id TEXT NOT NULL,
    unit_id INTEGER NOT NULL,
    assessment_id INTEGER NOT NULL,
    marks REAL NOT NULL,
    grade TEXT,
    entered_by TEXT,
    status TEXT DEFAULT 'Submitted',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
    FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
    FOREIGN KEY (unit_id) REFERENCES global_units(id) ON DELETE CASCADE,
    FOREIGN KEY (assessment_id) REFERENCES assessments(id) ON DELETE CASCADE,
    UNIQUE(student_id, course_id, unit_id, assessment_id)
);

-- Trainer Unit Assignments
CREATE TABLE IF NOT EXISTS trainer_unit_assignments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trainer_id TEXT NOT NULL,
    course_id TEXT NOT NULL,
    unit_id INTEGER NOT NULL,
    class_id TEXT,
    academic_year TEXT,
    term TEXT,
    status TEXT DEFAULT 'Active',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (unit_id) REFERENCES global_units(id) ON DELETE CASCADE,
    UNIQUE(trainer_id, course_id, unit_id)
);

-- Admissions Module: Applicants
CREATE TABLE IF NOT EXISTS applicants (
    id TEXT PRIMARY KEY,
    applicant_number TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT,
    gender TEXT,
    dob TEXT,
    programme_id TEXT,
    programme_name TEXT,
    intake TEXT,
    registration_type TEXT DEFAULT 'Full-Time',
    prior_school TEXT,
    prior_qualification TEXT,
    guardian_name TEXT,
    guardian_phone TEXT,
    address TEXT,
    source TEXT DEFAULT 'Online',
    status TEXT NOT NULL DEFAULT 'Submitted' CHECK (status IN (
        'Submitted','Under Review','Shortlisted','Offered','Accepted','Enrolled','Rejected','Withdrawn'
    )),
    reviewer_id TEXT,
    reviewer_name TEXT,
    notes TEXT,
    offer_token TEXT UNIQUE,
    offered_at DATETIME,
    offer_expires_at DATETIME,
    decided_at DATETIME,
    converted_student_id TEXT,
    submitted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_applicants_status ON applicants(status);
CREATE INDEX IF NOT EXISTS idx_applicants_intake ON applicants(intake);
CREATE INDEX IF NOT EXISTS idx_applicants_programme ON applicants(programme_id);
CREATE INDEX IF NOT EXISTS idx_applicants_email ON applicants(email);
CREATE INDEX IF NOT EXISTS idx_applicants_submitted ON applicants(submitted_at);

-- Admissions Module: Supporting Documents (content is base64; never SELECT it in lists)
CREATE TABLE IF NOT EXISTS applicant_documents (
    id TEXT PRIMARY KEY,
    applicant_id TEXT NOT NULL,
    doc_type TEXT NOT NULL,
    filename TEXT,
    mime_type TEXT,
    file_size INTEGER,
    content TEXT,
    verified INTEGER DEFAULT 0,
    uploaded_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (applicant_id) REFERENCES applicants(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_applicant_documents_applicant ON applicant_documents(applicant_id);
