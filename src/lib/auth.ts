import { cookies } from 'next/headers';
import {
    verifyToken,
    type AuthTokenPayload,
    type AppUserRole,
} from './authCore';

export {
    createToken,
    verifyToken,
    hashPassword,
    verifyPassword,
    resolveEffectiveRole,
    type AuthTokenPayload,
    type AppUserRole,
} from './authCore';

export async function getAuthUser(): Promise<AuthTokenPayload | null> {
    const cookieStore = await cookies();
    const token = cookieStore.get('auth-token')?.value;
    if (!token) return null;
    return verifyToken(token);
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
