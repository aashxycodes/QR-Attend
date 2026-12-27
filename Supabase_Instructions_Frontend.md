# Supabase Unified Schema Migration

Run these SQL commands in **Supabase Dashboard -> SQL Editor**.
All additions use `IF NOT EXISTS` / `CREATE TABLE IF NOT EXISTS` so existing `users`, `sessions_dashboard`, and `attendees` records are preserved.

### 1. Subjects Table (Centralized Subject Catalog)
```sql
CREATE TABLE IF NOT EXISTS subjects (
  id uuid PRIMARY KEY,
  subject_name text NOT NULL,
  subject_code text UNIQUE NOT NULL,
  created_by uuid,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_subjects_code_lower ON subjects (lower(subject_code));
```

### 2. Users Table (Administrators / Teachers)
```sql
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  email text UNIQUE NOT NULL,
  password text NOT NULL,
  role text NOT NULL DEFAULT 'admin',
  teacher_id text UNIQUE,
  assigned_subject_id uuid REFERENCES subjects(id) ON DELETE RESTRICT,
  department text DEFAULT '',
  phone text DEFAULT '',
  institution text DEFAULT '',
  bio text DEFAULT '',
  profile_picture text,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS teacher_id text UNIQUE,
  ADD COLUMN IF NOT EXISTS assigned_subject_id uuid REFERENCES subjects(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS department text DEFAULT '',
  ADD COLUMN IF NOT EXISTS phone text DEFAULT '',
  ADD COLUMN IF NOT EXISTS institution text DEFAULT '',
  ADD COLUMN IF NOT EXISTS bio text DEFAULT '',
  ADD COLUMN IF NOT EXISTS profile_picture text,
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES users(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_teacher_id ON users (teacher_id)
WHERE teacher_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_users_assigned_subject_id ON users (assigned_subject_id);
```

### 3. Dashboard Sessions Table
```sql
CREATE TABLE IF NOT EXISTS sessions_dashboard (
  id uuid PRIMARY KEY,
  title text NOT NULL,
  subject_id uuid REFERENCES subjects(id) ON DELETE RESTRICT,
  subject text DEFAULT '',
  subject_code text DEFAULT '',
  description text DEFAULT '',
  target_class text DEFAULT '',
  target_division text DEFAULT '',
  target_department text DEFAULT '',
  target_course text DEFAULT '',
  timetable_entry_id uuid,
  timetable_override_id uuid,
  lecture_date date,
  start_time text DEFAULT '',
  end_time text DEFAULT '',
  room text DEFAULT '',
  creator_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'active',
  opened_at timestamptz,
  closed_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE sessions_dashboard
  ADD COLUMN IF NOT EXISTS subject_id uuid REFERENCES subjects(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS subject text DEFAULT '',
  ADD COLUMN IF NOT EXISTS subject_code text DEFAULT '',
  ADD COLUMN IF NOT EXISTS target_class text DEFAULT '',
  ADD COLUMN IF NOT EXISTS target_division text DEFAULT '',
  ADD COLUMN IF NOT EXISTS target_department text DEFAULT '',
  ADD COLUMN IF NOT EXISTS target_course text DEFAULT '',
  ADD COLUMN IF NOT EXISTS timetable_entry_id uuid,
  ADD COLUMN IF NOT EXISTS timetable_override_id uuid,
  ADD COLUMN IF NOT EXISTS lecture_date date,
  ADD COLUMN IF NOT EXISTS start_time text DEFAULT '',
  ADD COLUMN IF NOT EXISTS end_time text DEFAULT '',
  ADD COLUMN IF NOT EXISTS room text DEFAULT '',
  ADD COLUMN IF NOT EXISTS opened_at timestamptz,
  ADD COLUMN IF NOT EXISTS closed_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_sessions_creator_date ON sessions_dashboard (creator_id, lecture_date);
CREATE INDEX IF NOT EXISTS idx_sessions_subject_id ON sessions_dashboard (subject_id);
```

### 4. Central Pre-Registered Student Registry (Admin-managed)
Students cannot create records here. They can only register an account if their `student_id` and `full_name` match a row in this table.
```sql
CREATE TABLE IF NOT EXISTS students_registry (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  student_id text UNIQUE NOT NULL,
  full_name text NOT NULL,
  class_name text NOT NULL,
  division text NOT NULL,
  department text NOT NULL,
  course text NOT NULL,
  email text DEFAULT '',
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_students_registry_student_id ON students_registry (student_id);
```

### 5. Student Portal Accounts
```sql
CREATE TABLE IF NOT EXISTS student_accounts (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  student_id text UNIQUE NOT NULL REFERENCES students_registry(student_id) ON DELETE CASCADE,
  password_hash text NOT NULL,
  profile_picture text,
  phone text DEFAULT '',
  bio text DEFAULT '',
  reset_token_hash text,
  reset_token_expires_at timestamptz,
  face_descriptor jsonb,
  face_registered_at timestamptz,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE student_accounts
  ADD COLUMN IF NOT EXISTS face_descriptor jsonb,
  ADD COLUMN IF NOT EXISTS face_registered_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS idx_student_accounts_student_id ON student_accounts (student_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_student_accounts_student_id_lower ON student_accounts (lower(student_id));
CREATE INDEX IF NOT EXISTS idx_student_accounts_face_registered ON student_accounts (student_id)
WHERE face_descriptor IS NOT NULL;
```

### 6. Attendees Table (Unified Attendance Records)
```sql
CREATE TABLE IF NOT EXISTS attendees (
  id uuid PRIMARY KEY,
  session_id uuid NOT NULL REFERENCES sessions_dashboard(id) ON DELETE CASCADE,
  student_name text NOT NULL,
  student_id text NOT NULL,
  status text NOT NULL DEFAULT 'present',
  subject text DEFAULT '',
  device_hash text,
  ip_address text,
  verification_method text DEFAULT 'QR + Face Biometric',
  marked_at timestamptz DEFAULT now(),
  UNIQUE(session_id, student_id)
);

ALTER TABLE attendees
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'present',
  ADD COLUMN IF NOT EXISTS subject text DEFAULT '',
  ADD COLUMN IF NOT EXISTS device_hash text,
  ADD COLUMN IF NOT EXISTS ip_address text,
  ADD COLUMN IF NOT EXISTS verification_method text DEFAULT 'QR + Face Biometric';

CREATE UNIQUE INDEX IF NOT EXISTS unique_device_session ON attendees (session_id, device_hash)
WHERE device_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_attendees_student_id ON attendees (student_id);
```

### 7. Teacher Timetables, Entries & Date-Wise Overrides
```sql
CREATE TABLE IF NOT EXISTS timetables (
  id uuid PRIMARY KEY,
  teacher_id uuid UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS timetable_entries (
  id uuid PRIMARY KEY,
  timetable_id uuid NOT NULL REFERENCES timetables(id) ON DELETE CASCADE,
  teacher_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day_of_week text NOT NULL,
  subject_id uuid REFERENCES subjects(id) ON DELETE RESTRICT,
  subject text NOT NULL,
  subject_code text DEFAULT '',
  class_name text NOT NULL,
  division text NOT NULL,
  start_time text NOT NULL,
  end_time text NOT NULL,
  room text DEFAULT '',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE timetable_entries
  ADD COLUMN IF NOT EXISTS subject_id uuid REFERENCES subjects(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_timetable_entries_teacher_day ON timetable_entries (teacher_id, day_of_week);

CREATE TABLE IF NOT EXISTS timetable_overrides (
  id uuid PRIMARY KEY,
  teacher_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  timetable_entry_id uuid REFERENCES timetable_entries(id) ON DELETE CASCADE,
  override_date date NOT NULL,
  action text NOT NULL CHECK (action IN ('extra', 'cancel', 'reschedule')),
  subject_id uuid REFERENCES subjects(id) ON DELETE RESTRICT,
  subject text DEFAULT '',
  subject_code text DEFAULT '',
  class_name text DEFAULT '',
  division text DEFAULT '',
  start_time text DEFAULT '',
  end_time text DEFAULT '',
  room text DEFAULT '',
  notes text DEFAULT '',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE timetable_overrides
  ADD COLUMN IF NOT EXISTS subject_id uuid REFERENCES subjects(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_timetable_overrides_teacher_date ON timetable_overrides (teacher_id, override_date);
```

### 8. Absence Email Notification Log (Deduplication for Brevo)
```sql
CREATE TABLE IF NOT EXISTS absence_notifications (
  id uuid PRIMARY KEY,
  session_id uuid NOT NULL REFERENCES sessions_dashboard(id) ON DELETE CASCADE,
  student_id text NOT NULL,
  recipient_email text NOT NULL,
  provider text NOT NULL DEFAULT 'brevo',
  status text NOT NULL DEFAULT 'sent',
  provider_message_id text,
  error_message text,
  sent_at timestamptz DEFAULT now(),
  UNIQUE(session_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_absence_notifications_session ON absence_notifications (session_id);
```

### 9. Row Level Security (RLS) for Server-Side Access (Important!)
Because the Next.js API routes and Express backend authenticate users with your app's own JWTs (not Supabase Auth), **do not rely on the public `NEXT_PUBLIC_SUPABASE_ANON_KEY` with RLS disabled in production**, since `NEXT_PUBLIC_*` keys are exposed in browser JavaScript.

**Recommended Production Setup (Secure):**
1. Keep Row Level Security **ENABLED** on all tables (with no public/anon policies) so direct browser/API access with the `anon` key is blocked:
```sql
ALTER TABLE subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions_dashboard ENABLE ROW LEVEL SECURITY;
ALTER TABLE students_registry ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendees ENABLE ROW LEVEL SECURITY;
ALTER TABLE timetables ENABLE ROW LEVEL SECURITY;
ALTER TABLE timetable_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE timetable_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE absence_notifications ENABLE ROW LEVEL SECURITY;
```
2. Set `SUPABASE_SERVICE_ROLE_KEY` in your **server-only** environment variables (Vercel & Render — never prefix with `NEXT_PUBLIC_`).

*(Local dev fallback only, if not using `SUPABASE_SERVICE_ROLE_KEY`:)*
```sql
-- Only for local testing without SUPABASE_SERVICE_ROLE_KEY:
-- ALTER TABLE users DISABLE ROW LEVEL SECURITY;
```
