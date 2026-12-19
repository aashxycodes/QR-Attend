import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    'placeholder-anon-key';

if (!process.env.NEXT_PUBLIC_SUPABASE_URL || (!process.env.SUPABASE_SERVICE_ROLE_KEY && !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)) {
    console.warn('Warning: Missing NEXT_PUBLIC_SUPABASE_URL or Supabase key environment variables.');
}

const supabase = createClient(supabaseUrl, supabaseKey);

function isMissingColumnError(error: { code?: string; message?: string } | null): boolean {
    if (!error) return false;
    return (
        error.code === '42703' ||
        error.code === 'PGRST204' ||
        (typeof error.message === 'string' && error.message.toLowerCase().includes('column'))
    );
}

// --- Admin / Teacher User helpers ---
export interface User {
    id: string;
    name: string;
    email: string;
    password: string;
    role: string;
    phone?: string;
    institution?: string;
    created_at: string;
}

export async function createUser(id: string, name: string, email: string, hashedPassword: string): Promise<User> {
    const { data, error } = await supabase
        .from('users')
        .insert([{ id, name, email, password: hashedPassword, role: 'teacher' }])
        .select()
        .single();

    if (error) throw error;
    return data as User;
}

export async function getUserByEmail(email: string): Promise<User | undefined> {
    const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('email', email)
        .maybeSingle();

    if (error) {
        console.error('Supabase getUserByEmail error:', error);
        return undefined;
    }
    return data || undefined;
}

export async function getUserById(id: string): Promise<User | undefined> {
    const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('id', id)
        .maybeSingle();

    if (error) {
        console.error('Supabase getUserById error:', error);
        return undefined;
    }
    return data || undefined;
}

// --- Session helpers ---
export interface Session {
    id: string;
    title: string;
    subject?: string;
    description: string;
    target_class?: string;
    target_division?: string;
    target_department?: string;
    target_course?: string;
    creator_id: string;
    status: string;
    expires_at: string | null;
    created_at: string;
}

export async function createSession(
    id: string,
    title: string,
    description: string,
    creatorId: string,
    expiresAt: string | null,
    subject = '',
    targets?: {
        targetClass?: string;
        targetDivision?: string;
        targetDepartment?: string;
        targetCourse?: string;
    }
): Promise<Session> {
    const normalizeTarget = (val?: string) => {
        const trimmed = (val || '').trim();
        return trimmed.toUpperCase() === 'ALL' ? '' : trimmed;
    };

    const fullPayload = {
        id,
        title,
        subject: subject.trim(),
        description,
        target_class: normalizeTarget(targets?.targetClass),
        target_division: normalizeTarget(targets?.targetDivision),
        target_department: normalizeTarget(targets?.targetDepartment),
        target_course: normalizeTarget(targets?.targetCourse),
        creator_id: creatorId,
        expires_at: expiresAt,
        status: 'active',
    };

    let result = await supabase
        .from('sessions_dashboard')
        .insert([fullPayload])
        .select()
        .single();

    if (result.error && isMissingColumnError(result.error)) {
        result = await supabase
            .from('sessions_dashboard')
            .insert([{
                id,
                title,
                subject: subject.trim(),
                description,
                creator_id: creatorId,
                expires_at: expiresAt,
                status: 'active',
            }])
            .select()
            .single();

        if (result.error && isMissingColumnError(result.error)) {
            result = await supabase
                .from('sessions_dashboard')
                .insert([{
                    id,
                    title,
                    description,
                    creator_id: creatorId,
                    expires_at: expiresAt,
                    status: 'active',
                }])
                .select()
                .single();
        }
    }

    if (result.error) throw result.error;
    return result.data as Session;
}

export async function getSessionsByCreator(creatorId: string): Promise<Session[]> {
    const { data, error } = await supabase
        .from('sessions_dashboard')
        .select('*')
        .eq('creator_id', creatorId)
        .order('created_at', { ascending: false });

    if (error) {
        console.error('Supabase getSessionsByCreator error:', error);
        return [];
    }
    return data || [];
}

export async function getSessionById(id: string): Promise<Session | undefined> {
    const { data, error } = await supabase
        .from('sessions_dashboard')
        .select('*')
        .eq('id', id)
        .maybeSingle();

    if (error) {
        console.error('Supabase getSessionById error:', error);
        return undefined;
    }
    return data || undefined;
}

export async function updateSessionStatus(id: string, status: string): Promise<void> {
    const { error } = await supabase
        .from('sessions_dashboard')
        .update({ status })
        .eq('id', id);

    if (error) throw error;
}

export async function deleteSession(id: string): Promise<void> {
    const { error } = await supabase
        .from('sessions_dashboard')
        .delete()
        .eq('id', id);

    if (error) throw error;
}

export async function deleteAllSessionsByCreator(creatorId: string): Promise<number> {
    const { data, error } = await supabase
        .from('sessions_dashboard')
        .delete()
        .eq('creator_id', creatorId)
        .select('id');

    if (error) throw error;
    return data?.length || 0;
}

// --- Attendee helpers ---
export interface Attendee {
    id: string;
    session_id: string;
    student_name: string;
    student_id: string;
    status?: string;
    subject?: string;
    marked_at: string;
}

export async function getAttendeeCount(sessionId: string): Promise<number> {
    const { count, error } = await supabase
        .from('attendees')
        .select('*', { count: 'exact', head: true })
        .eq('session_id', sessionId);

    if (error) return 0;
    return count || 0;
}

export async function getAttendeesBySession(sessionId: string): Promise<Attendee[]> {
    const { data, error } = await supabase
        .from('attendees')
        .select('*')
        .eq('session_id', sessionId)
        .order('marked_at', { ascending: false });

    if (error) {
        console.error('Supabase getAttendeesBySession error:', error);
        return [];
    }
    return (data as Attendee[]) || [];
}

export async function upsertAttendanceStatusByAdmin(
    id: string,
    sessionId: string,
    studentId: string,
    studentName: string,
    status: 'present' | 'absent',
    subject = ''
): Promise<Attendee> {
    const normalizedId = studentId.trim().toUpperCase();
    const { data: existing } = await supabase
        .from('attendees')
        .select('*')
        .eq('session_id', sessionId)
        .eq('student_id', normalizedId)
        .maybeSingle();

    if (existing) {
        let updateRes = await supabase
            .from('attendees')
            .update({ status, student_name: studentName })
            .eq('id', existing.id)
            .select()
            .single();

        if (updateRes.error && isMissingColumnError(updateRes.error)) {
            updateRes = await supabase
                .from('attendees')
                .update({ student_name: studentName })
                .eq('id', existing.id)
                .select()
                .single();
        }
        if (updateRes.error) throw updateRes.error;
        return updateRes.data as Attendee;
    }

    let insertRes = await supabase
        .from('attendees')
        .insert([{
            id,
            session_id: sessionId,
            student_id: normalizedId,
            student_name: studentName,
            status,
            subject,
        }])
        .select()
        .single();

    if (insertRes.error && isMissingColumnError(insertRes.error)) {
        insertRes = await supabase
            .from('attendees')
            .insert([{
                id,
                session_id: sessionId,
                student_id: normalizedId,
                student_name: studentName,
            }])
            .select()
            .single();
    }

    if (insertRes.error) throw insertRes.error;
    return insertRes.data as Attendee;
}

// --- Analytics helpers ---
export async function getTotalSessions(creatorId: string): Promise<number> {
    const { count, error } = await supabase
        .from('sessions_dashboard')
        .select('*', { count: 'exact', head: true })
        .eq('creator_id', creatorId);

    if (error) return 0;
    return count || 0;
}

export async function getTotalAttendees(creatorId: string): Promise<number> {
    const sessions = await getSessionsByCreator(creatorId);
    if (!sessions.length) return 0;
    const sessionIds = sessions.map(s => s.id);

    const { count, error } = await supabase
        .from('attendees')
        .select('*', { count: 'exact', head: true })
        .in('session_id', sessionIds);

    if (error) return 0;
    return count || 0;
}

export async function getSessionsWithCounts(creatorId: string): Promise<(Session & { attendee_count: number })[]> {
    const sessions = await getSessionsByCreator(creatorId);
    const sessionsWithCounts = [];

    for (const session of sessions) {
        const count = await getAttendeeCount(session.id);
        sessionsWithCounts.push({ ...session, attendee_count: count });
    }

    return sessionsWithCounts;
}

export async function getDailyAttendanceTrend(creatorId: string): Promise<{ date: string; count: number }[]> {
    const sessions = await getSessionsByCreator(creatorId);
    if (!sessions.length) return [];
    const sessionIds = sessions.map(s => s.id);

    const { data: attendees, error } = await supabase
        .from('attendees')
        .select('marked_at')
        .in('session_id', sessionIds)
        .order('marked_at', { ascending: false });

    if (error || !attendees) return [];

    const trendMap: Record<string, number> = {};
    attendees.forEach(a => {
        const dateStr = new Date(a.marked_at).toISOString().split('T')[0];
        trendMap[dateStr] = (trendMap[dateStr] || 0) + 1;
    });

    return Object.entries(trendMap)
        .map(([date, count]) => ({ date, count }))
        .slice(0, 14);
}

// --- Central Student Registry helpers ---
export interface RegisteredStudent {
    id: string;
    student_id: string;
    full_name: string;
    class_name: string;
    division: string;
    department: string;
    course: string;
    email?: string;
    created_by?: string | null;
    created_at: string;
}

export interface StudentAccount {
    id: string;
    student_id: string;
    password_hash: string;
    profile_picture?: string | null;
    phone?: string;
    bio?: string;
    reset_token_hash?: string | null;
    reset_token_expires_at?: string | null;
    created_at: string;
}

export function normalizeStudentId(studentId: string): string {
    return studentId.trim().toUpperCase();
}

export async function getRegisteredStudentById(studentId: string): Promise<RegisteredStudent | undefined> {
    const normalized = normalizeStudentId(studentId);
    const { data, error } = await supabase
        .from('students_registry')
        .select('*')
        .ilike('student_id', normalized)
        .maybeSingle();

    if (error) {
        console.error('Supabase getRegisteredStudentById error:', error);
        return undefined;
    }
    return (data as RegisteredStudent) || undefined;
}

export interface RegistryStudentWithStats extends RegisteredStudent {
    has_account: boolean;
    total_classes: number;
    total_present: number;
    total_absent: number;
    attendance_percentage: number;
}

export function hasSessionTargets(session: Session): boolean {
    return Boolean(
        (session.target_class || '').trim() ||
        (session.target_division || '').trim() ||
        (session.target_department || '').trim() ||
        (session.target_course || '').trim()
    );
}

export function doesStudentMatchSession(student: RegisteredStudent, session: Session): boolean {
    const matchField = (target?: string, actual?: string) => {
        const t = (target || '').trim().toLowerCase();
        if (!t || t === 'all') return true;
        return (actual || '').trim().toLowerCase() === t;
    };

    return (
        matchField(session.target_class, student.class_name) &&
        matchField(session.target_division, student.division) &&
        matchField(session.target_department, student.department) &&
        matchField(session.target_course, student.course)
    );
}

export async function getRegistryFilterOptions(): Promise<{
    classes: string[];
    divisions: string[];
    departments: string[];
    courses: string[];
}> {
    const { data } = await supabase
        .from('students_registry')
        .select('class_name, division, department, course');

    const rows = (data || []) as Array<{
        class_name: string;
        division: string;
        department: string;
        course: string;
    }>;

    const uniq = (arr: string[]) =>
        Array.from(new Set(arr.map((v) => v.trim()).filter(Boolean))).sort();

    return {
        classes: uniq(rows.map((r) => r.class_name)),
        divisions: uniq(rows.map((r) => r.division)),
        departments: uniq(rows.map((r) => r.department)),
        courses: uniq(rows.map((r) => r.course)),
    };
}

export async function getStudentsMatchingSession(session: Session): Promise<RegisteredStudent[]> {
    if (!hasSessionTargets(session)) {
        return [];
    }
    const { data, error } = await supabase
        .from('students_registry')
        .select('*')
        .order('student_id', { ascending: true });

    if (error || !data) return [];
    return (data as RegisteredStudent[]).filter((s) => doesStudentMatchSession(s, session));
}

export async function markRemainingClassStudentsAbsent(
    session: Session,
    generateId: () => string
): Promise<number> {
    const expected = await getStudentsMatchingSession(session);
    if (expected.length === 0) return 0;

    const existing = await getAttendeesBySession(session.id);
    const existingIds = new Set(existing.map((a) => normalizeStudentId(a.student_id)));
    const subject = (session.subject || session.title || '').trim();

    let count = 0;
    for (const stu of expected) {
        if (existingIds.has(normalizeStudentId(stu.student_id))) continue;
        await upsertAttendanceStatusByAdmin(
            generateId(),
            session.id,
            stu.student_id,
            stu.full_name,
            'absent',
            subject
        );
        count++;
    }
    return count;
}

export async function listRegisteredStudents(): Promise<RegistryStudentWithStats[]> {
    const [studentsRes, accountsRes, sessionsRes, attendeesRes] = await Promise.all([
        supabase
            .from('students_registry')
            .select('*')
            .order('created_at', { ascending: false }),
        supabase
            .from('student_accounts')
            .select('student_id'),
        supabase
            .from('sessions_dashboard')
            .select('*')
            .order('created_at', { ascending: false }),
        supabase
            .from('attendees')
            .select('*'),
    ]);

    if (studentsRes.error || !studentsRes.data) {
        console.error('Supabase listRegisteredStudents error:', studentsRes.error);
        return [];
    }

    const students = studentsRes.data as RegisteredStudent[];
    const accountSet = new Set((accountsRes.data || []).map((a: { student_id: string }) => normalizeStudentId(a.student_id)));
    const allSessions = (sessionsRes.data || []) as Session[];
    const allAttendees = (attendeesRes.data || []) as Attendee[];

    const attendeesByStudent = new Map<string, Attendee[]>();
    for (const a of allAttendees) {
        const sid = normalizeStudentId(a.student_id);
        const list = attendeesByStudent.get(sid) || [];
        list.push(a);
        attendeesByStudent.set(sid, list);
    }

    return students.map((s) => {
        const studentAttendees = attendeesByStudent.get(normalizeStudentId(s.student_id)) || [];
        const stats = computeStudentAttendanceFromData(s, studentAttendees, allSessions);
        return {
            ...s,
            has_account: accountSet.has(normalizeStudentId(s.student_id)),
            total_classes: stats.totalClasses,
            total_present: stats.totalPresent,
            total_absent: stats.totalAbsent,
            attendance_percentage: stats.attendancePercentage,
        };
    });
}

export async function createRegisteredStudent(input: {
    studentId: string;
    fullName: string;
    className: string;
    division: string;
    department: string;
    course: string;
    email?: string;
    createdBy?: string;
}): Promise<RegisteredStudent> {
    const baseRow = {
        student_id: normalizeStudentId(input.studentId),
        full_name: input.fullName.trim(),
        class_name: input.className.trim(),
        division: input.division.trim(),
        department: input.department.trim(),
        course: input.course.trim(),
        email: (input.email || '').trim().toLowerCase(),
    };

    let result = await supabase
        .from('students_registry')
        .insert([{ ...baseRow, created_by: input.createdBy || null }])
        .select()
        .single();

    // If admin JWT userId isn't in users table (23503 FK), retry with created_by = null
    if (result.error && result.error.code === '23503') {
        result = await supabase
            .from('students_registry')
            .insert([{ ...baseRow, created_by: null }])
            .select()
            .single();
    }

    if (result.error) throw result.error;
    return result.data as RegisteredStudent;
}

export async function bulkImportRegisteredStudents(
    rows: Array<{
        studentId: string;
        fullName: string;
        className: string;
        division: string;
        department: string;
        course: string;
        email?: string;
    }>,
    createdBy: string
): Promise<{ inserted: number; updated: number; skipped: number }> {
    let inserted = 0;
    let updated = 0;
    let skipped = 0;

    for (const row of rows) {
        const sid = normalizeStudentId(row.studentId);
        if (!sid || !row.fullName.trim()) {
            skipped++;
            continue;
        }

        const existing = await getRegisteredStudentById(sid);
        if (existing) {
            const { error } = await supabase
                .from('students_registry')
                .update({
                    full_name: row.fullName.trim(),
                    class_name: row.className.trim() || existing.class_name,
                    division: row.division.trim() || existing.division,
                    department: row.department.trim() || existing.department,
                    course: row.course.trim() || existing.course,
                    email: row.email ? row.email.trim().toLowerCase() : existing.email || '',
                })
                .eq('student_id', sid);
            if (error) skipped++;
            else updated++;
        } else {
            const { error } = await supabase
                .from('students_registry')
                .insert([{
                    student_id: sid,
                    full_name: row.fullName.trim(),
                    class_name: row.className.trim() || 'General',
                    division: row.division.trim() || 'A',
                    department: row.department.trim() || 'General',
                    course: row.course.trim() || 'General',
                    email: (row.email || '').trim().toLowerCase(),
                    created_by: createdBy,
                }]);
            if (error) skipped++;
            else inserted++;
        }
    }

    return { inserted, updated, skipped };
}

export async function updateRegisteredStudent(
    studentId: string,
    updates: Partial<{
        fullName: string;
        className: string;
        division: string;
        department: string;
        course: string;
        email: string;
    }>
): Promise<RegisteredStudent> {
    const payload: Record<string, string> = {};
    if (updates.fullName !== undefined) payload.full_name = updates.fullName.trim();
    if (updates.className !== undefined) payload.class_name = updates.className.trim();
    if (updates.division !== undefined) payload.division = updates.division.trim();
    if (updates.department !== undefined) payload.department = updates.department.trim();
    if (updates.course !== undefined) payload.course = updates.course.trim();
    if (updates.email !== undefined) payload.email = updates.email.trim().toLowerCase();

    const { data, error } = await supabase
        .from('students_registry')
        .update(payload)
        .eq('student_id', normalizeStudentId(studentId))
        .select()
        .single();

    if (error) throw error;
    return data as RegisteredStudent;
}

export async function deleteRegisteredStudent(studentId: string): Promise<void> {
    const { error } = await supabase
        .from('students_registry')
        .delete()
        .eq('student_id', normalizeStudentId(studentId));

    if (error) throw error;
}

// --- Student Account helpers ---
export async function getStudentAccountById(studentId: string): Promise<StudentAccount | undefined> {
    const normalized = normalizeStudentId(studentId);
    const { data, error } = await supabase
        .from('student_accounts')
        .select('*')
        .ilike('student_id', normalized)
        .maybeSingle();

    if (error) {
        console.error('Supabase getStudentAccountById error:', error);
        return undefined;
    }
    return (data as StudentAccount) || undefined;
}

export async function createStudentAccount(studentId: string, passwordHash: string): Promise<StudentAccount> {
    const { data, error } = await supabase
        .from('student_accounts')
        .insert([{
            student_id: normalizeStudentId(studentId),
            password_hash: passwordHash,
        }])
        .select()
        .single();

    if (error) throw error;
    return data as StudentAccount;
}

export async function updateStudentAccountProfile(
    studentId: string,
    updates: {
        profile_picture?: string | null;
        phone?: string;
        bio?: string;
    }
): Promise<StudentAccount> {
    const { data, error } = await supabase
        .from('student_accounts')
        .update(updates)
        .eq('student_id', normalizeStudentId(studentId))
        .select()
        .single();

    if (error) throw error;
    return data as StudentAccount;
}

export async function updateStudentPassword(studentId: string, passwordHash: string): Promise<void> {
    const { error } = await supabase
        .from('student_accounts')
        .update({
            password_hash: passwordHash,
            reset_token_hash: null,
            reset_token_expires_at: null,
        })
        .eq('student_id', normalizeStudentId(studentId));

    if (error) throw error;
}

export async function setStudentResetToken(
    studentId: string,
    resetTokenHash: string,
    expiresAtIso: string
): Promise<void> {
    const { error } = await supabase
        .from('student_accounts')
        .update({
            reset_token_hash: resetTokenHash,
            reset_token_expires_at: expiresAtIso,
        })
        .eq('student_id', normalizeStudentId(studentId));

    if (error) throw error;
}

// --- Student Attendance Aggregation (Real DB records, zero dummy data) ---
export interface StudentAttendanceRecord {
    id: string;
    sessionId: string;
    sessionTitle: string;
    subject: string;
    date: string;
    timestamp: string;
    status: 'present' | 'absent';
    sessionStatus: string;
}

export interface StudentAttendanceOverview {
    totalClasses: number;
    totalPresent: number;
    totalAbsent: number;
    attendancePercentage: number;
    records: StudentAttendanceRecord[];
    monthlySummary: Array<{
        month: string;
        label: string;
        present: number;
        absent: number;
        total: number;
        percentage: number;
    }>;
    subjectSummary: Array<{
        subject: string;
        present: number;
        absent: number;
        total: number;
        percentage: number;
    }>;
}

export function computeStudentAttendanceFromData(
    student: RegisteredStudent | undefined,
    attendeeRows: Attendee[],
    allSessions: Session[]
): StudentAttendanceOverview {
    const sessionMap = new Map<string, Session>();
    for (const s of allSessions) {
        sessionMap.set(s.id, s);
    }

    const records: StudentAttendanceRecord[] = [];
    const seenSessionIds = new Set<string>();

    // 1. Real recorded attendee entries (Present or explicitly marked Absent)
    for (const row of attendeeRows) {
        const session = sessionMap.get(row.session_id);
        const statusValue: 'present' | 'absent' =
            row.status === 'absent' ? 'absent' : 'present';
        const subjectName = (row.subject || session?.subject || session?.title || 'General Session').trim();
        const ts = row.marked_at || session?.created_at || new Date().toISOString();

        seenSessionIds.add(row.session_id);
        records.push({
            id: row.id,
            sessionId: row.session_id,
            sessionTitle: session?.title || 'Attendance Session',
            subject: subjectName,
            date: new Date(ts).toISOString().split('T')[0],
            timestamp: ts,
            status: statusValue,
            sessionStatus: session?.status || 'closed',
        });
    }

    // 2. Closed or expired targeted sessions matching this student's class/division/dept/course -> Absent
    // Untargeted sessions (no target_* set) do NOT auto-mark unrelated students across the college absent.
    const studentRegisteredAt = student?.created_at ? new Date(student.created_at).getTime() : 0;
    const now = Date.now();
    for (const s of allSessions) {
        if (seenSessionIds.has(s.id)) continue;
        if (!student || !hasSessionTargets(s) || !doesStudentMatchSession(student, s)) continue;

        const sessionCreatedMs = new Date(s.created_at).getTime();
        const isExpired = s.expires_at ? now > new Date(s.expires_at).getTime() : false;
        const isEnded = s.status !== 'active' || isExpired;

        if (isEnded && sessionCreatedMs >= studentRegisteredAt) {
            const subjectName = (s.subject || s.title || 'General Session').trim();
            records.push({
                id: `absent-${s.id}`,
                sessionId: s.id,
                sessionTitle: s.title,
                subject: subjectName,
                date: new Date(s.created_at).toISOString().split('T')[0],
                timestamp: s.created_at,
                status: 'absent',
                sessionStatus: isExpired && s.status === 'active' ? 'expired' : s.status,
            });
        }
    }

    records.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    const totalClasses = records.length;
    const totalPresent = records.filter((r) => r.status === 'present').length;
    const totalAbsent = records.filter((r) => r.status === 'absent').length;
    const attendancePercentage =
        totalClasses > 0 ? Math.round((totalPresent / totalClasses) * 1000) / 10 : 0;

    // Monthly summary
    const monthMap = new Map<string, { present: number; absent: number }>();
    const subjectMap = new Map<string, { present: number; absent: number }>();

    for (const r of records) {
        const d = new Date(r.timestamp);
        const monthKey = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
        const m = monthMap.get(monthKey) || { present: 0, absent: 0 };
        if (r.status === 'present') m.present++;
        else m.absent++;
        monthMap.set(monthKey, m);

        const subj = subjectMap.get(r.subject) || { present: 0, absent: 0 };
        if (r.status === 'present') subj.present++;
        else subj.absent++;
        subjectMap.set(r.subject, subj);
    }

    const monthlySummary = Array.from(monthMap.entries())
        .sort(([a], [b]) => (a < b ? 1 : -1))
        .map(([month, counts]) => {
            const total = counts.present + counts.absent;
            const [yr, mo] = month.split('-');
            const label = new Date(Number(yr), Number(mo) - 1, 1).toLocaleDateString('en-US', {
                month: 'short',
                year: 'numeric',
            });
            return {
                month,
                label,
                present: counts.present,
                absent: counts.absent,
                total,
                percentage: total > 0 ? Math.round((counts.present / total) * 1000) / 10 : 0,
            };
        });

    const subjectSummary = Array.from(subjectMap.entries()).map(([subject, counts]) => {
        const total = counts.present + counts.absent;
        return {
            subject,
            present: counts.present,
            absent: counts.absent,
            total,
            percentage: total > 0 ? Math.round((counts.present / total) * 1000) / 10 : 0,
        };
    });

    return {
        totalClasses,
        totalPresent,
        totalAbsent,
        attendancePercentage,
        records,
        monthlySummary,
        subjectSummary,
    };
}

export async function getStudentAttendanceOverview(studentId: string): Promise<StudentAttendanceOverview> {
    const normalized = normalizeStudentId(studentId);

    const [student, attendeesRes, sessionsRes] = await Promise.all([
        getRegisteredStudentById(normalized),
        supabase
            .from('attendees')
            .select('*')
            .ilike('student_id', normalized)
            .order('marked_at', { ascending: false }),
        supabase
            .from('sessions_dashboard')
            .select('*')
            .order('created_at', { ascending: false }),
    ]);

    const attendeeRows = (attendeesRes.data || []) as Attendee[];
    const allSessions = (sessionsRes.data || []) as Session[];

    return computeStudentAttendanceFromData(student, attendeeRows, allSessions);
}
