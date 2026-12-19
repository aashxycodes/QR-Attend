import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuid } from 'uuid';
import { getAuthTeacher } from '@/lib/auth';
import {
    getUserById,
    listTimetableEntries,
    listTimetableOverrides,
    upsertTimetableOverride,
} from '@/lib/db';
import {
    doTimeRangesOverlap,
    normalizeTimeHHMM,
    resolveScheduleForDate,
    timeToMinutes,
} from '@/lib/timetable';

export async function GET(request: NextRequest) {
    const auth = await getAuthTeacher();
    if (!auth) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const date = request.nextUrl.searchParams.get('date') || undefined;
    const overrides = await listTimetableOverrides(auth.userId, date);
    return NextResponse.json({ overrides });
}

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
        const action = body.action as 'extra' | 'cancel' | 'reschedule';
        const overrideDate = String(body.overrideDate || '').trim();
        const timetableEntryId = body.timetableEntryId ? String(body.timetableEntryId) : null;

        if (!/^\d{4}-\d{2}-\d{2}$/.test(overrideDate)) {
            return NextResponse.json({ error: 'Valid date (YYYY-MM-DD) is required.' }, { status: 400 });
        }

        if (action !== 'extra' && action !== 'cancel' && action !== 'reschedule') {
            return NextResponse.json({ error: 'Action must be extra, cancel, or reschedule.' }, { status: 400 });
        }

        const [entries, existingOverrides] = await Promise.all([
            listTimetableEntries(auth.userId),
            listTimetableOverrides(auth.userId, overrideDate),
        ]);

        let targetEntry = null;
        if (action !== 'extra') {
            if (!timetableEntryId) {
                return NextResponse.json(
                    { error: 'timetableEntryId is required for cancel or reschedule.' },
                    { status: 400 }
                );
            }
            targetEntry = entries.find((e) => e.id === timetableEntryId) || null;
            if (!targetEntry) {
                return NextResponse.json({ error: 'Timetable lecture entry not found.' }, { status: 404 });
            }
        }

        if (action === 'cancel') {
            const saved = await upsertTimetableOverride({
                id: uuid(),
                teacherId: auth.userId,
                timetableEntryId,
                overrideDate,
                action: 'cancel',
                notes: body.notes ? String(body.notes) : '',
            });
            return NextResponse.json({ override: saved }, { status: 201 });
        }

        const subject = String(body.subject ?? targetEntry?.subject ?? '').trim();
        const subjectCode = String(body.subjectCode ?? targetEntry?.subject_code ?? '').trim();
        const className = String(body.className ?? targetEntry?.class_name ?? '').trim();
        const division = String(body.division ?? targetEntry?.division ?? '').trim();
        const startNorm = normalizeTimeHHMM(String(body.startTime ?? targetEntry?.start_time ?? ''));
        const endNorm = normalizeTimeHHMM(String(body.endTime ?? targetEntry?.end_time ?? ''));
        const room = String(body.room ?? targetEntry?.room ?? '').trim();
        const notes = String(body.notes || '').trim();

        if (!subject || !className || !division || !startNorm || !endNorm) {
            return NextResponse.json(
                { error: 'Subject, class, division, startTime, and endTime are required.' },
                { status: 400 }
            );
        }

        if (timeToMinutes(endNorm) <= timeToMinutes(startNorm)) {
            return NextResponse.json(
                { error: 'End time must be after start time.' },
                { status: 400 }
            );
        }

        // Check overlap against other non-cancelled lectures on that specific date
        const scheduleOnDate = resolveScheduleForDate({
            dateStr: overrideDate,
            entries,
            overrides: existingOverrides,
            sessions: [],
        });

        const conflict = scheduleOnDate.find((lec) => {
            if (lec.isCancelled) return false;
            if (action === 'reschedule' && lec.timetableEntryId === timetableEntryId) return false;
            return doTimeRangesOverlap(startNorm, endNorm, lec.startTime, lec.endTime);
        });

        if (conflict) {
            return NextResponse.json(
                {
                    error: `Time overlaps with "${conflict.subject}" (${conflict.startTime}–${conflict.endTime}) on ${overrideDate}.`,
                },
                { status: 409 }
            );
        }

        const saved = await upsertTimetableOverride({
            id: uuid(),
            teacherId: auth.userId,
            timetableEntryId: action === 'reschedule' ? timetableEntryId : null,
            overrideDate,
            action,
            subject,
            subjectCode,
            className,
            division,
            startTime: startNorm,
            endTime: endNorm,
            room,
            notes,
        });

        return NextResponse.json({ override: saved }, { status: 201 });
    } catch (error) {
        console.error('Create override error:', error);
        return NextResponse.json({ error: 'Failed to save timetable modification.' }, { status: 500 });
    }
}
