import { NextRequest, NextResponse } from 'next/server';
import { getAuthTeacher } from '@/lib/auth';
import { getUserById, updateUserProfileById } from '@/lib/db';

export async function PATCH(request: NextRequest) {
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

        return NextResponse.json({
            teacher: {
                id: updated.id,
                teacherId: updated.teacher_id,
                fullName: updated.name,
                email: updated.email,
                department: updated.department || '',
                phone: updated.phone || '',
                institution: updated.institution || '',
                bio: updated.bio || '',
                profilePicture: updated.profile_picture || null,
                createdAt: updated.created_at,
            },
            message: 'Profile updated successfully.',
        });
    } catch (error) {
        console.error('Teacher profile PATCH error:', error);
        return NextResponse.json({ error: 'Failed to update profile.' }, { status: 500 });
    }
}
