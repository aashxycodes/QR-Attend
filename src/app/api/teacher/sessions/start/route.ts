import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuid } from 'uuid';
import { getAuthTeacher } from '@/lib/auth';
import { requireSameOrigin } from '@/lib/csrf';
import {
    createSession,
    finalizeSessionIfEnded,
    findLectureSessionForDate,
    listTimetableEntries,
    listTimetableOverrides,
} from '@/lib/db';
import {
    evaluateLectureAttendanceWindow,
    getInstitutionTimezone,
    institutionDateTimeToUtcDate,
    resolveScheduleForDate,
} from '@/lib/timetable';

export async function POST(request: NextRequest) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const auth = await getAuthTeacher();
    if (!auth) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const assigned = auth.assignedSubject;
    if (!assigned) {
        return NextResponse.json(
            { error: 'No subject is assigned to your teacher account. Contact your administrator first.' },
            { status: 403 }
        );
    }

    try {
        const body = await request.json();
        const lectureDate = String(body.date || '').trim();
        const timetableEntryId = body.timetableEntryId ? String(body.timetableEntryId) : null;
        const timetableOverrideId = body.timetableOverrideId ? String(body.timetableOverrideId) : null;

        if (!/^\d{4}-\d{2}-\d{2}$/.test(lectureDate)) {
            return NextResponse.json({ error: 'Valid lecture date (YYYY-MM-DD) is required.' }, { status: 400 });
        }

        if (!timetableEntryId && !timetableOverrideId) {
            return NextResponse.json(
                { error: 'A timetable lecture reference is required.' },
                { status: 400 }
            );
        }

        const now = new Date();
        const timeZone = getInstitutionTimezone();

        const [entries, overrides] = await Promise.all([
            listTimetableEntries(auth.userId),
            listTimetableOverrides(auth.userId, lectureDate),
        ]);

        const resolvedLectures = resolveScheduleForDate({
            dateStr: lectureDate,
            entries,
            overrides,
            sessions: [],
            now,
            timeZone,
        });

        const matchedLecture = resolvedLectures.find(
            (l) =>
                (timetableOverrideId && l.timetableOverrideId === timetableOverrideId) ||
                (timetableEntryId && l.timetableEntryId === timetableEntryId)
        );

        if (!matchedLecture) {
            return NextResponse.json(
                { error: 'Scheduled lecture not found for your account.' },
                { status: 404 }
            );
        }

        if (matchedLecture.isCancelled) {
            return NextResponse.json(
                { error: 'Cannot start attendance for a cancelled lecture.' },
                { status: 400 }
            );
        }

        // Enforce single-subject-per-teacher restriction
        const subjectMatchesId = matchedLecture.subjectId
            ? matchedLecture.subjectId === assigned.id
            : true;
        const subjectMatchesName =
            matchedLecture.subject.trim().toLowerCase() === assigned.subjectName.trim().toLowerCase() ||
            matchedLecture.subject.trim().toLowerCase() === assigned.subjectCode.trim().toLowerCase();
        const subjectMatchesCode =
            !matchedLecture.subjectCode ||
            matchedLecture.subjectCode.trim().toUpperCase() === assigned.subjectCode.trim().toUpperCase();

        if (!subjectMatchesId || !subjectMatchesName || !subjectMatchesCode) {
            return NextResponse.json(
                {
                    error: `You can only open attendance for your assigned subject (${assigned.subjectName} (${assigned.subjectCode})).`,
                },
                { status: 403 }
            );
        }

        const existingSessionRaw = await findLectureSessionForDate({
            creatorId: auth.userId,
            lectureDate,
            timetableEntryId: matchedLecture.timetableEntryId,
            timetableOverrideId: matchedLecture.timetableOverrideId,
        });

        const windowState = evaluateLectureAttendanceWindow({
            dateStr: lectureDate,
            startTime: matchedLecture.startTime,
            endTime: matchedLecture.endTime,
            isCancelled: matchedLecture.isCancelled,
            now,
            timeZone,
        });

        if (existingSessionRaw) {
            const existingSession = await finalizeSessionIfEnded(existingSessionRaw, () => uuid(), now);
            if (existingSession.status === 'active' && windowState === 'active_window') {
                return NextResponse.json({ session: existingSession, reused: true });
            }
            return NextResponse.json(
                {
                    error: 'This attendance session is already closed.',
                    session: existingSession,
                },
                { status: 403 }
            );
        }

        // Never create a session or attendance records before start time or after end time
        if (windowState === 'before_start') {
            return NextResponse.json(
                {
                    error: `Attendance will be available when the scheduled lecture begins (${matchedLecture.startTime}).`,
                },
                { status: 403 }
            );
        }

        if (windowState === 'ended') {
            return NextResponse.json(
                {
                    error: `Scheduled lecture ended at ${matchedLecture.endTime}. Attendance cannot be opened after the lecture end time.`,
                },
                { status: 403 }
            );
        }

        const endUtc = institutionDateTimeToUtcDate(lectureDate, matchedLecture.endTime, timeZone);
        if (!endUtc || endUtc.getTime() <= now.getTime()) {
            return NextResponse.json(
                { error: 'Lecture time window has already elapsed.' },
                { status: 403 }
            );
        }

        const expiresAt = endUtc.toISOString();
        const timeLabel = `${matchedLecture.startTime}–${matchedLecture.endTime}`;
        const roomLabel = matchedLecture.room ? ` · ${matchedLecture.room}` : '';
        const title = `${assigned.subjectName} (${assigned.subjectCode}) · ${matchedLecture.className} ${matchedLecture.division}`;
        const description = `${lectureDate} · ${timeLabel}${roomLabel}`;

        const session = await createSession(
            uuid(),
            title,
            description,
            auth.userId,
            expiresAt,
            assigned.subjectName,
            {
                subjectId: assigned.id,
                subjectCode: assigned.subjectCode,
                targetClass: matchedLecture.className,
                targetDivision: matchedLecture.division,
                timetableEntryId: matchedLecture.timetableEntryId,
                timetableOverrideId: matchedLecture.timetableOverrideId,
                lectureDate,
                startTime: matchedLecture.startTime,
                endTime: matchedLecture.endTime,
                room: matchedLecture.room,
                openedAt: now.toISOString(),
            }
        );

        return NextResponse.json({ session, reused: false }, { status: 201 });
    } catch (error) {
        console.error('Teacher start session error:', error);
        return NextResponse.json({ error: 'Failed to start attendance session.' }, { status: 500 });
    }
}
