import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuid } from 'uuid';
import { getAuthUser } from '@/lib/auth';
import { finalizeSessionIfEnded, getSessionById } from '@/lib/db';
import { createQrToken, QR_ROTATE_INTERVAL_SECONDS } from '@/lib/qrSecurity';
import { institutionDateTimeToUtcDate } from '@/lib/timetable';

export async function GET(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const user = await getAuthUser();
    if (!user) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const rawSession = await getSessionById(id);

    if (!rawSession) {
        return NextResponse.json({ error: 'Session not found' }, { status: 404 });
    }

    if (rawSession.creator_id !== user.userId && user.role !== 'admin') {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (user.role === 'teacher') {
        const assigned = user.assignedSubject;
        if (!assigned) {
            return NextResponse.json(
                { error: 'No subject is assigned to your teacher account.' },
                { status: 403 }
            );
        }
        const matchesId = rawSession.subject_id ? rawSession.subject_id === assigned.id : true;
        const matchesName =
            !rawSession.subject ||
            rawSession.subject.trim().toLowerCase() === assigned.subjectName.trim().toLowerCase();
        const matchesCode =
            !rawSession.subject_code ||
            rawSession.subject_code.trim().toUpperCase() === assigned.subjectCode.trim().toUpperCase();

        if (!matchesId || !matchesName || !matchesCode) {
            return NextResponse.json(
                { error: 'Session subject does not match your currently assigned subject.' },
                { status: 403 }
            );
        }
    }

    const now = new Date();
    const session = await finalizeSessionIfEnded(rawSession, () => uuid(), now);

    if (session.status !== 'active') {
        return NextResponse.json(
            { error: 'Session is closed and no longer accepting QR scans.' },
            { status: 403 }
        );
    }

    if (session.lecture_date && session.start_time) {
        const startUtc = institutionDateTimeToUtcDate(session.lecture_date, session.start_time);
        if (startUtc && now.getTime() < startUtc.getTime()) {
            return NextResponse.json(
                { error: `Attendance opens at ${session.start_time}.` },
                { status: 403 }
            );
        }
    }

    const { token, expiresInSeconds } = createQrToken(session.id);

    return NextResponse.json({
        token,
        expiresInSeconds,
        rotateIntervalSeconds: QR_ROTATE_INTERVAL_SECONDS,
    });
}
