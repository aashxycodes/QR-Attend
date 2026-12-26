import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuid } from 'uuid';
import { getAuthTeacher } from '@/lib/auth';
import { requireSameOrigin } from '@/lib/csrf';
import {
    finalizeSessionIfEnded,
    getAttendeesBySession,
    getSessionById,
    getStudentsMatchingSession,
    markRemainingClassStudentsAbsent,
    normalizeStudentId,
    updateSessionStatus,
} from '@/lib/db';

export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const auth = await getAuthTeacher();
    if (!auth) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const rawSession = await getSessionById(id);
    if (!rawSession) {
        return NextResponse.json({ error: 'Session not found.' }, { status: 404 });
    }
    if (rawSession.creator_id !== auth.userId) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    try {
        const body = await request.json().catch(() => ({}));
        if (body.confirm !== true) {
            return NextResponse.json(
                { error: 'Explicit confirmation is required to close attendance.' },
                { status: 400 }
            );
        }

        const session = await finalizeSessionIfEnded(rawSession, () => uuid());

        let newlyMarkedAbsent = 0;
        if (session.status !== 'closed') {
            newlyMarkedAbsent = await markRemainingClassStudentsAbsent(
                session,
                () => uuid(),
                'Teacher/Admin Manual'
            );
            await updateSessionStatus(session.id, 'closed');
        }

        const [updatedSession, attendees, expectedStudents] = await Promise.all([
            getSessionById(session.id),
            getAttendeesBySession(session.id),
            getStudentsMatchingSession(session),
        ]);

        const present = attendees.filter((a) => a.status !== 'absent');
        const absentFromAttendees = attendees.filter((a) => a.status === 'absent');
        const attendeeIdSet = new Set(attendees.map((a) => normalizeStudentId(a.student_id)));
        const extraAbsentFromRegistry = expectedStudents
            .filter((s) => !attendeeIdSet.has(normalizeStudentId(s.student_id)))
            .map((s) => ({
                id: `absent-${s.student_id}`,
                session_id: session.id,
                student_id: s.student_id,
                student_name: s.full_name,
                status: 'absent',
                marked_at: updatedSession?.created_at || new Date().toISOString(),
            }));

        const absent = [...absentFromAttendees, ...extraAbsentFromRegistry];
        const totalRegistered = expectedStudents.length > 0
            ? expectedStudents.length
            : present.length + absent.length;
        const attendancePercentage = totalRegistered > 0
            ? Math.round((present.length / totalRegistered) * 1000) / 10
            : 0;

        return NextResponse.json({
            message: `Session closed. ${present.length} present, ${absent.length} absent.`,
            newlyMarkedAbsent,
            session: updatedSession,
            report: {
                totalRegistered,
                presentCount: present.length,
                absentCount: absent.length,
                attendancePercentage,
                present,
                absent,
            },
        });
    } catch (error) {
        console.error('Close teacher session error:', error);
        return NextResponse.json({ error: 'Failed to close attendance session.' }, { status: 500 });
    }
}
