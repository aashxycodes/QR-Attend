import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthAdmin } from '@/lib/auth';
import { requireSameOrigin } from '@/lib/csrf';
import { getStudentAccountById, setStudentResetToken, normalizeStudentId } from '@/lib/db';
import { hashResetToken } from '@/lib/studentAuth';

export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ studentId: string }> }
) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const user = await getAuthAdmin();
    if (!user) {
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

        const rawCode = crypto.randomBytes(4).toString('hex').toUpperCase();
        const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
        await setStudentResetToken(normalizedId, hashResetToken(rawCode), expiresAt);

        return NextResponse.json({
            studentId: normalizedId,
            resetCode: rawCode,
            expiresAt,
            message: '15-minute reset code generated.',
        });
    } catch (error) {
        console.error('Generate reset code error:', error);
        return NextResponse.json({ error: 'Failed to generate reset code.' }, { status: 500 });
    }
}
