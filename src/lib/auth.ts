import { SignJWT, jwtVerify } from 'jose';
import { hashSync, compareSync } from 'bcryptjs';
import { cookies } from 'next/headers';

// Lazy initialization — deferred to runtime so the build doesn't crash
// when JWT_SECRET is not yet set in the environment.
let _jwtSecret: Uint8Array | null = null;
function getJWTSecret(): Uint8Array {
    if (!_jwtSecret) {
        const secret = process.env.JWT_SECRET;
        if (!secret) {
            throw new Error('JWT_SECRET environment variable is not set!');
        }
        _jwtSecret = new TextEncoder().encode(secret);
    }
    return _jwtSecret;
}

export type AppUserRole = 'admin' | 'teacher';

export interface AuthTokenPayload {
    userId: string;
    email: string;
    name: string;
    role: AppUserRole;
    teacherId?: string | null;
}

export function resolveEffectiveRole(role?: string | null, teacherId?: string | null): AppUserRole {
    if (teacherId && String(teacherId).trim()) {
        return 'teacher';
    }
    if (role === 'teacher' && teacherId) {
        return 'teacher';
    }
    return 'admin';
}

export async function createToken(
    userId: string,
    email: string,
    name: string,
    role: AppUserRole = 'admin',
    teacherId?: string | null
): Promise<string> {
    const effectiveRole = resolveEffectiveRole(role, teacherId);
    return new SignJWT({
        userId,
        email,
        name,
        role: effectiveRole,
        teacherId: teacherId ? String(teacherId).trim().toUpperCase() : null,
    })
        .setProtectedHeader({ alg: 'HS256' })
        .setExpirationTime('7d')
        .setIssuedAt()
        .sign(getJWTSecret());
}

export async function verifyToken(token: string): Promise<AuthTokenPayload | null> {
    try {
        const { payload } = await jwtVerify(token, getJWTSecret());
        const rawTeacherId = typeof payload.teacherId === 'string' ? payload.teacherId : null;
        const rawRole = typeof payload.role === 'string' ? payload.role : null;
        return {
            userId: String(payload.userId),
            email: String(payload.email),
            name: String(payload.name),
            role: resolveEffectiveRole(rawRole, rawTeacherId),
            teacherId: rawTeacherId,
        };
    } catch {
        return null;
    }
}

export function hashPassword(password: string): string {
    return hashSync(password, 10);
}

export function verifyPassword(password: string, hash: string): boolean {
    return compareSync(password, hash);
}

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
