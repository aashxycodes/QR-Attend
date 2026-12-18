import crypto from 'crypto';
import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';

let _studentJwtSecret: Uint8Array | null = null;
function getStudentJWTSecret(): Uint8Array {
    if (!_studentJwtSecret) {
        const secret = process.env.JWT_SECRET;
        if (!secret) {
            throw new Error('JWT_SECRET environment variable is not set!');
        }
        _studentJwtSecret = new TextEncoder().encode(secret);
    }
    return _studentJwtSecret;
}

export interface StudentJwtPayload {
    typ: 'student';
    studentId: string;
    accountId: string;
    fullName: string;
}

export async function createStudentToken(
    payload: Omit<StudentJwtPayload, 'typ'>,
    rememberMe = true
): Promise<string> {
    const expiry = rememberMe ? '30d' : '1d';
    return new SignJWT({ ...payload, typ: 'student' })
        .setProtectedHeader({ alg: 'HS256' })
        .setExpirationTime(expiry)
        .setIssuedAt()
        .sign(getStudentJWTSecret());
}

export async function verifyStudentToken(token: string): Promise<StudentJwtPayload | null> {
    try {
        const { payload } = await jwtVerify(token, getStudentJWTSecret());
        if (payload.typ !== 'student' || typeof payload.studentId !== 'string') {
            return null;
        }
        return payload as unknown as StudentJwtPayload;
    } catch {
        return null;
    }
}

export async function getAuthStudent(): Promise<StudentJwtPayload | null> {
    const cookieStore = await cookies();
    const token = cookieStore.get('student-token')?.value;
    if (!token) return null;
    return verifyStudentToken(token);
}

export function hashResetToken(rawToken: string): string {
    return crypto.createHash('sha256').update(rawToken.trim()).digest('hex');
}
