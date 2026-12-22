import { cookies } from 'next/headers';
import {
    verifyToken,
    resolveEffectiveRole,
    type AuthTokenPayload,
} from './authCore';
import { getUserById } from './db';

export {
    createToken,
    verifyToken,
    hashPassword,
    verifyPassword,
    resolveEffectiveRole,
    type AuthTokenPayload,
    type AppUserRole,
    type AssignedSubjectInfo,
} from './authCore';

export async function getAuthUser(): Promise<AuthTokenPayload | null> {
    const cookieStore = await cookies();
    const token = cookieStore.get('auth-token')?.value;
    if (!token) return null;

    const payload = await verifyToken(token);
    if (!payload) return null;

    // Verify account still exists and is active so disabled/deleted users lose access immediately
    const dbUser = await getUserById(payload.userId);
    if (!dbUser) return null;

    const effectiveRole = resolveEffectiveRole(dbUser.role, dbUser.teacher_id);
    if (effectiveRole === 'teacher' && dbUser.is_active === false) {
        return null;
    }

    return {
        userId: dbUser.id,
        email: dbUser.email,
        name: dbUser.name,
        role: effectiveRole,
        teacherId: dbUser.teacher_id || null,
        assignedSubject: dbUser.assigned_subject
            ? {
                id: dbUser.assigned_subject.id,
                subjectName: dbUser.assigned_subject.subject_name,
                subjectCode: dbUser.assigned_subject.subject_code,
            }
            : null,
    };
}

export async function getAuthAdmin(): Promise<AuthTokenPayload | null> {
    const user = await getAuthUser();
    if (!user || user.role !== 'admin') return null;
    return user;
}

export async function getAuthTeacher(): Promise<AuthTokenPayload | null> {
    const user = await getAuthUser();
    if (!user || user.role !== 'teacher' || !user.teacherId) return null;
    return user;
}
