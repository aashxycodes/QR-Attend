import { NextRequest, NextResponse } from 'next/server';
import { getTeacherByTeacherId, normalizeTeacherId } from '@/lib/db';
import { verifyPassword, createToken } from '@/lib/auth';
import { requireSameOrigin } from '@/lib/csrf';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';

export async function POST(request: NextRequest) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const ip = getClientIp(request);
    const limit = checkRateLimit(`teacher-login:${ip}`, 20, 15 * 60 * 1000);
    if (!limit.allowed) {
        return NextResponse.json(
            { error: `Too many login attempts. Retry in ${limit.retryAfterSeconds}s.` },
            { status: 429 }
        );
    }

    try {
        const { teacherId, password } = await request.json();

        if (!teacherId || !password) {
            return NextResponse.json(
                { error: 'Teacher ID and password are required.' },
                { status: 400 }
            );
        }

        const normalizedId = normalizeTeacherId(String(teacherId));
        const teacher = await getTeacherByTeacherId(normalizedId);

        if (!teacher || !teacher.teacher_id) {
            return NextResponse.json(
                { error: 'Invalid Teacher ID or password.' },
                { status: 401 }
            );
        }

        if (teacher.is_active === false) {
            return NextResponse.json(
                { error: 'Your teacher account has been deactivated. Contact your administrator.' },
                { status: 403 }
            );
        }

        const valid = verifyPassword(String(password), teacher.password);
        if (!valid) {
            return NextResponse.json(
                { error: 'Invalid Teacher ID or password.' },
                { status: 401 }
            );
        }

        const token = await createToken(
            teacher.id,
            teacher.email,
            teacher.name,
            'teacher',
            teacher.teacher_id
        );

        const response = NextResponse.json({
            teacher: {
                id: teacher.id,
                teacherId: teacher.teacher_id,
                fullName: teacher.name,
                email: teacher.email,
                assignedSubject: teacher.assigned_subject
                    ? {
                        id: teacher.assigned_subject.id,
                        subjectName: teacher.assigned_subject.subject_name,
                        subjectCode: teacher.assigned_subject.subject_code,
                    }
                    : null,
                department: teacher.department || '',
                phone: teacher.phone || '',
                institution: teacher.institution || '',
                bio: teacher.bio || '',
                profilePicture: teacher.profile_picture || null,
            },
            message: 'Login successful',
        });

        response.cookies.set('auth-token', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 60 * 60 * 24 * 7,
            path: '/',
        });

        return response;
    } catch (error) {
        console.error('Teacher login error:', error);
        return NextResponse.json({ error: 'Login failed.' }, { status: 500 });
    }
}
