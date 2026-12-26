import { NextRequest, NextResponse } from 'next/server';
import { getAuthAdmin } from '@/lib/auth';
import { requireSameOrigin } from '@/lib/csrf';
import { clearStudentFaceDescriptor, getStudentAccountById, normalizeStudentId } from '@/lib/db';

export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ studentId: string }> }
) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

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

        await clearStudentFaceDescriptor(normalizedId);
        return NextResponse.json({
            studentId: normalizedId,
            message: `Face ID reset for ${normalizedId}. They can re-enroll their face on next scan.`,
        });
    } catch (error) {
        console.error('Reset student Face ID error:', error);
        return NextResponse.json({ error: 'Failed to reset student Face ID.' }, { status: 500 });
    }
}
