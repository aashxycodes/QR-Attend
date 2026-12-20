import { NextRequest, NextResponse } from 'next/server';
import { getAuthAdmin } from '@/lib/auth';
import { clearStudentPasskey, getStudentAccountById, normalizeStudentId } from '@/lib/db';

export async function POST(
    _request: NextRequest,
    { params }: { params: Promise<{ studentId: string }> }
) {
    const admin = await getAuthAdmin();
    if (!admin) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const { studentId } = await params;
        const normalizedId = normalizeStudentId(decodeURIComponent(studentId));
        const account = await getStudentAccountById(normalizedId);

        if (!account) {
            return NextResponse.json(
                { error: 'This student has not registered a portal account yet.' },
                { status: 404 }
            );
        }

        await clearStudentPasskey(normalizedId);
        return NextResponse.json({
            studentId: normalizedId,
            message: `Biometric passkey reset for ${normalizedId}. They can bind a new device on next login.`,
        });
    } catch (error) {
        console.error('Reset student passkey error:', error);
        return NextResponse.json({ error: 'Failed to reset student passkey.' }, { status: 500 });
    }
}
