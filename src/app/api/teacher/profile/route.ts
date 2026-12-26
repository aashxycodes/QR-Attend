import { NextRequest, NextResponse } from 'next/server';
import { createToken, getAuthTeacher } from '@/lib/auth';
import { requireSameOrigin } from '@/lib/csrf';
import { getUserById, updateUserProfileById } from '@/lib/db';

export async function PATCH(request: NextRequest) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const auth = await getAuthTeacher();
    if (!auth) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const user = await getUserById(auth.userId);
        if (!user || !user.teacher_id || user.is_active === false) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await request.json();
        const updated = await updateUserProfileById(user.id, {
            name: body.fullName !== undefined ? String(body.fullName) : undefined,
            email: body.email !== undefined ? String(body.email) : undefined,
            department: body.department !== undefined ? String(body.department) : undefined,
            phone: body.phone !== undefined ? String(body.phone) : undefined,
            institution: body.institution !== undefined ? String(body.institution) : undefined,
            bio: body.bio !== undefined ? String(body.bio) : undefined,
        });

        const refreshedToken = await createToken(
            updated.id,
            updated.email,
            updated.name,
            'teacher',
            updated.teacher_id
        );

        const response = NextResponse.json({
            teacher: {
                id: updated.id,
                teacherId: updated.teacher_id,
                fullName: updated.name,
                email: updated.email,
                assignedSubject: user.assigned_subject
                    ? {
                        id: user.assigned_subject.id,
                        subjectName: user.assigned_subject.subject_name,
                        subjectCode: user.assigned_subject.subject_code,
                    }
                    : null,
                department: updated.department || '',
                phone: updated.phone || '',
                institution: updated.institution || '',
                bio: updated.bio || '',
                profilePicture: updated.profile_picture || null,
                createdAt: updated.created_at,
            },
            message: 'Profile updated successfully.',
        });

        response.cookies.set('auth-token', refreshedToken, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 60 * 60 * 24 * 7,
            path: '/',
        });

        return response;
    } catch (error: unknown) {
        console.error('Teacher profile PATCH error:', error);
        const errObj = error as { code?: string; message?: string } | null;
        if (errObj?.code === '23505') {
            return NextResponse.json({ error: 'An account with this email already exists.' }, { status: 409 });
        }
        return NextResponse.json({ error: 'Failed to update profile.' }, { status: 500 });
    }
}
