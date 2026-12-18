# Supabase Unified Schema Migration

Run these SQL commands in **Supabase Dashboard -> SQL Editor**.
All additions use `IF NOT EXISTS` / `CREATE TABLE IF NOT EXISTS` so existing `users`, `sessions_dashboard`, and `attendees` records are preserved.

### 1. Users Table (Administrators / Teachers)
```sql
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  email text UNIQUE NOT NULL,
  password text NOT NULL,
  role text NOT NULL DEFAULT 'teacher',
  phone text DEFAULT '',
  institution text DEFAULT '',
  created_at timestamptz DEFAULT now()
);

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS phone text DEFAULT '',
  ADD COLUMN IF NOT EXISTS institution text DEFAULT '';
```

### 2. Dashboard Sessions Table
```sql
CREATE TABLE IF NOT EXISTS sessions_dashboard (
  id uuid PRIMARY KEY,
  title text NOT NULL,
  subject text DEFAULT '',
  description text DEFAULT '',
  target_class text DEFAULT '',
  target_division text DEFAULT '',
  target_department text DEFAULT '',
  target_course text DEFAULT '',
  creator_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'active',
  expires_at timestamptz,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE sessions_dashboard
  ADD COLUMN IF NOT EXISTS subject text DEFAULT '',
  ADD COLUMN IF NOT EXISTS target_class text DEFAULT '',
  ADD COLUMN IF NOT EXISTS target_division text DEFAULT '',
  ADD COLUMN IF NOT EXISTS target_department text DEFAULT '',
  ADD COLUMN IF NOT EXISTS target_course text DEFAULT '';
```

### 3. Central Pre-Registered Student Registry (Admin-managed)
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

### 4. Student Portal Accounts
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
  created_at timestamptz DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_student_accounts_student_id ON student_accounts (student_id);
```

### 5. Attendees Table (Unified Attendance Records)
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
  marked_at timestamptz DEFAULT now(),
  UNIQUE(session_id, student_id)
);

ALTER TABLE attendees
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'present',
  ADD COLUMN IF NOT EXISTS subject text DEFAULT '',
  ADD COLUMN IF NOT EXISTS device_hash text,
  ADD COLUMN IF NOT EXISTS ip_address text;

CREATE UNIQUE INDEX IF NOT EXISTS unique_device_session ON attendees (session_id, device_hash)
WHERE device_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_attendees_student_id ON attendees (student_id);
```

### 6. Fix Row Level Security (RLS) for Server-Side Access
Because the Next.js API routes and Express backend authenticate users with your app's own JWTs (not Supabase Auth), Supabase blocks requests using the `anon` key if RLS is turned on without policies.

Run this in **Supabase SQL Editor** to disable RLS on these tables (or set `SUPABASE_SERVICE_ROLE_KEY` in your Vercel & Render server environment variables):
```sql
ALTER TABLE users DISABLE ROW LEVEL SECURITY;
ALTER TABLE sessions_dashboard DISABLE ROW LEVEL SECURITY;
ALTER TABLE students_registry DISABLE ROW LEVEL SECURITY;
ALTER TABLE student_accounts DISABLE ROW LEVEL SECURITY;
ALTER TABLE attendees DISABLE ROW LEVEL SECURITY;
```
