import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuid } from 'uuid';
import { getAuthTeacher } from '@/lib/auth';
import {
    createSession,
    findLectureSessionForDate,
    getUserById,
    listTimetableEntries,
    listTimetableOverrides,
} from '@/lib/db';
import { resolveScheduleForDate } from '@/lib/timetable';

export async function POST(request: NextRequest) {
    const auth = await getAuthTeacher();
    if (!auth) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const teacherUser = await getUserById(auth.userId);
    if (!teacherUser || !teacherUser.teacher_id || teacherUser.is_active === false) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const body = await request.json();
        const lectureDate = String(body.date || '').trim();
        const timetableEntryId = body.timetableEntryId ? String(body.timetableEntryId) : null;
        const timetableOverrideId = body.timetableOverrideId ? String(body.timetableOverrideId) : null;
        const expiresInMinutes = Number(body.expiresInMinutes) || 120;

        if (!/^\d{4}-\d{2}-\d{2}$/.test(lectureDate)) {
            return NextResponse.json({ error: 'Valid lecture date (YYYY-MM-DD) is required.' }, { status: 400 });
        }

        if (!timetableEntryId && !timetableOverrideId) {
            return NextResponse.json(
                { error: 'A timetable lecture reference is required.' },
                { status: 400 }
            );
        }

        const [entries, overrides] = await Promise.all([
            listTimetableEntries(auth.userId),
            listTimetableOverrides(auth.userId, lectureDate),
        ]);

        const resolvedLectures = resolveScheduleForDate({
            dateStr: lectureDate,
            entries,
            overrides,
            sessions: [],
        });

        const matchedLecture = resolvedLectures.find(
            (l) =>
                (timetableOverrideId && l.timetableOverrideId === timetableOverrideId) ||
                (timetableEntryId && l.timetableEntryId === timetableEntryId)
        );

        if (!matchedLecture) {
            return NextResponse.json({ error: 'Scheduled lecture not found for your account.' }, { status: 404 });
        }

        if (matchedLecture.isCancelled) {
            return NextResponse.json({ error: 'Cannot start attendance for a cancelled lecture.' }, { status: 400 });
        }

        const existingSession = await findLectureSessionForDate({
            creatorId: auth.userId,
            lectureDate,
            timetableEntryId: matchedLecture.timetableEntryId,
            timetableOverrideId: matchedLecture.timetableOverrideId,
        });

        if (existingSession) {
            return NextResponse.json({ session: existingSession, reused: true });
        }

        const expiresAt = expiresInMinutes > 0
            ? new Date(Date.now() + expiresInMinutes * 60 * 1000).toISOString()
            : null;

        const timeLabel = `${matchedLecture.startTime}–${matchedLecture.endTime}`;
        const roomLabel = matchedLecture.room ? ` · ${matchedLecture.room}` : '';
        const title = `${matchedLecture.subject} (${matchedLecture.className} ${matchedLecture.division})`;
        const description = `${lectureDate} · ${timeLabel}${roomLabel}`;

        const session = await createSession(
            uuid(),
            title,
            description,
            auth.userId,
            expiresAt,
            matchedLecture.subject,
            {
                targetClass: matchedLecture.className,
                targetDivision: matchedLecture.division,
                timetableEntryId: matchedLecture.timetableEntryId,
                timetableOverrideId: matchedLecture.timetableOverrideId,
                lectureDate,
                startTime: matchedLecture.startTime,
                endTime: matchedLecture.endTime,
                room: matchedLecture.room,
            }
        );

        return NextResponse.json({ session, reused: false }, { status: 201 });
    } catch (error) {
        console.error('Teacher start session error:', error);
        return NextResponse.json({ error: 'Failed to start attendance session.' }, { status: 500 });
    }
}
