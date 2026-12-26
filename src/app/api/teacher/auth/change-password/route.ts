import { NextRequest, NextResponse } from 'next/server';
import { getAuthTeacher, hashPassword, verifyPassword } from '@/lib/auth';
import { requireSameOrigin } from '@/lib/csrf';
import { getUserById, updateUserPasswordById } from '@/lib/db';

export async function POST(request: NextRequest) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const auth = await getAuthTeacher();
    if (!auth) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const { currentPassword, newPassword, confirmPassword } = await request.json();

        if (!currentPassword || !newPassword || !confirmPassword) {
            return NextResponse.json(
                { error: 'Current password, new password, and confirmation are required.' },
                { status: 400 }
            );
        }

        if (typeof newPassword !== 'string' || newPassword.length < 6) {
            return NextResponse.json(
                { error: 'New password must be at least 6 characters.' },
                { status: 400 }
            );
        }

        if (newPassword !== confirmPassword) {
            return NextResponse.json(
                { error: 'New passwords do not match.' },
                { status: 400 }
            );
        }

        const user = await getUserById(auth.userId);
        if (!user || !user.teacher_id || user.is_active === false) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        if (!verifyPassword(String(currentPassword), user.password)) {
            return NextResponse.json({ error: 'Current password is incorrect.' }, { status: 403 });
        }

        await updateUserPasswordById(user.id, hashPassword(newPassword));
        return NextResponse.json({ message: 'Password updated successfully.' });
    } catch (error) {
        console.error('Teacher change password error:', error);
        return NextResponse.json({ error: 'Failed to update password.' }, { status: 500 });
    }
}
