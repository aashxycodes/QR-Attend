import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuid } from 'uuid';
import { getAuthUser } from '@/lib/auth';
import { requireSameOrigin } from '@/lib/csrf';
import {
    finalizeSessionIfEnded,
    getSessionById,
    getAttendeesBySession,
    getSessionEndUtcMs,
    updateSessionStatus,
    deleteSession,
    getRegisteredStudentById,
    upsertAttendanceStatusByAdmin,
    getStudentsMatchingSession,
    markRemainingClassStudentsAbsent,
    notifyAbsentStudentsForSession,
    hasSessionTargets,
    doesStudentMatchSession,
} from '@/lib/db';

export async function GET(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const { id } = await params;
    const rawSession = await getSessionById(id);
    if (!rawSession) return NextResponse.json({ error: 'Session not found' }, { status: 404 });

    const now = new Date();
    const session = await finalizeSessionIfEnded(rawSession, () => uuid(), now);

    const authUser = await getAuthUser();

    if (authUser && authUser.role === 'teacher' && session.creator_id !== authUser.userId) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (!authUser || (session.creator_id !== authUser.userId && authUser.role !== 'admin')) {
        return NextResponse.json({
            serverNowIso: now.toISOString(),
            session: {
                id: session.id,
                title: session.title,
                subject: session.subject,
                subject_code: session.subject_code,
                description: session.description,
                target_class: session.target_class,
                target_division: session.target_division,
                target_department: session.target_department,
                target_course: session.target_course,
                status: session.status,
                expires_at: session.expires_at,
                created_at: session.created_at,
            },
        });
    }

    const [attendeesList, expectedStudents] = await Promise.all([
        getAttendeesBySession(id),
        getStudentsMatchingSession(session),
    ]);

    return NextResponse.json({
        serverNowIso: now.toISOString(),
        session,
        attendees: attendeesList,
        expectedStudents,
    });
}

export async function PATCH(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const { id } = await params;
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const rawSession = await getSessionById(id);
    if (!rawSession) return NextResponse.json({ error: 'Session not found' }, { status: 404 });
    if (rawSession.creator_id !== user.userId && user.role !== 'admin') {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const session = await finalizeSessionIfEnded(rawSession, () => uuid());
    if (user.role === 'teacher' && session.status !== 'active') {
        return NextResponse.json(
            { error: 'This attendance session is closed and cannot be modified.' },
            { status: 403 }
        );
    }

    const { status } = await request.json();
    if (status === 'active') {
        const endMs = getSessionEndUtcMs(session);
        if (endMs && Date.now() >= endMs) {
            return NextResponse.json(
                { error: 'Cannot reopen an attendance session after its scheduled end time.' },
                { status: 403 }
            );
        }
    }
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
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const { id } = await params;
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const rawSession = await getSessionById(id);
    if (!rawSession) return NextResponse.json({ error: 'Session not found' }, { status: 404 });
    if (rawSession.creator_id !== user.userId && user.role !== 'admin') {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const session = await finalizeSessionIfEnded(rawSession, () => uuid());
    if (user.role === 'teacher' && session.status !== 'active') {
        return NextResponse.json(
            { error: 'This attendance session is closed and cannot be modified.' },
            { status: 403 }
        );
    }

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

        if (hasSessionTargets(session) && !doesStudentMatchSession(student, session)) {
            return NextResponse.json(
                { error: `Student ${student.student_id} (${student.class_name} ${student.division}) does not belong to this session's target class/division.` },
                { status: 403 }
            );
        }

        const record = await upsertAttendanceStatusByAdmin(
            uuid(),
            session.id,
            student.student_id,
            student.full_name,
            status,
            session.subject || session.title
        );

        let emailStatus: { sent: number; skipped: number; failedReasons: string[] } | null = null;
        if (status === 'absent') {
            emailStatus = await notifyAbsentStudentsForSession(session, [
                {
                    studentId: student.student_id,
                    fullName: student.full_name,
                    email: student.email,
                },
            ]).catch((err) => {
                console.error('Non-blocking manual absence email error:', err);
                return { sent: 0, skipped: 1, failedReasons: ['Email dispatch failed.'] };
            });
        }

        return NextResponse.json({ attendee: record, emailStatus });
    } catch (error) {
        console.error('Admin mark attendance error:', error);
        return NextResponse.json({ error: 'Failed to update attendance.' }, { status: 500 });
    }
}

export async function DELETE(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const { id } = await params;
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const rawSession = await getSessionById(id);
    if (!rawSession) return NextResponse.json({ error: 'Session not found' }, { status: 404 });
    if (rawSession.creator_id !== user.userId && user.role !== 'admin') {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const session = await finalizeSessionIfEnded(rawSession, () => uuid());
    if (user.role === 'teacher' && session.status !== 'active') {
        return NextResponse.json(
            { error: 'This attendance session is closed and cannot be modified.' },
            { status: 403 }
        );
    }

    await deleteSession(id);
    return NextResponse.json({ message: 'Session deleted' });
}
