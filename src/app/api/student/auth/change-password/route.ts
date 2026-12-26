import { NextRequest, NextResponse } from 'next/server';
import { getAuthStudent } from '@/lib/studentAuth';
import { requireSameOrigin } from '@/lib/csrf';
import { getStudentAccountById, updateStudentPassword } from '@/lib/db';
import { hashPassword, verifyPassword } from '@/lib/auth';

export async function POST(request: NextRequest) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const auth = await getAuthStudent();
    if (!auth) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const { currentPassword, newPassword, confirmPassword } = await request.json();

        if (!currentPassword || !newPassword || !confirmPassword) {
            return NextResponse.json({ error: 'All password fields are required.' }, { status: 400 });
        }

        if (typeof newPassword !== 'string' || newPassword.length < 6) {
            return NextResponse.json({ error: 'New password must be at least 6 characters.' }, { status: 400 });
        }

        if (newPassword !== confirmPassword) {
            return NextResponse.json({ error: 'New passwords do not match.' }, { status: 400 });
        }

        const account = await getStudentAccountById(auth.studentId);
        if (!account || !verifyPassword(String(currentPassword), account.password_hash)) {
            return NextResponse.json({ error: 'Current password is incorrect.' }, { status: 401 });
        }

        await updateStudentPassword(auth.studentId, hashPassword(newPassword));
        return NextResponse.json({ message: 'Password updated successfully.' });
    } catch (error) {
        console.error('Change password error:', error);
        return NextResponse.json({ error: 'Failed to update password.' }, { status: 500 });
    }
}
