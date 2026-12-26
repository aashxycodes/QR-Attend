import { NextRequest, NextResponse } from 'next/server';
import {
    getRegisteredStudentById,
    getStudentAccountById,
    normalizeStudentId,
} from '@/lib/db';
import { verifyPassword } from '@/lib/auth';
import { createStudentToken } from '@/lib/studentAuth';
import { requireSameOrigin } from '@/lib/csrf';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';

export async function POST(request: NextRequest) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const ip = getClientIp(request);
    const limit = checkRateLimit(`student-login:${ip}`, 25, 15 * 60 * 1000);
    if (!limit.allowed) {
        return NextResponse.json(
            { error: `Too many login attempts. Retry in ${limit.retryAfterSeconds}s.` },
            { status: 429 }
        );
    }

    try {
        const { studentId, password, rememberMe = true } = await request.json();

        if (!studentId || !password) {
            return NextResponse.json(
                { error: 'Student ID and password are required.' },
                { status: 400 }
            );
        }

        const normalizedId = normalizeStudentId(String(studentId));
        const [registered, account] = await Promise.all([
            getRegisteredStudentById(normalizedId),
            getStudentAccountById(normalizedId),
        ]);

        if (!registered || !account) {
            return NextResponse.json(
                { error: 'Invalid Student ID or password.' },
                { status: 401 }
            );
        }

        const valid = verifyPassword(String(password), account.password_hash);
        if (!valid) {
            return NextResponse.json(
                { error: 'Invalid Student ID or password.' },
                { status: 401 }
            );
        }

        const token = await createStudentToken(
            {
                studentId: registered.student_id,
                accountId: account.id,
                fullName: registered.full_name,
            },
            Boolean(rememberMe)
        );

        const response = NextResponse.json({
            student: {
                studentId: registered.student_id,
                fullName: registered.full_name,
                className: registered.class_name,
                division: registered.division,
                department: registered.department,
                course: registered.course,
                email: registered.email || '',
                profilePicture: account.profile_picture || null,
            },
            message: 'Login successful.',
        });

        const maxAge = rememberMe ? 60 * 60 * 24 * 30 : 60 * 60 * 24;
        response.cookies.set('student-token', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge,
            path: '/',
        });

        return response;
    } catch (error) {
        console.error('Student login error:', error);
        return NextResponse.json({ error: 'Login failed.' }, { status: 500 });
    }
}
