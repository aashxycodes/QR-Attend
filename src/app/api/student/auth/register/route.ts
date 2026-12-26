import { NextRequest, NextResponse } from 'next/server';
import {
    getRegisteredStudentById,
    getStudentAccountById,
    createStudentAccount,
    normalizeStudentId,
} from '@/lib/db';
import { hashPassword } from '@/lib/auth';
import { createStudentToken } from '@/lib/studentAuth';
import { requireSameOrigin } from '@/lib/csrf';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';

function normalizeName(name: string): string {
    return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

export async function POST(request: NextRequest) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const ip = getClientIp(request);
    const limit = checkRateLimit(`student-register:${ip}`, 10, 15 * 60 * 1000);
    if (!limit.allowed) {
        return NextResponse.json(
            { error: `Too many registration attempts. Retry in ${limit.retryAfterSeconds}s.` },
            { status: 429 }
        );
    }

    try {
        const { studentId, fullName, password, confirmPassword } = await request.json();

        if (!studentId || !fullName || !password || !confirmPassword) {
            return NextResponse.json(
                { error: 'Student ID, Full Name, Password, and Confirm Password are required.' },
                { status: 400 }
            );
        }

        if (typeof password !== 'string' || password.length < 6) {
            return NextResponse.json(
                { error: 'Password must be at least 6 characters.' },
                { status: 400 }
            );
        }

        if (password !== confirmPassword) {
            return NextResponse.json(
                { error: 'Passwords do not match.' },
                { status: 400 }
            );
        }

        const normalizedId = normalizeStudentId(String(studentId));
        const registered = await getRegisteredStudentById(normalizedId);

        if (!registered || normalizeName(String(fullName)) !== normalizeName(registered.full_name)) {
            return NextResponse.json(
                { error: 'Student ID or Full Name does not match the central student registry. Contact your administrator.' },
                { status: 403 }
            );
        }

        const existingAccount = await getStudentAccountById(normalizedId);
        if (existingAccount) {
            return NextResponse.json(
                { error: 'An account already exists for this Student ID. Please sign in.' },
                { status: 409 }
            );
        }

        const passwordHash = hashPassword(password);
        const account = await createStudentAccount(normalizedId, passwordHash);

        const token = await createStudentToken(
            {
                studentId: registered.student_id,
                accountId: account.id,
                fullName: registered.full_name,
            },
            true
        );

        const response = NextResponse.json(
            {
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
                message: 'Student account registered successfully.',
            },
            { status: 201 }
        );

        response.cookies.set('student-token', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 60 * 60 * 24 * 30,
            path: '/',
        });

        return response;
    } catch (error: unknown) {
        console.error('Student register error:', error);
        const errObj = error as { code?: string; message?: string } | null;
        if (errObj?.code === '42P01' || errObj?.code === 'PGRST205') {
            return NextResponse.json(
                { error: 'Student database tables do not exist yet. Run Supabase_Instructions_Frontend.md in Supabase SQL Editor.' },
                { status: 500 }
            );
        }
        if (errObj?.code === '42501') {
            return NextResponse.json(
                { error: 'Supabase RLS policy is blocking registration. Disable RLS or allow anon key access on students_registry and student_accounts.' },
                { status: 403 }
            );
        }
        return NextResponse.json(
            { error: errObj?.message || 'Registration failed.' },
            { status: 500 }
        );
    }
}
