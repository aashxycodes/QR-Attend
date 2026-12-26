import { NextRequest, NextResponse } from 'next/server';
import { getAuthTeacher } from '@/lib/auth';
import { requireSameOrigin } from '@/lib/csrf';
import { deleteTimetableOverride } from '@/lib/db';

export async function DELETE(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const auth = await getAuthTeacher();
    if (!auth) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const { id } = await params;
        await deleteTimetableOverride(id, auth.userId);
        return NextResponse.json({ message: 'Date modification reverted.' });
    } catch (error) {
        console.error('Delete override error:', error);
        return NextResponse.json({ error: 'Failed to revert modification.' }, { status: 500 });
    }
}
