import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuid } from 'uuid';
import { getAuthUser } from '@/lib/auth';
import {
    getSessionById,
    getAttendeesBySession,
    updateSessionStatus,
    deleteSession,
    getRegisteredStudentById,
    upsertAttendanceStatusByAdmin,
    getStudentsMatchingSession,
    markRemainingClassStudentsAbsent,
} from '@/lib/db';

export async function GET(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const { id } = await params;
    let session = await getSessionById(id);
    if (!session) return NextResponse.json({ error: 'Session not found' }, { status: 404 });

    if (session.status === 'active' && session.expires_at && new Date() > new Date(session.expires_at)) {
        await updateSessionStatus(id, 'expired');
        session = { ...session, status: 'expired' };
    }

    const [attendeesList, expectedStudents] = await Promise.all([
        getAttendeesBySession(id),
        getStudentsMatchingSession(session),
    ]);

    return NextResponse.json({
        session,
        attendees: attendeesList,
        expectedStudents,
    });
}

export async function PATCH(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const { id } = await params;
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const session = await getSessionById(id);
    if (!session) return NextResponse.json({ error: 'Session not found' }, { status: 404 });
    if (session.creator_id !== user.userId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const { status } = await request.json();
    if (status) {
        await updateSessionStatus(id, status);
    }

    const updated = await getSessionById(id);
    return NextResponse.json({ session: updated });
}

export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const { id } = await params;
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const session = await getSessionById(id);
    if (!session) return NextResponse.json({ error: 'Session not found' }, { status: 404 });
    if (session.creator_id !== user.userId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    try {
        const body = await request.json();

        if (body.action === 'mark_remaining_absent') {
            const markedCount = await markRemainingClassStudentsAbsent(session, () => uuid());
            if (body.closeSession) {
                await updateSessionStatus(id, 'closed');
            }
            return NextResponse.json({
                message: `Marked ${markedCount} unmarked class student(s) as Absent.`,
                markedCount,
            });
        }

        const { studentId, status } = body;
        if (!studentId || (status !== 'present' && status !== 'absent')) {
            return NextResponse.json({ error: 'Valid studentId and status (present/absent) are required.' }, { status: 400 });
        }

        const student = await getRegisteredStudentById(String(studentId));
        if (!student) {
            return NextResponse.json({ error: 'Student ID not found in central registry.' }, { status: 404 });
        }

        const record = await upsertAttendanceStatusByAdmin(
            uuid(),
            session.id,
            student.student_id,
            student.full_name,
            status,
            session.subject || session.title
        );

        return NextResponse.json({ attendee: record });
    } catch (error) {
        console.error('Admin mark attendance error:', error);
        return NextResponse.json({ error: 'Failed to update attendance.' }, { status: 500 });
    }
}

export async function DELETE(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const { id } = await params;
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const session = await getSessionById(id);
    if (!session) return NextResponse.json({ error: 'Session not found' }, { status: 404 });
    if (session.creator_id !== user.userId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    await deleteSession(id);
    return NextResponse.json({ message: 'Session deleted' });
}
