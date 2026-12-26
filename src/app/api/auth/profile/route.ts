import { NextRequest, NextResponse } from 'next/server';
import { createToken, getAuthUser, resolveEffectiveRole } from '@/lib/auth';
import { requireSameOrigin } from '@/lib/csrf';
import { getUserById, updateUserProfileById } from '@/lib/db';

// GET /api/auth/profile — get full profile info
export async function GET() {
    const authUser = await getAuthUser();
    if (!authUser) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const user = await getUserById(authUser.userId);
    if (!user) {
        return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    return NextResponse.json({
        user: {
            id: user.id,
            name: user.name,
            email: user.email,
            role: resolveEffectiveRole(user.role, user.teacher_id),
            teacherId: user.teacher_id || null,
            department: user.department || '',
            phone: user.phone || '',
            institution: user.institution || '',
            bio: user.bio || '',
            profilePicture: user.profile_picture || null,
            created_at: user.created_at,
        },
    });
}

// PATCH /api/auth/profile — update profile fields
export async function PATCH(request: NextRequest) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const authUser = await getAuthUser();
    if (!authUser) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const body = await request.json();
        const { name, email, phone, institution, department, bio } = body;

        if (
            name === undefined &&
            email === undefined &&
            phone === undefined &&
            institution === undefined &&
            department === undefined &&
            bio === undefined
        ) {
            return NextResponse.json({ error: 'No fields to update' }, { status: 400 });
        }

        const data = await updateUserProfileById(authUser.userId, {
            name,
            email,
            phone,
            institution,
            department,
            bio,
        });

        const effectiveRole = resolveEffectiveRole(data.role, data.teacher_id);
        const refreshedToken = await createToken(
            data.id,
            data.email,
            data.name,
            effectiveRole,
            data.teacher_id
        );

        const response = NextResponse.json({
            user: {
                id: data.id,
                name: data.name,
                email: data.email,
                role: effectiveRole,
                teacherId: data.teacher_id || null,
                department: data.department || '',
                phone: data.phone || '',
                institution: data.institution || '',
                bio: data.bio || '',
                profilePicture: data.profile_picture || null,
                created_at: data.created_at,
            },
            message: 'Profile updated successfully',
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
        console.error('Profile update error:', error);
        const errObj = error as { code?: string; message?: string } | null;
        if (errObj?.code === '23505') {
            return NextResponse.json({ error: 'An account with this email already exists.' }, { status: 409 });
        }
        return NextResponse.json({ error: 'Failed to update profile' }, { status: 500 });
    }
}
