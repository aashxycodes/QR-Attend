import { NextRequest, NextResponse } from 'next/server';
import { jwtVerify } from 'jose';

function getJwtSecretBytes(): Uint8Array | null {
    const secret = process.env.JWT_SECRET;
    if (!secret) return null;
    return new TextEncoder().encode(secret);
}

async function verifyStaffCookie(token: string | undefined): Promise<{ role: 'admin' | 'teacher' } | null> {
    if (!token) return null;
    const secret = getJwtSecretBytes();
    if (!secret) return null;
    try {
        const { payload } = await jwtVerify(token, secret);
        const rawTeacherId = typeof payload.teacherId === 'string' ? payload.teacherId.trim() : '';
        const role = rawTeacherId || payload.role === 'teacher' ? 'teacher' : 'admin';
        return { role };
    } catch {
        return null;
    }
}

async function verifyStudentCookie(token: string | undefined): Promise<boolean> {
    if (!token) return false;
    const secret = getJwtSecretBytes();
    if (!secret) return false;
    try {
        const { payload } = await jwtVerify(token, secret);
        return payload.typ === 'student' && typeof payload.studentId === 'string';
    } catch {
        return false;
    }
}

export async function middleware(request: NextRequest) {
    const { pathname } = request.nextUrl;
    const method = request.method.toUpperCase();

    // 1. Cross-site CSRF Origin enforcement for state-changing API mutations
    if (pathname.startsWith('/api/') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
        const origin = request.headers.get('origin');
        if (origin) {
            const expectedHost =
                request.headers.get('x-forwarded-host') ||
                request.headers.get('host') ||
                request.nextUrl.host;
            try {
                const originHost = new URL(origin).host;
                if (expectedHost && originHost !== expectedHost) {
                    return NextResponse.json(
                        { error: 'Forbidden: cross-origin state-changing request rejected.' },
                        { status: 403 }
                    );
                }
            } catch {
                return NextResponse.json(
                    { error: 'Forbidden: invalid Origin header.' },
                    { status: 403 }
                );
            }
        }
        return NextResponse.next();
    }

    // 2. Edge page gating for protected Admin, Teacher, and Student portals
    if (pathname.startsWith('/dashboard')) {
        const staff = await verifyStaffCookie(request.cookies.get('auth-token')?.value);
        if (!staff) {
            return NextResponse.redirect(new URL('/login', request.url));
        }
        if (staff.role === 'teacher') {
            return NextResponse.redirect(new URL('/teacher/dashboard', request.url));
        }
        return NextResponse.next();
    }

    if (pathname.startsWith('/teacher') && pathname !== '/teacher/login') {
        const staff = await verifyStaffCookie(request.cookies.get('auth-token')?.value);
        if (!staff) {
            return NextResponse.redirect(new URL('/teacher/login', request.url));
        }
        if (staff.role !== 'teacher') {
            return NextResponse.redirect(new URL('/dashboard', request.url));
        }
        return NextResponse.next();
    }

    if (
        pathname.startsWith('/student') &&
        pathname !== '/student/login' &&
        pathname !== '/student/register' &&
        pathname !== '/student/forgot-password'
    ) {
        const validStudent = await verifyStudentCookie(request.cookies.get('student-token')?.value);
        if (!validStudent) {
            return NextResponse.redirect(new URL('/student/login', request.url));
        }
        return NextResponse.next();
    }

    return NextResponse.next();
}

export const config = {
    matcher: [
        '/api/:path*',
        '/dashboard/:path*',
        '/teacher/:path*',
        '/student/:path*',
    ],
};
