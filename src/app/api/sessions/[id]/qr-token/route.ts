import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { getSessionById, updateSessionStatus } from '@/lib/db';
import { createQrToken, getProjectorPinInfo } from '@/lib/qrSecurity';

export async function GET(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const user = await getAuthUser();
    if (!user) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const session = await getSessionById(id);

    if (!session) {
        return NextResponse.json({ error: 'Session not found' }, { status: 404 });
    }

    if (session.creator_id !== user.userId) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (session.status === 'active' && session.expires_at && new Date() > new Date(session.expires_at)) {
        await updateSessionStatus(session.id, 'expired');
        return NextResponse.json({ error: 'Session expired' }, { status: 403 });
    }

    if (session.status !== 'active') {
        return NextResponse.json({ error: 'Session is not active' }, { status: 403 });
    }

    const { token, expiresInSeconds } = createQrToken(session.id);
    const { pin, pinRemainingSeconds } = getProjectorPinInfo(session.id);

    return NextResponse.json({
        token,
        expiresInSeconds,
        pin,
        pinRemainingSeconds,
    });
}
