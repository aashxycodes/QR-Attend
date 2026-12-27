import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';
import {
    isBrevoEmailConfigured,
    isValidEmailAddress,
    sendAbsenceAlertEmail,
} from './email';
import { institutionDateTimeToUtcDate } from './timetable';
import { validateFaceDescriptor } from './faceAuth';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    'placeholder-anon-key';

if (!process.env.NEXT_PUBLIC_SUPABASE_URL || (!process.env.SUPABASE_SERVICE_ROLE_KEY && !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)) {
    console.warn('Warning: Missing NEXT_PUBLIC_SUPABASE_URL or Supabase key environment variables.');
} else if (process.env.NODE_ENV === 'production' && !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error('SECURITY WARNING: SUPABASE_SERVICE_ROLE_KEY is not set in production. Server queries should not rely on the public anon key.');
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

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
    if (!error) return false;
    return (
        error.code === '42P01' ||
        error.code === 'PGRST205' ||
        (typeof error.message === 'string' && error.message.toLowerCase().includes('does not exist'))
    );
}

// --- Centralized Subject helpers ---
export interface SubjectRecord {
    id: string;
    subject_name: string;
    subject_code: string;
    created_by?: string | null;
    created_at: string;
    updated_at: string;
}

export interface SubjectWithUsage extends SubjectRecord {
    assigned_teacher_count: number;
    timetable_refs_count: number;
    session_refs_count: number;
    in_use: boolean;
}

export function normalizeSubjectCode(code: string): string {
    return code.trim().toUpperCase();
}

export async function getSubjectById(id: string): Promise<SubjectRecord | undefined> {
    if (!id) return undefined;
    const { data, error } = await supabase
        .from('subjects')
        .select('*')
        .eq('id', id)
        .maybeSingle();

    if (error) {
        if (!isMissingTableError(error)) {
            console.error('Supabase getSubjectById error:', error);
        }
        return undefined;
    }
    return (data as SubjectRecord) || undefined;
}

export async function getSubjectByCode(code: string): Promise<SubjectRecord | undefined> {
    const normalized = normalizeSubjectCode(code);
    if (!normalized) return undefined;
    const { data, error } = await supabase
        .from('subjects')
        .select('*')
        .ilike('subject_code', normalized)
        .maybeSingle();

    if (error) {
        if (!isMissingTableError(error)) {
            console.error('Supabase getSubjectByCode error:', error);
        }
        return undefined;
    }
    return (data as SubjectRecord) || undefined;
}

export async function listSubjects(): Promise<SubjectWithUsage[]> {
    const [subjectsRes, teachersRes, ttRes, ovRes, sessRes] = await Promise.all([
        supabase.from('subjects').select('*').order('subject_name', { ascending: true }),
        supabase.from('users').select('id, assigned_subject_id').not('teacher_id', 'is', null),
        supabase.from('timetable_entries').select('subject_id, subject_code, subject'),
        supabase.from('timetable_overrides').select('subject_id, subject_code, subject'),
        supabase.from('sessions_dashboard').select('subject_id, subject_code, subject'),
    ]);

    if (subjectsRes.error) {
        if (!isMissingTableError(subjectsRes.error)) {
            console.error('Supabase listSubjects error:', subjectsRes.error);
        }
        return [];
    }

    const subjects = (subjectsRes.data || []) as SubjectRecord[];
    let teacherRows: Array<{ id: string; assigned_subject_id?: string | null }> = [];
    if (!teachersRes.error && teachersRes.data) {
        teacherRows = teachersRes.data as Array<{ id: string; assigned_subject_id?: string | null }>;
    }

    const safeRows = <T,>(res: { data: unknown; error: unknown }): T[] =>
        !res.error && Array.isArray(res.data) ? (res.data as T[]) : [];

    type RefRow = { subject_id?: string | null; subject_code?: string | null; subject?: string | null };
    const ttRows = safeRows<RefRow>(ttRes);
    const ovRows = safeRows<RefRow>(ovRes);
    const sessRows = safeRows<RefRow>(sessRes);

    const matchesSubject = (row: RefRow, subj: SubjectRecord) => {
        if (row.subject_id && row.subject_id === subj.id) return true;
        const codeNorm = normalizeSubjectCode(row.subject_code || '');
        if (codeNorm && codeNorm === normalizeSubjectCode(subj.subject_code)) return true;
        const nameNorm = (row.subject || '').trim().toLowerCase();
        if (nameNorm && nameNorm === subj.subject_name.trim().toLowerCase()) return true;
        return false;
    };

    return subjects.map((subj) => {
        const assignedTeachers = teacherRows.filter((t) => t.assigned_subject_id === subj.id).length;
        const timetableRefs =
            ttRows.filter((r) => matchesSubject(r, subj)).length +
            ovRows.filter((r) => matchesSubject(r, subj)).length;
        const sessionRefs = sessRows.filter((r) => matchesSubject(r, subj)).length;

        return {
            ...subj,
            assigned_teacher_count: assignedTeachers,
            timetable_refs_count: timetableRefs,
            session_refs_count: sessionRefs,
            in_use: assignedTeachers > 0 || timetableRefs > 0 || sessionRefs > 0,
        };
    });
}

export async function createSubject(input: {
    id: string;
    subjectName: string;
    subjectCode: string;
    createdBy?: string | null;
}): Promise<SubjectRecord> {
    const nowIso = new Date().toISOString();
    const row = {
        id: input.id,
        subject_name: input.subjectName.trim(),
        subject_code: normalizeSubjectCode(input.subjectCode),
        created_by: input.createdBy || null,
        created_at: nowIso,
        updated_at: nowIso,
    };

    const { data, error } = await supabase
        .from('subjects')
        .insert([row])
        .select()
        .single();

    if (error) throw error;
    return data as SubjectRecord;
}

export async function updateSubject(
    id: string,
    input: { subjectName?: string; subjectCode?: string }
): Promise<SubjectRecord> {
    const payload: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
    };
    if (input.subjectName !== undefined) payload.subject_name = input.subjectName.trim();
    if (input.subjectCode !== undefined) payload.subject_code = normalizeSubjectCode(input.subjectCode);

    const { data, error } = await supabase
        .from('subjects')
        .update(payload)
        .eq('id', id)
        .select()
        .single();

    if (error) throw error;
    return data as SubjectRecord;
}

export async function getSubjectUsageSummary(id: string): Promise<{
    subject: SubjectRecord | undefined;
    assignedTeachers: number;
    timetableRefs: number;
    sessionRefs: number;
    totalRefs: number;
}> {
    const subject = await getSubjectById(id);
    if (!subject) {
        return { subject: undefined, assignedTeachers: 0, timetableRefs: 0, sessionRefs: 0, totalRefs: 0 };
    }
    const all = await listSubjects();
    const match = all.find((s) => s.id === id);
    const assignedTeachers = match?.assigned_teacher_count || 0;
    const timetableRefs = match?.timetable_refs_count || 0;
    const sessionRefs = match?.session_refs_count || 0;
    return {
        subject,
        assignedTeachers,
        timetableRefs,
        sessionRefs,
        totalRefs: assignedTeachers + timetableRefs + sessionRefs,
    };
}

export async function deleteSubjectById(id: string): Promise<void> {
    const { error } = await supabase.from('subjects').delete().eq('id', id);
    if (error) throw error;
}

// --- Admin / Teacher User helpers ---
export interface User {
    id: string;
    name: string;
    email: string;
    password: string;
    role: string;
    teacher_id?: string | null;
    assigned_subject_id?: string | null;
    assigned_subject?: SubjectRecord | null;
    department?: string;
    phone?: string;
    institution?: string;
    bio?: string;
    profile_picture?: string | null;
    is_active?: boolean;
    created_by?: string | null;
    created_at: string;
}

export function normalizeTeacherId(teacherId: string): string {
    return teacherId.trim().toUpperCase();
}

async function attachAssignedSubjectsToUsers(users: User[]): Promise<User[]> {
    const subjectIds = Array.from(
        new Set(users.map((u) => u.assigned_subject_id).filter((v): v is string => Boolean(v)))
    );
    if (subjectIds.length === 0) return users;

    const { data, error } = await supabase
        .from('subjects')
        .select('*')
        .in('id', subjectIds);

    if (error || !data) return users;
    const subjectMap = new Map<string, SubjectRecord>();
    for (const row of data as SubjectRecord[]) {
        subjectMap.set(row.id, row);
    }
    return users.map((u) => ({
        ...u,
        assigned_subject: u.assigned_subject_id ? (subjectMap.get(u.assigned_subject_id) || null) : null,
    }));
}

export async function createUser(
    id: string,
    name: string,
    email: string,
    hashedPassword: string,
    role: 'admin' | 'teacher' = 'admin'
): Promise<User> {
    const { data, error } = await supabase
        .from('users')
        .insert([{ id, name, email: email.trim().toLowerCase(), password: hashedPassword, role }])
        .select()
        .single();

    if (error) throw error;
    return data as User;
}

export async function getUserByEmail(email: string): Promise<User | undefined> {
    const { data, error } = await supabase
        .from('users')
        .select('*')
        .ilike('email', email.trim().toLowerCase())
        .maybeSingle();

    if (error) {
        console.error('Supabase getUserByEmail error:', error);
        return undefined;
    }
    if (!data) return undefined;
    const [enriched] = await attachAssignedSubjectsToUsers([data as User]);
    return enriched;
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
    if (!data) return undefined;
    const [enriched] = await attachAssignedSubjectsToUsers([data as User]);
    return enriched;
}

export async function hasAnyAdminUser(): Promise<boolean> {
    const { count, error } = await supabase
        .from('users')
        .select('id', { count: 'exact', head: true })
        .is('teacher_id', null);

    if (error) {
        console.error('Supabase hasAnyAdminUser error:', error);
        return true; // fail closed if DB check fails
    }
    return (count || 0) > 0;
}

export async function getTeacherByTeacherId(teacherId: string): Promise<User | undefined> {
    const normalized = normalizeTeacherId(teacherId);
    const { data, error } = await supabase
        .from('users')
        .select('*')
        .ilike('teacher_id', normalized)
        .maybeSingle();

    if (error) {
        console.error('Supabase getTeacherByTeacherId error:', error);
        return undefined;
    }
    if (!data) return undefined;
    const [enriched] = await attachAssignedSubjectsToUsers([data as User]);
    return enriched;
}

export async function listTeachers(): Promise<User[]> {
    const { data, error } = await supabase
        .from('users')
        .select('*')
        .not('teacher_id', 'is', null)
        .order('created_at', { ascending: false });

    if (error) {
        console.error('Supabase listTeachers error:', error);
        return [];
    }
    return attachAssignedSubjectsToUsers((data as User[]) || []);
}

export async function createTeacherAccount(input: {
    id: string;
    teacherId: string;
    fullName: string;
    email: string;
    passwordHash: string;
    assignedSubjectId?: string | null;
    department?: string;
    phone?: string;
    institution?: string;
    createdBy?: string | null;
}): Promise<User> {
    const baseRow: Record<string, unknown> = {
        id: input.id,
        name: input.fullName.trim(),
        email: input.email.trim().toLowerCase(),
        password: input.passwordHash,
        role: 'teacher',
        teacher_id: normalizeTeacherId(input.teacherId),
        assigned_subject_id: input.assignedSubjectId || null,
        department: (input.department || '').trim(),
        phone: (input.phone || '').trim(),
        institution: (input.institution || '').trim(),
        is_active: true,
        created_by: input.createdBy || null,
    };

    let result = await supabase
        .from('users')
        .insert([baseRow])
        .select()
        .single();

    if (result.error && result.error.code === '23503') {
        result = await supabase
            .from('users')
            .insert([{ ...baseRow, created_by: null }])
            .select()
            .single();
    }

    if (result.error) throw result.error;
    const [enriched] = await attachAssignedSubjectsToUsers([result.data as User]);
    return enriched;
}

export async function updateTeacherByAdmin(
    teacherId: string,
    updates: Partial<{
        fullName: string;
        email: string;
        assignedSubjectId: string | null;
        department: string;
        phone: string;
        institution: string;
        isActive: boolean;
        passwordHash: string;
    }>
): Promise<User> {
    const payload: Record<string, unknown> = {};
    if (updates.fullName !== undefined) payload.name = updates.fullName.trim();
    if (updates.email !== undefined) payload.email = updates.email.trim().toLowerCase();
    if (updates.assignedSubjectId !== undefined) payload.assigned_subject_id = updates.assignedSubjectId;
    if (updates.department !== undefined) payload.department = updates.department.trim();
    if (updates.phone !== undefined) payload.phone = updates.phone.trim();
    if (updates.institution !== undefined) payload.institution = updates.institution.trim();
    if (updates.isActive !== undefined) payload.is_active = updates.isActive;
    if (updates.passwordHash !== undefined) payload.password = updates.passwordHash;

    const { data, error } = await supabase
        .from('users')
        .update(payload)
        .eq('teacher_id', normalizeTeacherId(teacherId))
        .select()
        .single();

    if (error) throw error;
    const [enriched] = await attachAssignedSubjectsToUsers([data as User]);
    return enriched;
}

export async function deleteTeacherByAdmin(teacherId: string): Promise<void> {
    const { error } = await supabase
        .from('users')
        .delete()
        .eq('teacher_id', normalizeTeacherId(teacherId));

    if (error) throw error;
}

export async function updateUserProfileById(
    userId: string,
    updates: Partial<{
        name: string;
        email: string;
        phone: string;
        institution: string;
        department: string;
        bio: string;
        profile_picture: string | null;
    }>
): Promise<User> {
    const payload: Record<string, unknown> = {};
    if (updates.name !== undefined) payload.name = updates.name.trim();
    if (updates.email !== undefined) payload.email = updates.email.trim().toLowerCase();
    if (updates.phone !== undefined) payload.phone = updates.phone.trim();
    if (updates.institution !== undefined) payload.institution = updates.institution.trim();
    if (updates.department !== undefined) payload.department = updates.department.trim();
    if (updates.bio !== undefined) payload.bio = updates.bio.trim();
    if (updates.profile_picture !== undefined) payload.profile_picture = updates.profile_picture;

    let result = await supabase
        .from('users')
        .update(payload)
        .eq('id', userId)
        .select()
        .single();

    if (result.error && isMissingColumnError(result.error)) {
        const safePayload: Record<string, unknown> = {};
        if (updates.name !== undefined) safePayload.name = updates.name.trim();
        if (updates.email !== undefined) safePayload.email = updates.email.trim().toLowerCase();
        if (updates.phone !== undefined) safePayload.phone = updates.phone.trim();
        if (updates.institution !== undefined) safePayload.institution = updates.institution.trim();
        result = await supabase
            .from('users')
            .update(safePayload)
            .eq('id', userId)
            .select()
            .single();
    }

    if (result.error) throw result.error;
    return result.data as User;
}

export async function updateUserPasswordById(userId: string, passwordHash: string): Promise<void> {
    const { error } = await supabase
        .from('users')
        .update({ password: passwordHash })
        .eq('id', userId);

    if (error) throw error;
}

// --- Session helpers ---
export interface Session {
    id: string;
    title: string;
    subject_id?: string | null;
    subject?: string;
    subject_code?: string;
    description: string;
    target_class?: string;
    target_division?: string;
    target_department?: string;
    target_course?: string;
    timetable_entry_id?: string | null;
    timetable_override_id?: string | null;
    lecture_date?: string | null;
    start_time?: string;
    end_time?: string;
    room?: string;
    creator_id: string;
    status: string;
    opened_at?: string | null;
    closed_at?: string | null;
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
        subjectId?: string | null;
        subjectCode?: string;
        targetClass?: string;
        targetDivision?: string;
        targetDepartment?: string;
        targetCourse?: string;
        timetableEntryId?: string | null;
        timetableOverrideId?: string | null;
        lectureDate?: string | null;
        startTime?: string;
        endTime?: string;
        room?: string;
        openedAt?: string | null;
    }
): Promise<Session> {
    const normalizeTarget = (val?: string) => {
        const trimmed = (val || '').trim();
        return trimmed.toUpperCase() === 'ALL' ? '' : trimmed;
    };

    const openedAt = targets?.openedAt || new Date().toISOString();

    const extendedPayload = {
        id,
        title,
        subject_id: targets?.subjectId || null,
        subject: subject.trim(),
        subject_code: (targets?.subjectCode || '').trim().toUpperCase(),
        description,
        target_class: normalizeTarget(targets?.targetClass),
        target_division: normalizeTarget(targets?.targetDivision),
        target_department: normalizeTarget(targets?.targetDepartment),
        target_course: normalizeTarget(targets?.targetCourse),
        timetable_entry_id: targets?.timetableEntryId || null,
        timetable_override_id: targets?.timetableOverrideId || null,
        lecture_date: targets?.lectureDate || null,
        start_time: (targets?.startTime || '').trim(),
        end_time: (targets?.endTime || '').trim(),
        room: (targets?.room || '').trim(),
        creator_id: creatorId,
        opened_at: openedAt,
        expires_at: expiresAt,
        status: 'active',
    };

    let result = await supabase
        .from('sessions_dashboard')
        .insert([extendedPayload])
        .select()
        .single();

    if (result.error && isMissingColumnError(result.error)) {
        const legacyExtendedPayload = {
            id,
            title,
            subject: subject.trim(),
            description,
            target_class: normalizeTarget(targets?.targetClass),
            target_division: normalizeTarget(targets?.targetDivision),
            target_department: normalizeTarget(targets?.targetDepartment),
            target_course: normalizeTarget(targets?.targetCourse),
            timetable_entry_id: targets?.timetableEntryId || null,
            timetable_override_id: targets?.timetableOverrideId || null,
            lecture_date: targets?.lectureDate || null,
            start_time: (targets?.startTime || '').trim(),
            end_time: (targets?.endTime || '').trim(),
            room: (targets?.room || '').trim(),
            creator_id: creatorId,
            expires_at: expiresAt,
            status: 'active',
        };
        result = await supabase
            .from('sessions_dashboard')
            .insert([legacyExtendedPayload])
            .select()
            .single();

        if (result.error && isMissingColumnError(result.error)) {
            const coreTargetPayload = {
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
            result = await supabase
                .from('sessions_dashboard')
                .insert([coreTargetPayload])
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
            }
        }
    }

    if (result.error) throw result.error;
    return result.data as Session;
}

export async function findLectureSessionForDate(params: {
    creatorId: string;
    lectureDate: string;
    timetableEntryId?: string | null;
    timetableOverrideId?: string | null;
}): Promise<Session | undefined> {
    if (params.timetableOverrideId) {
        const { data } = await supabase
            .from('sessions_dashboard')
            .select('*')
            .eq('creator_id', params.creatorId)
            .eq('lecture_date', params.lectureDate)
            .eq('timetable_override_id', params.timetableOverrideId)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();
        if (data) return data as Session;
    }
    if (params.timetableEntryId) {
        const { data } = await supabase
            .from('sessions_dashboard')
            .select('*')
            .eq('creator_id', params.creatorId)
            .eq('lecture_date', params.lectureDate)
            .eq('timetable_entry_id', params.timetableEntryId)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();
        if (data) return data as Session;
    }
    return undefined;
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

export async function updateSessionStatus(
    id: string,
    status: string,
    closedAt?: string | null
): Promise<void> {
    const payload: Record<string, unknown> = { status };
    if (status === 'closed') {
        payload.closed_at = closedAt || new Date().toISOString();
    } else if (status === 'active') {
        payload.closed_at = null;
    }

    let res = await supabase
        .from('sessions_dashboard')
        .update(payload)
        .eq('id', id);

    if (res.error && isMissingColumnError(res.error)) {
        res = await supabase
            .from('sessions_dashboard')
            .update({ status })
            .eq('id', id);
    }

    if (res.error) throw res.error;
}

export function getSessionEndUtcMs(session: Session): number | null {
    if (session.expires_at) {
        const ms = new Date(session.expires_at).getTime();
        if (Number.isFinite(ms)) return ms;
    }
    if (session.lecture_date && session.end_time) {
        const endUtc = institutionDateTimeToUtcDate(session.lecture_date, session.end_time);
        if (endUtc) return endUtc.getTime();
    }
    return null;
}

export async function finalizeSessionIfEnded(
    session: Session,
    generateId: () => string = () => crypto.randomUUID(),
    now = new Date()
): Promise<Session> {
    if (session.status !== 'active') return session;

    const endMs = getSessionEndUtcMs(session);
    if (!endMs || now.getTime() < endMs) {
        return session;
    }

    // Automatically close and mark unmarked class students absent when lecture end time is reached.
    // Note: Unopened lectures never have a row in sessions_dashboard and are never touched here.
    await markRemainingClassStudentsAbsent(session, generateId, 'Auto-Closed (Absent)');
    const closedAtIso = new Date(endMs).toISOString();
    await updateSessionStatus(session.id, 'closed', closedAtIso);

    return {
        ...session,
        status: 'closed',
        closed_at: closedAtIso,
    };
}

export async function reconcileExpiredSessionsForCreator(
    creatorId: string,
    now = new Date()
): Promise<void> {
    const sessions = await getSessionsByCreator(creatorId);
    for (const s of sessions) {
        if (s.status === 'active') {
            await finalizeSessionIfEnded(s, () => crypto.randomUUID(), now);
        }
    }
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
    verification_method?: string;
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
    subject = '',
    verificationMethod = 'Teacher/Admin Manual'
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
            .update({ status, student_name: studentName, verification_method: verificationMethod })
            .eq('id', existing.id)
            .select()
            .single();

        if (updateRes.error && isMissingColumnError(updateRes.error)) {
            updateRes = await supabase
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
            verification_method: verificationMethod,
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
    }

    if (insertRes.error) throw insertRes.error;
    return insertRes.data as Attendee;
}

export async function findExistingSessionAttendanceConflict(
    sessionId: string,
    studentId: string,
    deviceHash?: string
): Promise<'student' | 'device' | null> {
    const normalizedId = normalizeStudentId(studentId);

    const { data: existingStudent } = await supabase
        .from('attendees')
        .select('id')
        .eq('session_id', sessionId)
        .ilike('student_id', normalizedId)
        .maybeSingle();

    if (existingStudent) {
        return 'student';
    }

    if (deviceHash) {
        const { data: existingDevice, error: devLookupError } = await supabase
            .from('attendees')
            .select('id')
            .eq('session_id', sessionId)
            .eq('device_hash', deviceHash)
            .maybeSingle();

        if (!devLookupError && existingDevice) {
            return 'device';
        }
    }

    return null;
}

export async function markQrAttendanceInDb(input: {
    id: string;
    sessionId: string;
    studentId: string;
    studentName: string;
    subject: string;
    deviceHash: string;
    ipAddress: string;
    verificationMethod?: string;
}): Promise<{ conflict: 'student' | 'device' } | { attendee: Attendee }> {
    const normalizedId = normalizeStudentId(input.studentId);

    const existingConflict = await findExistingSessionAttendanceConflict(
        input.sessionId,
        normalizedId,
        input.deviceHash
    );
    if (existingConflict) {
        return { conflict: existingConflict };
    }

    const verificationMethod = input.verificationMethod || 'QR + Face Biometric';
    let insertRes = await supabase
        .from('attendees')
        .insert([{
            id: input.id,
            session_id: input.sessionId,
            student_id: normalizedId,
            student_name: input.studentName,
            status: 'present',
            subject: input.subject,
            device_hash: input.deviceHash,
            ip_address: input.ipAddress,
            verification_method: verificationMethod,
        }])
        .select()
        .single();

    if (insertRes.error && isMissingColumnError(insertRes.error)) {
        insertRes = await supabase
            .from('attendees')
            .insert([{
                id: input.id,
                session_id: input.sessionId,
                student_id: normalizedId,
                student_name: input.studentName,
                status: 'present',
                subject: input.subject,
                device_hash: input.deviceHash,
                ip_address: input.ipAddress,
            }])
            .select()
            .single();

        if (insertRes.error && isMissingColumnError(insertRes.error)) {
            insertRes = await supabase
                .from('attendees')
                .insert([{
                    id: input.id,
                    session_id: input.sessionId,
                    student_id: normalizedId,
                    student_name: input.studentName,
                }])
                .select()
                .single();
        }
    }

    if (insertRes.error) {
        if (insertRes.error.code === '23505') {
            const msg = (insertRes.error.message || '').toLowerCase();
            if (msg.includes('device')) {
                return { conflict: 'device' };
            }
            const raceConflict = await findExistingSessionAttendanceConflict(
                input.sessionId,
                normalizedId,
                input.deviceHash
            );
            return { conflict: raceConflict || 'student' };
        }
        throw insertRes.error;
    }

    return { attendee: insertRes.data as Attendee };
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

export async function reconcileExpiredSessionsList(
    sessions: Session[],
    now = new Date()
): Promise<Session[]> {
    const result: Session[] = [];
    for (const s of sessions) {
        if (s.status === 'active') {
            result.push(await finalizeSessionIfEnded(s, () => crypto.randomUUID(), now));
        } else {
            result.push(s);
        }
    }
    return result;
}

export async function getSessionsWithCounts(creatorId: string): Promise<(Session & { attendee_count: number })[]> {
    const rawSessions = await getSessionsByCreator(creatorId);
    if (rawSessions.length === 0) return [];
    const sessions = await reconcileExpiredSessionsList(rawSessions);

    const sessionIds = sessions.map((s) => s.id);
    const { data, error } = await supabase
        .from('attendees')
        .select('session_id, student_id, status')
        .in('session_id', sessionIds);

    const seenMap = new Map<string, Set<string>>();
    if (!error && data) {
        for (const row of data as Array<{ session_id: string; student_id: string; status?: string }>) {
            if (row.status === 'absent') continue;
            let set = seenMap.get(row.session_id);
            if (!set) {
                set = new Set<string>();
                seenMap.set(row.session_id, set);
            }
            set.add(normalizeStudentId(row.student_id));
        }
    }

    return sessions.map((session) => ({
        ...session,
        attendee_count: seenMap.get(session.id)?.size || 0,
    }));
}

export async function getCreatorAnalyticsBundle(creatorId: string): Promise<{
    totalSessions: number;
    totalAttendees: number;
    sessions: (Session & { attendee_count: number })[];
    dailyTrend: { date: string; count: number }[];
}> {
    const sessions = await getSessionsByCreator(creatorId);
    if (sessions.length === 0) {
        return {
            totalSessions: 0,
            totalAttendees: 0,
            sessions: [],
            dailyTrend: [],
        };
    }

    const sessionIds = sessions.map((s) => s.id);
    const { data: attendees, error } = await supabase
        .from('attendees')
        .select('session_id, marked_at')
        .in('session_id', sessionIds)
        .order('marked_at', { ascending: false });

    const countMap = new Map<string, number>();
    const trendMap: Record<string, number> = {};
    let totalAttendees = 0;

    if (!error && attendees) {
        totalAttendees = attendees.length;
        for (const row of attendees as Array<{ session_id: string; marked_at: string }>) {
            countMap.set(row.session_id, (countMap.get(row.session_id) || 0) + 1);
            const dateStr = new Date(row.marked_at).toISOString().split('T')[0];
            trendMap[dateStr] = (trendMap[dateStr] || 0) + 1;
        }
    }

    const sessionsWithCounts = sessions.map((session) => ({
        ...session,
        attendee_count: countMap.get(session.id) || 0,
    }));

    const dailyTrend = Object.entries(trendMap)
        .map(([date, count]) => ({ date, count }))
        .slice(0, 14);

    return {
        totalSessions: sessions.length,
        totalAttendees,
        sessions: sessionsWithCounts,
        dailyTrend,
    };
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
    face_descriptor?: number[] | null;
    face_registered_at?: string | null;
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
    has_face_id: boolean;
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
    generateId: () => string,
    verificationMethod = 'Teacher/Admin Manual'
): Promise<number> {
    const expected = await getStudentsMatchingSession(session);
    if (expected.length === 0) return 0;

    const existing = await getAttendeesBySession(session.id);
    const existingIds = new Set(existing.map((a) => normalizeStudentId(a.student_id)));
    const subject = (session.subject || session.title || '').trim();

    let count = 0;
    const newlyAbsentStudents: Array<{ studentId: string; fullName: string; email?: string }> = [];
    for (const stu of expected) {
        if (existingIds.has(normalizeStudentId(stu.student_id))) continue;
        await upsertAttendanceStatusByAdmin(
            generateId(),
            session.id,
            stu.student_id,
            stu.full_name,
            'absent',
            subject,
            verificationMethod
        );
        newlyAbsentStudents.push({
            studentId: stu.student_id,
            fullName: stu.full_name,
            email: stu.email,
        });
        count++;
    }

    if (newlyAbsentStudents.length > 0) {
        await notifyAbsentStudentsForSession(session, newlyAbsentStudents).catch((err) => {
            console.error('Non-blocking absence email alert error:', err);
        });
    }
    return count;
}

const memoryNotifiedSessions = new Map<string, Set<string>>();

export async function notifyAbsentStudentsForSession(
    session: Session,
    absentTargets: Array<{ studentId: string; fullName: string; email?: string }>
): Promise<{ sent: number; skipped: number; failedReasons: string[] }> {
    if (!isBrevoEmailConfigured()) {
        return {
            sent: 0,
            skipped: absentTargets.length,
            failedReasons: ['BREVO_API_KEY or BREVO_SENDER_EMAIL is not configured in server environment.'],
        };
    }
    if (absentTargets.length === 0) {
        return { sent: 0, skipped: 0, failedReasons: [] };
    }

    const dedupedTargets = new Map<string, { studentId: string; fullName: string; email?: string }>();
    for (const item of absentTargets) {
        const sid = normalizeStudentId(item.studentId);
        if (!dedupedTargets.has(sid)) {
            dedupedTargets.set(sid, { ...item, studentId: sid });
        }
    }

    const alreadyNotified = new Set<string>(memoryNotifiedSessions.get(session.id) || []);
    let notificationTableAvailable = true;

    const { data: existingLogs, error: logLookupErr } = await supabase
        .from('absence_notifications')
        .select('student_id')
        .eq('session_id', session.id)
        .eq('status', 'sent');

    if (logLookupErr) {
        if (isMissingTableError(logLookupErr)) {
            notificationTableAvailable = false;
        } else {
            console.error('Supabase absence_notifications lookup error:', logLookupErr);
        }
    } else if (existingLogs) {
        for (const row of existingLogs as Array<{ student_id: string }>) {
            alreadyNotified.add(normalizeStudentId(row.student_id));
        }
    }

    const toSend: Array<{ studentId: string; fullName: string; email: string }> = [];
    let skipped = 0;
    const failedReasons: string[] = [];

    for (const stu of Array.from(dedupedTargets.values())) {
        if (alreadyNotified.has(stu.studentId)) {
            skipped++;
            continue;
        }
        if (!isValidEmailAddress(stu.email)) {
            skipped++;
            failedReasons.push(`${stu.studentId}: missing or invalid email in Student Registry.`);
            continue;
        }
        toSend.push({ studentId: stu.studentId, fullName: stu.fullName, email: stu.email.trim() });
    }

    if (toSend.length === 0) {
        return { sent: 0, skipped, failedReasons };
    }

    let sentCount = 0;
    const subjectName = (session.subject || session.title || 'Scheduled Lecture').trim();
    const lectureDate = session.lecture_date || new Date(session.created_at).toISOString().split('T')[0];

    let memSet = memoryNotifiedSessions.get(session.id);
    if (!memSet) {
        memSet = new Set<string>();
        memoryNotifiedSessions.set(session.id, memSet);
    }

    const chunkSize = 10;
    for (let i = 0; i < toSend.length; i += chunkSize) {
        const chunk = toSend.slice(i, i + chunkSize);
        const results = await Promise.all(
            chunk.map(async (stu) => {
                const result = await sendAbsenceAlertEmail({
                    toEmail: stu.email,
                    studentName: stu.fullName,
                    studentId: stu.studentId,
                    subjectName,
                    subjectCode: session.subject_code || undefined,
                    className: session.target_class || undefined,
                    division: session.target_division || undefined,
                    lectureDate,
                    startTime: session.start_time || undefined,
                    endTime: session.end_time || undefined,
                    room: session.room || undefined,
                });
                if (result.sent) {
                    memSet!.add(stu.studentId);
                } else {
                    console.error(`Brevo absence email failed for ${stu.studentId} (${stu.email}):`, result.reason);
                    failedReasons.push(`${stu.studentId}: ${result.reason}`);
                }
                return { stu, result };
            })
        );

        const rowsToInsert = results.map(({ stu, result }) => {
            if (result.sent) {
                sentCount++;
            } else {
                skipped++;
            }
            return {
                id: crypto.randomUUID(),
                session_id: session.id,
                student_id: stu.studentId,
                recipient_email: stu.email,
                provider: 'brevo',
                status: result.sent ? 'sent' : 'failed',
                provider_message_id: result.sent ? result.messageId : null,
                error_message: result.sent ? null : result.reason.slice(0, 300),
            };
        });

        if (notificationTableAvailable && rowsToInsert.length > 0) {
            const { error: insertLogErr } = await supabase
                .from('absence_notifications')
                .upsert(rowsToInsert, { onConflict: 'session_id,student_id' });

            if (insertLogErr && !isMissingTableError(insertLogErr)) {
                console.error('Supabase absence_notifications insert error:', insertLogErr);
            }
        }
    }

    return { sent: sentCount, skipped, failedReasons };
}

export async function checkAbsenceNotificationsTable(): Promise<boolean> {
    const { error } = await supabase
        .from('absence_notifications')
        .select('id', { head: true, count: 'exact' })
        .limit(1);
    return !error;
}

export async function listRegisteredStudents(): Promise<RegistryStudentWithStats[]> {
    const [studentsRes, accountsResInitial, sessionsRes, attendeesRes] = await Promise.all([
        supabase
            .from('students_registry')
            .select('*')
            .order('created_at', { ascending: false }),
        supabase
            .from('student_accounts')
            .select('student_id, face_registered_at'),
        supabase
            .from('sessions_dashboard')
            .select('*')
            .order('created_at', { ascending: false }),
        supabase
            .from('attendees')
            .select('*'),
    ]);

    let accountRows: Array<{ student_id: string; face_registered_at?: string | null }> =
        (accountsResInitial.data as Array<{ student_id: string; face_registered_at?: string | null }>) || [];

    if (accountsResInitial.error && isMissingColumnError(accountsResInitial.error)) {
        const fallbackRes = await supabase.from('student_accounts').select('student_id');
        accountRows = (fallbackRes.data as Array<{ student_id: string }>) || [];
    }

    if (studentsRes.error || !studentsRes.data) {
        console.error('Supabase listRegisteredStudents error:', studentsRes.error);
        return [];
    }

    const students = studentsRes.data as RegisteredStudent[];
    const accountSet = new Set(accountRows.map((a) => normalizeStudentId(a.student_id)));
    const faceIdSet = new Set(
        accountRows
            .filter((a) => Boolean(a.face_registered_at))
            .map((a) => normalizeStudentId(a.student_id))
    );
    const rawSessions = (sessionsRes.data || []) as Session[];
    const hasExpiredActive = rawSessions.some(
        (s) => s.status === 'active' && (getSessionEndUtcMs(s) ?? Infinity) <= Date.now()
    );
    const allSessions = hasExpiredActive ? await reconcileExpiredSessionsList(rawSessions) : rawSessions;
    const allAttendees = hasExpiredActive
        ? ((await supabase.from('attendees').select('*')).data as Attendee[] || [])
        : ((attendeesRes.data || []) as Attendee[]);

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
        const normSid = normalizeStudentId(s.student_id);
        return {
            ...s,
            has_account: accountSet.has(normSid),
            has_face_id: faceIdSet.has(normSid),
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

export async function deleteAllRegisteredStudents(): Promise<number> {
    const { data, error } = await supabase
        .from('students_registry')
        .delete()
        .not('id', 'is', null)
        .select('id');

    if (error) throw error;
    return data?.length || 0;
}

function escapeIlikeLiteral(value: string): string {
    return value.replace(/[\\%_]/g, '\\$&');
}

// --- Student Account helpers ---
export async function getStudentAccountById(studentId: string): Promise<StudentAccount | undefined> {
    const normalized = normalizeStudentId(studentId);
    const { data, error } = await supabase
        .from('student_accounts')
        .select('*')
        .ilike('student_id', escapeIlikeLiteral(normalized))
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

export async function listRegisteredFaceDescriptors(
    excludeStudentId?: string
): Promise<Array<{ id: string; student_id: string; face_descriptor: number[] }>> {
    const { data, error } = await supabase
        .from('student_accounts')
        .select('id, student_id, face_descriptor')
        .not('face_descriptor', 'is', null);

    if (error || !data) return [];

    const excludedNorm = excludeStudentId ? normalizeStudentId(excludeStudentId) : null;
    const results: Array<{ id: string; student_id: string; face_descriptor: number[] }> = [];
    for (const row of data as Array<{ id: string; student_id: string; face_descriptor: unknown }>) {
        const normSid = normalizeStudentId(row.student_id);
        if (excludedNorm && normSid === excludedNorm) continue;
        const valid = validateFaceDescriptor(row.face_descriptor);
        if (valid) {
            results.push({
                id: row.id,
                student_id: normSid,
                face_descriptor: valid,
            });
        }
    }
    return results;
}

export async function saveStudentFaceDescriptor(
    studentId: string,
    descriptor: number[],
    options?: { accountId?: string; allowReplaceInvalid?: boolean }
): Promise<StudentAccount> {
    const normalized = normalizeStudentId(studentId);
    const nowIso = new Date().toISOString();

    let query = supabase
        .from('student_accounts')
        .update({
            face_descriptor: descriptor,
            face_registered_at: nowIso,
        });

    if (options?.accountId) {
        query = query.eq('id', options.accountId);
    } else {
        query = query.ilike('student_id', escapeIlikeLiteral(normalized));
    }

    if (!options?.allowReplaceInvalid) {
        query = query.is('face_descriptor', null);
    }

    const { data, error } = await query.select().maybeSingle();

    if (error) throw error;
    if (!data) {
        const conflictErr = new Error('Your face is already registered.') as Error & { code?: string };
        conflictErr.code = 'FACE_ALREADY_REGISTERED';
        throw conflictErr;
    }
    return data as StudentAccount;
}

export async function clearStudentFaceDescriptor(studentId: string): Promise<void> {
    const { error } = await supabase
        .from('student_accounts')
        .update({
            face_descriptor: null,
            face_registered_at: null,
        })
        .ilike('student_id', escapeIlikeLiteral(normalizeStudentId(studentId)));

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

    // 1. Real recorded attendee entries (Present or explicitly marked Absent), deduplicated per session
    for (const row of attendeeRows) {
        if (seenSessionIds.has(row.session_id)) continue;
        const session = sessionMap.get(row.session_id);
        if (session?.status === 'cancelled') continue;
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
    // Unopened lectures never exist in sessions_dashboard and never affect student attendance.
    const studentRegisteredAt = student?.created_at ? new Date(student.created_at).getTime() : 0;
    const now = Date.now();
    for (const s of allSessions) {
        if (seenSessionIds.has(s.id)) continue;
        if (s.status === 'cancelled') continue;
        if (!student || !hasSessionTargets(s) || !doesStudentMatchSession(student, s)) continue;

        const sessionCreatedMs = new Date(s.created_at).getTime();
        const isExpired = s.expires_at ? now >= new Date(s.expires_at).getTime() : false;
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
                sessionStatus: isExpired && s.status === 'active' ? 'closed' : s.status,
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

    const rawSessions = (sessionsRes.data || []) as Session[];
    const hasExpiredActive = rawSessions.some(
        (s) => s.status === 'active' && (getSessionEndUtcMs(s) ?? Infinity) <= Date.now()
    );
    const allSessions = hasExpiredActive ? await reconcileExpiredSessionsList(rawSessions) : rawSessions;
    const attendeeRows = hasExpiredActive
        ? (((await supabase.from('attendees').select('*').ilike('student_id', normalized).order('marked_at', { ascending: false })).data || []) as Attendee[])
        : ((attendeesRes.data || []) as Attendee[]);

    return computeStudentAttendanceFromData(student, attendeeRows, allSessions);
}

// --- Teacher Timetable & Date-Wise Override helpers ---
export interface TimetableRecord {
    id: string;
    teacher_id: string;
    created_at: string;
    updated_at: string;
}

export interface TimetableEntryRecord {
    id: string;
    timetable_id: string;
    teacher_id: string;
    day_of_week: string;
    subject_id?: string | null;
    subject: string;
    subject_code?: string;
    class_name: string;
    division: string;
    start_time: string;
    end_time: string;
    room?: string;
    created_at: string;
    updated_at: string;
}

export interface TimetableOverrideRecord {
    id: string;
    teacher_id: string;
    timetable_entry_id?: string | null;
    override_date: string;
    action: 'extra' | 'cancel' | 'reschedule';
    subject_id?: string | null;
    subject?: string;
    subject_code?: string;
    class_name?: string;
    division?: string;
    start_time?: string;
    end_time?: string;
    room?: string;
    notes?: string;
    created_at: string;
    updated_at: string;
}

export async function getValidClassDivisionSet(): Promise<Set<string>> {
    const { data, error } = await supabase
        .from('students_registry')
        .select('class_name, division');

    if (error || !data) return new Set();

    const set = new Set<string>();
    for (const row of data as Array<{ class_name: string; division: string }>) {
        const cls = (row.class_name || '').trim().toLowerCase();
        const div = (row.division || '').trim().toLowerCase();
        if (cls && div) {
            set.add(`${cls}::${div}`);
        }
    }
    return set;
}

export async function getOrCreateTimetable(
    teacherId: string,
    generateId: () => string
): Promise<TimetableRecord> {
    const { data: existing } = await supabase
        .from('timetables')
        .select('*')
        .eq('teacher_id', teacherId)
        .maybeSingle();

    if (existing) {
        await supabase
            .from('timetables')
            .update({ updated_at: new Date().toISOString() })
            .eq('id', existing.id);
        return existing as TimetableRecord;
    }

    const { data, error } = await supabase
        .from('timetables')
        .insert([{ id: generateId(), teacher_id: teacherId }])
        .select()
        .single();

    if (error) throw error;
    return data as TimetableRecord;
}

export async function getTimetableByTeacher(teacherId: string): Promise<TimetableRecord | null> {
    const { data, error } = await supabase
        .from('timetables')
        .select('*')
        .eq('teacher_id', teacherId)
        .maybeSingle();

    if (error || !data) return null;
    return data as TimetableRecord;
}

export async function listTimetableEntries(teacherId: string): Promise<TimetableEntryRecord[]> {
    const { data, error } = await supabase
        .from('timetable_entries')
        .select('*')
        .eq('teacher_id', teacherId)
        .order('start_time', { ascending: true });

    if (error) {
        console.error('Supabase listTimetableEntries error:', error);
        return [];
    }
    return (data as TimetableEntryRecord[]) || [];
}

export async function listAllTimetableEntries(): Promise<TimetableEntryRecord[]> {
    const { data, error } = await supabase
        .from('timetable_entries')
        .select('*')
        .order('start_time', { ascending: true });

    if (error) {
        console.error('Supabase listAllTimetableEntries error:', error);
        return [];
    }
    return (data as TimetableEntryRecord[]) || [];
}

export async function saveTimetableEntries(params: {
    teacherId: string;
    mode: 'replace' | 'append';
    rows: Array<{
        day_of_week: string;
        subject_id?: string | null;
        subject: string;
        subject_code: string;
        class_name: string;
        division: string;
        start_time: string;
        end_time: string;
        room: string;
    }>;
    generateId: () => string;
}): Promise<{ timetable: TimetableRecord; insertedCount: number }> {
    const timetable = await getOrCreateTimetable(params.teacherId, params.generateId);

    if (params.mode === 'replace') {
        const { error: delError } = await supabase
            .from('timetable_entries')
            .delete()
            .eq('teacher_id', params.teacherId);
        if (delError) throw delError;
    }

    if (params.rows.length === 0) {
        return { timetable, insertedCount: 0 };
    }

    const insertRows = params.rows.map((r) => ({
        id: params.generateId(),
        timetable_id: timetable.id,
        teacher_id: params.teacherId,
        day_of_week: r.day_of_week,
        subject_id: r.subject_id || null,
        subject: r.subject,
        subject_code: r.subject_code,
        class_name: r.class_name,
        division: r.division,
        start_time: r.start_time,
        end_time: r.end_time,
        room: r.room,
    }));

    let res = await supabase
        .from('timetable_entries')
        .insert(insertRows)
        .select();

    if (res.error && isMissingColumnError(res.error)) {
        const fallbackRows = insertRows.map(({ subject_id: _sid, ...rest }) => rest);
        res = await supabase
            .from('timetable_entries')
            .insert(fallbackRows)
            .select();
    }

    if (res.error) throw res.error;
    return { timetable, insertedCount: (res.data || []).length };
}

export async function listTimetableOverrides(
    teacherId: string,
    overrideDate?: string
): Promise<TimetableOverrideRecord[]> {
    let query = supabase
        .from('timetable_overrides')
        .select('*')
        .eq('teacher_id', teacherId)
        .order('override_date', { ascending: false });

    if (overrideDate) {
        query = query.eq('override_date', overrideDate);
    }

    const { data, error } = await query;
    if (error) {
        console.error('Supabase listTimetableOverrides error:', error);
        return [];
    }
    return (data as TimetableOverrideRecord[]) || [];
}

export async function listAllTimetableOverrides(
    overrideDate?: string
): Promise<TimetableOverrideRecord[]> {
    let query = supabase
        .from('timetable_overrides')
        .select('*')
        .order('override_date', { ascending: false });

    if (overrideDate) {
        query = query.eq('override_date', overrideDate);
    }

    const { data, error } = await query;
    if (error) {
        console.error('Supabase listAllTimetableOverrides error:', error);
        return [];
    }
    return (data as TimetableOverrideRecord[]) || [];
}

export async function upsertTimetableOverride(input: {
    id: string;
    teacherId: string;
    timetableEntryId?: string | null;
    overrideDate: string;
    action: 'extra' | 'cancel' | 'reschedule';
    subjectId?: string | null;
    subject?: string;
    subjectCode?: string;
    className?: string;
    division?: string;
    startTime?: string;
    endTime?: string;
    room?: string;
    notes?: string;
}): Promise<TimetableOverrideRecord> {
    if (input.action !== 'extra' && input.timetableEntryId) {
        const { data: existing } = await supabase
            .from('timetable_overrides')
            .select('*')
            .eq('teacher_id', input.teacherId)
            .eq('timetable_entry_id', input.timetableEntryId)
            .eq('override_date', input.overrideDate)
            .maybeSingle();

        if (existing) {
            const updatePayload = {
                action: input.action,
                subject_id: input.subjectId || null,
                subject: (input.subject || '').trim(),
                subject_code: (input.subjectCode || '').trim(),
                class_name: (input.className || '').trim(),
                division: (input.division || '').trim(),
                start_time: (input.startTime || '').trim(),
                end_time: (input.endTime || '').trim(),
                room: (input.room || '').trim(),
                notes: (input.notes || '').trim(),
                updated_at: new Date().toISOString(),
            };
            let res = await supabase
                .from('timetable_overrides')
                .update(updatePayload)
                .eq('id', existing.id)
                .select()
                .single();

            if (res.error && isMissingColumnError(res.error)) {
                const { subject_id: _sid, ...legacyUpdate } = updatePayload;
                res = await supabase
                    .from('timetable_overrides')
                    .update(legacyUpdate)
                    .eq('id', existing.id)
                    .select()
                    .single();
            }

            if (res.error) throw res.error;
            return res.data as TimetableOverrideRecord;
        }
    }

    const insertRow = {
        id: input.id,
        teacher_id: input.teacherId,
        timetable_entry_id: input.timetableEntryId || null,
        override_date: input.overrideDate,
        action: input.action,
        subject_id: input.subjectId || null,
        subject: (input.subject || '').trim(),
        subject_code: (input.subjectCode || '').trim(),
        class_name: (input.className || '').trim(),
        division: (input.division || '').trim(),
        start_time: (input.startTime || '').trim(),
        end_time: (input.endTime || '').trim(),
        room: (input.room || '').trim(),
        notes: (input.notes || '').trim(),
    };

    let res = await supabase
        .from('timetable_overrides')
        .insert([insertRow])
        .select()
        .single();

    if (res.error && isMissingColumnError(res.error)) {
        const { subject_id: _sid, ...legacyInsert } = insertRow;
        res = await supabase
            .from('timetable_overrides')
            .insert([legacyInsert])
            .select()
            .single();
    }

    if (res.error) throw res.error;
    return res.data as TimetableOverrideRecord;
}

export async function deleteTimetableOverride(id: string, teacherId: string): Promise<void> {
    const { error } = await supabase
        .from('timetable_overrides')
        .delete()
        .eq('id', id)
        .eq('teacher_id', teacherId);

    if (error) throw error;
}

export interface TeacherHistorySessionItem {
    id: string;
    title: string;
    subject: string;
    subjectCode: string;
    className: string;
    division: string;
    date: string;
    startTime: string;
    endTime: string;
    room: string;
    status: string;
    openedAt: string | null;
    closedAt: string | null;
    createdAt: string;
    presentCount: number;
    absentCount: number;
    totalRegistered: number;
    attendancePercentage: number;
    attendees: Attendee[];
}

export interface TeacherStudentAttendanceStat {
    studentId: string;
    fullName: string;
    className: string;
    division: string;
    presentCount: number;
    absentCount: number;
    validSessionsCount: number;
    attendancePercentage: number;
}

export interface TeacherHistoryBundle {
    studentStats: TeacherStudentAttendanceStat[];
    sessions: TeacherHistorySessionItem[];
    filters: {
        classes: string[];
        divisions: string[];
    };
}

function deduplicateSessionAttendees(rows: Attendee[]): Attendee[] {
    const byStudent = new Map<string, Attendee>();
    for (const row of rows) {
        const key = normalizeStudentId(row.student_id);
        const prev = byStudent.get(key);
        if (!prev) {
            byStudent.set(key, row);
            continue;
        }
        // Prefer 'present' over 'absent' if duplicate records exist in legacy data
        if (prev.status === 'absent' && row.status !== 'absent') {
            byStudent.set(key, row);
        }
    }
    return Array.from(byStudent.values());
}

export function computeTeacherHistoryFromData(params: {
    sessions: Session[];
    attendees: Attendee[];
    students: RegisteredStudent[];
    timetableClassesDivisions?: Array<{ className: string; division: string }>;
    filters?: {
        className?: string;
        division?: string;
        date?: string;
    };
    now?: Date;
}): TeacherHistoryBundle {
    const {
        sessions,
        attendees,
        students,
        timetableClassesDivisions = [],
        filters = {},
        now = new Date(),
    } = params;

    const classFilter = (filters.className || '').trim().toLowerCase();
    const divisionFilter = (filters.division || '').trim().toLowerCase();
    const dateFilter = (filters.date || '').trim();

    const attendeesBySession = new Map<string, Attendee[]>();
    for (const a of attendees) {
        const list = attendeesBySession.get(a.session_id) || [];
        list.push(a);
        attendeesBySession.set(a.session_id, list);
    }

    const activeSessionsNormalized: Array<{ raw: Session; item: TeacherHistorySessionItem }> = [];
    const classSet = new Set<string>();
    const divisionSet = new Set<string>();

    for (const stu of students) {
        if (stu.class_name?.trim()) classSet.add(stu.class_name.trim());
        if (stu.division?.trim()) divisionSet.add(stu.division.trim());
    }
    for (const tc of timetableClassesDivisions) {
        if (tc.className?.trim()) classSet.add(tc.className.trim());
        if (tc.division?.trim()) divisionSet.add(tc.division.trim());
    }

    for (const s of sessions) {
        if (s.status === 'cancelled') continue;

        const cls = (s.target_class || '').trim();
        const div = (s.target_division || '').trim();
        if (cls) classSet.add(cls);
        if (div) divisionSet.add(div);

        const dedupedAttendees = deduplicateSessionAttendees(attendeesBySession.get(s.id) || []);
        const expected = hasSessionTargets(s)
            ? students.filter((stu) => doesStudentMatchSession(stu, s))
            : [];

        const presentCount = dedupedAttendees.filter((a) => a.status !== 'absent').length;
        const explicitAbsentCount = dedupedAttendees.filter((a) => a.status === 'absent').length;
        const totalRegistered = expected.length > 0 ? expected.length : presentCount + explicitAbsentCount;
        const absentCount = expected.length > 0 && s.status !== 'active'
            ? Math.max(explicitAbsentCount, expected.length - presentCount)
            : explicitAbsentCount;

        const endMs = getSessionEndUtcMs(s);
        const isPastEnd = endMs ? now.getTime() >= endMs : false;
        const effectiveStatus = s.status === 'closed'
            ? 'closed'
            : s.status === 'active' && isPastEnd
                ? 'closed'
                : s.status;

        const pct = totalRegistered > 0 ? Math.round((presentCount / totalRegistered) * 1000) / 10 : 0;
        const sessionDate = s.lecture_date || new Date(s.created_at).toISOString().split('T')[0];

        activeSessionsNormalized.push({
            raw: s,
            item: {
                id: s.id,
                title: s.title,
                subject: (s.subject || s.title || '').trim(),
                subjectCode: (s.subject_code || '').trim(),
                className: cls,
                division: div,
                date: sessionDate,
                startTime: s.start_time || '',
                endTime: s.end_time || '',
                room: s.room || '',
                status: effectiveStatus,
                openedAt: s.opened_at || s.created_at,
                closedAt: s.closed_at || null,
                createdAt: s.created_at,
                presentCount,
                absentCount,
                totalRegistered,
                attendancePercentage: pct,
                attendees: dedupedAttendees,
            },
        });
    }

    const filteredEntries = activeSessionsNormalized.filter(({ item }) => {
        if (dateFilter && item.date !== dateFilter) return false;
        if (classFilter && classFilter !== 'all' && item.className.toLowerCase() !== classFilter) return false;
        if (divisionFilter && divisionFilter !== 'all' && item.division.toLowerCase() !== divisionFilter) return false;
        return true;
    });

    // Only sessions actually opened and finalized ('closed') count toward attendance percentage.
    // Unopened lectures never have a Session row and never affect percentages.
    const finalizedFiltered = filteredEntries.filter(({ item }) => item.status === 'closed');

    // Cohort key pairs taught by teacher or explicitly filtered
    const taughtClassDivKeys = new Set<string>();
    for (const { item } of filteredEntries) {
        if (item.className && item.division) {
            taughtClassDivKeys.add(`${item.className.toLowerCase()}::${item.division.toLowerCase()}`);
        }
    }
    for (const tc of timetableClassesDivisions) {
        if (tc.className && tc.division) {
            taughtClassDivKeys.add(`${tc.className.toLowerCase()}::${tc.division.toLowerCase()}`);
        }
    }

    const cohortStudents = students.filter((stu) => {
        if (classFilter && classFilter !== 'all' && stu.class_name.trim().toLowerCase() !== classFilter) {
            return false;
        }
        if (divisionFilter && divisionFilter !== 'all' && stu.division.trim().toLowerCase() !== divisionFilter) {
            return false;
        }
        if ((!classFilter || classFilter === 'all') && (!divisionFilter || divisionFilter === 'all') && taughtClassDivKeys.size > 0) {
            const pairKey = `${stu.class_name.trim().toLowerCase()}::${stu.division.trim().toLowerCase()}`;
            return taughtClassDivKeys.has(pairKey);
        }
        return true;
    });

    // Pre-index finalized session attendees by sessionId -> Map<studentId, status>
    const sessionAttendeeStatusMap = new Map<string, Map<string, 'present' | 'absent'>>();
    for (const { item } of finalizedFiltered) {
        const m = new Map<string, 'present' | 'absent'>();
        for (const a of item.attendees) {
            m.set(normalizeStudentId(a.student_id), a.status === 'absent' ? 'absent' : 'present');
        }
        sessionAttendeeStatusMap.set(item.id, m);
    }

    const studentStats: TeacherStudentAttendanceStat[] = cohortStudents
        .slice()
        .sort((a, b) => a.student_id.localeCompare(b.student_id))
        .map((stu) => {
            const normStuId = normalizeStudentId(stu.student_id);
            let validSessionsCount = 0;
            let presentCount = 0;

            for (const { raw, item } of finalizedFiltered) {
                const statusMap = sessionAttendeeStatusMap.get(item.id);
                const recordedStatus = statusMap?.get(normStuId);
                const applies = hasSessionTargets(raw)
                    ? doesStudentMatchSession(stu, raw)
                    : Boolean(recordedStatus);

                if (!applies) continue;
                validSessionsCount++;
                if (recordedStatus === 'present') {
                    presentCount++;
                }
            }

            const absentCount = validSessionsCount - presentCount;
            const attendancePercentage = validSessionsCount > 0
                ? Math.round((presentCount / validSessionsCount) * 1000) / 10
                : 0;

            return {
                studentId: stu.student_id,
                fullName: stu.full_name,
                className: stu.class_name,
                division: stu.division,
                presentCount,
                absentCount,
                validSessionsCount,
                attendancePercentage,
            };
        });

    return {
        studentStats,
        sessions: filteredEntries.map((e) => e.item),
        filters: {
            classes: Array.from(classSet).sort(),
            divisions: Array.from(divisionSet).sort(),
        },
    };
}

export async function getTeacherHistoryBundle(
    teacherId: string,
    filters?: { className?: string; division?: string; date?: string }
): Promise<TeacherHistoryBundle> {
    await reconcileExpiredSessionsForCreator(teacherId);

    const [sessions, entries, overrides, studentsRes] = await Promise.all([
        getSessionsByCreator(teacherId),
        listTimetableEntries(teacherId),
        listTimetableOverrides(teacherId),
        supabase
            .from('students_registry')
            .select('*')
            .order('student_id', { ascending: true }),
    ]);

    const allStudents = (studentsRes.data || []) as RegisteredStudent[];
    const timetableClassesDivisions = [
        ...entries.map((e) => ({ className: e.class_name, division: e.division })),
        ...overrides
            .filter((o) => o.class_name && o.division)
            .map((o) => ({ className: o.class_name!, division: o.division! })),
    ];

    let allAttendees: Attendee[] = [];
    if (sessions.length > 0) {
        const sessionIds = sessions.map((s) => s.id);
        const { data } = await supabase
            .from('attendees')
            .select('*')
            .in('session_id', sessionIds)
            .order('marked_at', { ascending: false });
        allAttendees = (data || []) as Attendee[];
    }

    return computeTeacherHistoryFromData({
        sessions,
        attendees: allAttendees,
        students: allStudents,
        timetableClassesDivisions,
        filters,
    });
}

export async function getTeacherHistorySessions(teacherId: string): Promise<TeacherHistorySessionItem[]> {
    const bundle = await getTeacherHistoryBundle(teacherId);
    return bundle.sessions;
}
