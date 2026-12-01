-- Users table for authentication
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name TEXT,
  email TEXT UNIQUE NOT NULL,
  password TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('superadmin', 'admin', 'teacher', 'student')),
  status TEXT DEFAULT 'Active' CHECK(status IN ('Active', 'Inactive', 'Suspended', 'Pending Approval')),
  photo TEXT,
  phone TEXT,
  address TEXT,
  bio TEXT,
  must_change_password BOOLEAN DEFAULT TRUE,
  last_login TIMESTAMP,
  last_active TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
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
  gpa DECIMAL DEFAULT 0.0,
  status TEXT DEFAULT 'Active' CHECK(status IN ('Active', 'Inactive', 'Graduated')),
  contact TEXT,
  photo TEXT,
  dob DATE,
  address TEXT,
  guardian_name TEXT,
  guardian_contact TEXT,
  blood_group TEXT,
  enrolled_date DATE DEFAULT CURRENT_DATE,
  completion_date DATE,
  id_status TEXT DEFAULT 'Not Generated',
  passport_status TEXT DEFAULT 'Not Generated',
  bio TEXT,
  phone TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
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
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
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
  id SERIAL PRIMARY KEY,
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
  revoked_at TIMESTAMP,
  hod_name TEXT,
  grade TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_certificates_student ON certificates(student_id);
CREATE INDEX IF NOT EXISTS idx_certificates_category ON certificates(category);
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
  courses TEXT, -- JSON string of course names
  contact TEXT,
  id_number TEXT,
  passport TEXT,
  photo TEXT,
  address TEXT,
  bio TEXT,
  phone TEXT,
  status TEXT DEFAULT 'Active' CHECK(status IN ('Active', 'Inactive')),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Attendance table
CREATE TABLE IF NOT EXISTS attendance (
  id SERIAL PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  course TEXT NOT NULL,
  date DATE NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('Present', 'Absent', 'Late', 'Sick', 'Excused')),
  academic_period_id INTEGER,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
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
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(department, report_date)
);

CREATE INDEX IF NOT EXISTS idx_attendance_reports_created ON attendance_reports(created_at);

-- Daily trainer attendance register
CREATE TABLE IF NOT EXISTS trainer_attendance (
  id SERIAL PRIMARY KEY,
  faculty_id TEXT,
  trainer_name TEXT NOT NULL,
  trainer_email TEXT,
  department TEXT,
  date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'Present' CHECK(status IN ('Present', 'Absent', 'Late', 'Sick', 'Excused')),
  notes TEXT,
  marked_by TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Grades table
CREATE TABLE IF NOT EXISTS grades (
  id SERIAL PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  course TEXT NOT NULL,
  assignment TEXT NOT NULL,
  month TEXT,
  score DECIMAL NOT NULL,
  max_score DECIMAL NOT NULL,
  remarks TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Course Units table (competency-based modules per course)
CREATE TABLE IF NOT EXISTS course_units (
  id SERIAL PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sort_order INTEGER DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Student Unit Marks table
CREATE TABLE IF NOT EXISTS student_unit_marks (
  id SERIAL PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  unit_id INTEGER NOT NULL REFERENCES course_units(id) ON DELETE CASCADE,
  unit_name TEXT NOT NULL,
  marks REAL,
  grade TEXT CHECK(grade IN ('Distinction', 'Credit', 'Pass', 'Fail')),
  lecturer TEXT,
  recorded_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(student_id, course_id, unit_id)
);

-- One final exam per student per course (unlocked after every course unit has a mark)
CREATE TABLE IF NOT EXISTS course_final_exams (
  id SERIAL PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  marks REAL NOT NULL,
  grade TEXT NOT NULL CHECK(grade IN ('Distinction', 'Credit', 'Pass', 'Fail')),
  examiner TEXT,
  recorded_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(student_id, course_id)
);


-- Announcements table
CREATE TABLE IF NOT EXISTS announcements (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  author TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('General', 'Academic', 'Facilities', 'Events')),
  priority TEXT NOT NULL CHECK(priority IN ('High', 'Medium', 'Low')),
  date DATE DEFAULT CURRENT_DATE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Sessions (Schedule) table
CREATE TABLE IF NOT EXISTS sessions (
  id SERIAL PRIMARY KEY,
  day TEXT NOT NULL,
  time TEXT NOT NULL,
  course TEXT NOT NULL,
  room TEXT NOT NULL,
  instructor TEXT NOT NULL,
  teacher_email TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Academic Reports table (Student Performance)
CREATE TABLE IF NOT EXISTS academic_reports (
  id SERIAL PRIMARY KEY,
  student_id TEXT NOT NULL,
  student_name TEXT NOT NULL,
  registration_number TEXT NOT NULL,
  course_unit TEXT NOT NULL,
  trainer_name TEXT NOT NULL,
  trainer_email TEXT NOT NULL,
  report_date DATE,
  reporting_period TEXT NOT NULL,
  total_lessons INTEGER DEFAULT 0,
  attended_lessons INTEGER DEFAULT 0,
  attendance_percentage DECIMAL DEFAULT 0.0,
  theory_topics TEXT,
  theory_score DECIMAL,
  theory_remarks TEXT,
  practical_tasks TEXT,
  equipment_used TEXT, Skill_level TEXT,
  safety_compliance TEXT,
  discipline_issues TEXT,
  trainer_observations TEXT,
  progress_summary TEXT,
  recommendation TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Daily Activity Reports
CREATE TABLE IF NOT EXISTS daily_activity_reports (
  id SERIAL PRIMARY KEY,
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
  total_attendance_percentage DECIMAL DEFAULT 0.0,
  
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
  
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(report_date, department)
);

-- Weekly Summary Reports
CREATE TABLE IF NOT EXISTS weekly_summary_reports (
  id SERIAL PRIMARY KEY,
  week_start_date DATE NOT NULL,
  week_end_date DATE NOT NULL,
  reported_by TEXT NOT NULL,
  total_classes_conducted INTEGER DEFAULT 0,
  average_attendance DECIMAL DEFAULT 0.0,
  total_assessments INTEGER DEFAULT 0,
  active_students INTEGER DEFAULT 0,
  avg_student_attendance DECIMAL DEFAULT 0.0,
  disciplinary_cases INTEGER DEFAULT 0,
  courses_completed INTEGER DEFAULT 0,
  new_enrollments INTEGER DEFAULT 0,
  key_achievements TEXT,
  challenges_faced TEXT,
  action_items TEXT,
  revenue_collected DECIMAL DEFAULT 0.0,
  notes TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(week_start_date, week_end_date)
);

-- Monthly Summary Reports
CREATE TABLE IF NOT EXISTS monthly_summary_reports (
  id SERIAL PRIMARY KEY,
  month TEXT NOT NULL,
  month_start_date DATE NOT NULL,
  month_end_date DATE NOT NULL,
  reported_by TEXT NOT NULL,
  total_students INTEGER DEFAULT 0,
  new_enrollments INTEGER DEFAULT 0,
  graduations INTEGER DEFAULT 0,
  dropouts INTEGER DEFAULT 0,
  total_classes INTEGER DEFAULT 0,
  average_attendance DECIMAL DEFAULT 0.0,
  total_assessments INTEGER DEFAULT 0,
  average_pass_rate DECIMAL DEFAULT 0.0,
  total_faculty INTEGER DEFAULT 0,
  new_hires INTEGER DEFAULT 0,
  faculty_departures INTEGER DEFAULT 0,
  revenue DECIMAL DEFAULT 0.0,
  expenses DECIMAL DEFAULT 0.0,
  major_achievements TEXT,
  challenges TEXT,
  strategic_initiatives TEXT,
  goals_next_month TEXT,
  additional_notes TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(month_start_date, month_end_date)
);

-- Departments
CREATE TABLE IF NOT EXISTS departments (
  id SERIAL PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  head_of_department TEXT,
  description TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Academic Periods
CREATE TABLE IF NOT EXISTS academic_periods (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  is_active BOOLEAN DEFAULT FALSE,
  status TEXT DEFAULT 'Upcoming' CHECK(status IN ('Upcoming', 'Ongoing', 'Completed')),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Fee Structures
CREATE TABLE IF NOT EXISTS fee_structures (
  id SERIAL PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id),
  amount DECIMAL NOT NULL,
  category TEXT NOT NULL,
  semester TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Student Fees
CREATE TABLE IF NOT EXISTS student_fees (
  student_id TEXT PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
  total_due DECIMAL DEFAULT 0.0,
  total_paid DECIMAL DEFAULT 0.0,
  balance DECIMAL DEFAULT 0.0,
  last_payment_date TIMESTAMP,
  status TEXT DEFAULT 'Pending' CHECK(status IN ('Paid', 'Partial', 'Pending', 'Overdue')),
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Payments
CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  amount DECIMAL NOT NULL,
  method TEXT NOT NULL,
  transaction_ref TEXT UNIQUE,
  payment_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  recorded_by TEXT,
  category TEXT DEFAULT 'Tuition Fee',
  semester TEXT,
  academic_year TEXT,
  remarks TEXT,
  status TEXT DEFAULT 'Completed'
);

-- Course Materials
CREATE TABLE IF NOT EXISTS course_materials (
  id SERIAL PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  file_url TEXT NOT NULL,
  file_name TEXT,
  file_size INTEGER,
  mime_type TEXT,
  uploaded_by TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- System Settings
CREATE TABLE IF NOT EXISTS system_settings (
    key TEXT PRIMARY KEY,
    value TEXT,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id SERIAL PRIMARY KEY,
  user_email TEXT NOT NULL,
  action TEXT NOT NULL,
  resource TEXT NOT NULL,
  resource_id TEXT,
  details TEXT,
  ip_address TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Insert default settings
INSERT INTO system_settings (key, value) VALUES 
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
('grading_system', 'standard')
ON CONFLICT (key) DO NOTHING;

-- Interactions (Comments & Reactions)
CREATE TABLE IF NOT EXISTS interactions (
  id SERIAL PRIMARY KEY,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  user_photo TEXT,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  reactions TEXT, -- JSON string
  parent_id INTEGER REFERENCES interactions(id) ON DELETE CASCADE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Trainer Daily Reports & Record of Work
CREATE TABLE IF NOT EXISTS trainer_reports (
  id SERIAL PRIMARY KEY,
  trainer_id TEXT NOT NULL,
  trainer_name TEXT NOT NULL,
  week_number TEXT NOT NULL,
  report_date DATE NOT NULL,
  daily_report TEXT NOT NULL,
  record_of_work TEXT NOT NULL,
  course_id TEXT,
  status TEXT DEFAULT 'Submitted',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Student Daily Progress Reports
CREATE TABLE IF NOT EXISTS student_daily_reports (
  id SERIAL PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  student_name TEXT NOT NULL,
  course TEXT NOT NULL,
  report_date DATE NOT NULL,
  topics_covered TEXT,
  trainer_remarks TEXT,
  trainer_name TEXT NOT NULL,
  trainer_email TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Global Units (Stand-alone units)
CREATE TABLE IF NOT EXISTS global_units (
    id SERIAL PRIMARY KEY,
    unit_code TEXT UNIQUE NOT NULL,
    unit_name TEXT NOT NULL,
    description TEXT,
    status TEXT DEFAULT 'Active',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Program Units (Junction mapping units to courses)
CREATE TABLE IF NOT EXISTS program_units (
    id SERIAL PRIMARY KEY,
    course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    unit_id INTEGER NOT NULL REFERENCES global_units(id) ON DELETE CASCADE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(course_id, unit_id)
);

-- Assessments Configuration
CREATE TABLE IF NOT EXISTS assessments (
    id SERIAL PRIMARY KEY,
    course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    unit_id INTEGER NOT NULL REFERENCES global_units(id) ON DELETE CASCADE,
    assessment_name TEXT NOT NULL,
    assessment_type TEXT NOT NULL,
    max_marks DECIMAL NOT NULL,
    weight DECIMAL NOT NULL,
    term TEXT,
    academic_year TEXT,
    status TEXT DEFAULT 'Active',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Assessment Results
CREATE TABLE IF NOT EXISTS assessment_results (
    id SERIAL PRIMARY KEY,
    student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    unit_id INTEGER NOT NULL REFERENCES global_units(id) ON DELETE CASCADE,
    assessment_id INTEGER NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
    marks DECIMAL NOT NULL,
    grade TEXT,
    entered_by TEXT,
    status TEXT DEFAULT 'Submitted',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(student_id, course_id, unit_id, assessment_id)
);

-- Trainer Unit Assignments
CREATE TABLE IF NOT EXISTS trainer_unit_assignments (
    id SERIAL PRIMARY KEY,
    trainer_id TEXT NOT NULL,
    course_id TEXT NOT NULL,
    unit_id INTEGER NOT NULL REFERENCES global_units(id) ON DELETE CASCADE,
    class_id TEXT,
    academic_year TEXT,
    term TEXT,
    status TEXT DEFAULT 'Active',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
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
    dob DATE,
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
    offered_at TIMESTAMP,
    offer_expires_at TIMESTAMP,
    decided_at TIMESTAMP,
    converted_student_id TEXT,
    submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_applicants_status ON applicants(status);
CREATE INDEX IF NOT EXISTS idx_applicants_intake ON applicants(intake);
CREATE INDEX IF NOT EXISTS idx_applicants_programme ON applicants(programme_id);
CREATE INDEX IF NOT EXISTS idx_applicants_email ON applicants(email);
CREATE INDEX IF NOT EXISTS idx_applicants_submitted ON applicants(submitted_at);

-- Admissions Module: Supporting Documents (content is base64; never SELECT it in lists)
CREATE TABLE IF NOT EXISTS applicant_documents (
    id TEXT PRIMARY KEY,
    applicant_id TEXT NOT NULL REFERENCES applicants(id) ON DELETE CASCADE,
    doc_type TEXT NOT NULL,
    filename TEXT,
    mime_type TEXT,
    file_size INTEGER,
    content TEXT,
    verified BOOLEAN DEFAULT FALSE,
    uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_applicant_documents_applicant ON applicant_documents(applicant_id);
