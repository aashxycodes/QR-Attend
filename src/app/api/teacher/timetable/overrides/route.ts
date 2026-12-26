import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuid } from 'uuid';
import { getAuthTeacher } from '@/lib/auth';
import { requireSameOrigin } from '@/lib/csrf';
import {
    getValidClassDivisionSet,
    listAllTimetableEntries,
    listAllTimetableOverrides,
    listTimetableEntries,
    listTimetableOverrides,
    upsertTimetableOverride,
    type TimetableEntryRecord,
    type TimetableOverrideRecord,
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
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const auth = await getAuthTeacher();
    if (!auth) {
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

        // Enforce one-subject-per-teacher rule on backend
        const assigned = auth.assignedSubject;
        if (!assigned) {
            return NextResponse.json(
                { error: 'No subject is assigned to your teacher account. Contact your administrator first.' },
                { status: 403 }
            );
        }

        const reqSubjectId = typeof body.subjectId === 'string' ? body.subjectId.trim() : '';
        const reqSubjectName = typeof body.subject === 'string' ? body.subject.trim() : '';
        const reqSubjectCode = typeof body.subjectCode === 'string' ? body.subjectCode.trim() : '';

        if (reqSubjectId && reqSubjectId !== assigned.id) {
            return NextResponse.json(
                { error: `You can only schedule lectures for your assigned subject (${assigned.subjectName} (${assigned.subjectCode})).` },
                { status: 403 }
            );
        }
        if (
            reqSubjectName &&
            reqSubjectName.toLowerCase() !== assigned.subjectName.toLowerCase() &&
            reqSubjectName.toLowerCase() !== assigned.subjectCode.toLowerCase()
        ) {
            return NextResponse.json(
                { error: `You can only schedule lectures for your assigned subject (${assigned.subjectName} (${assigned.subjectCode})).` },
                { status: 403 }
            );
        }
        if (reqSubjectCode && reqSubjectCode.toUpperCase() !== assigned.subjectCode.toUpperCase()) {
            return NextResponse.json(
                { error: `You can only schedule lectures for your assigned subject (${assigned.subjectName} (${assigned.subjectCode})).` },
                { status: 403 }
            );
        }

        const className = String(body.className ?? targetEntry?.class_name ?? '').trim();
        const division = String(body.division ?? targetEntry?.division ?? '').trim();
        const startNorm = normalizeTimeHHMM(String(body.startTime ?? targetEntry?.start_time ?? ''));
        const endNorm = normalizeTimeHHMM(String(body.endTime ?? targetEntry?.end_time ?? ''));
        const room = String(body.room ?? targetEntry?.room ?? '').trim();
        const notes = String(body.notes || '').trim();

        if (!className || !division || !startNorm || !endNorm) {
            return NextResponse.json(
                { error: 'Class, division, startTime, and endTime are required.' },
                { status: 400 }
            );
        }

        if (action === 'extra' && !room) {
            return NextResponse.json(
                { error: 'Room number is required for creating an extra lecture.' },
                { status: 400 }
            );
        }

        if (timeToMinutes(endNorm) <= timeToMinutes(startNorm)) {
            return NextResponse.json(
                { error: 'End time must be later than start time.' },
                { status: 400 }
            );
        }

        const [validClassDivisions, allEntries, allDateOverrides] = await Promise.all([
            getValidClassDivisionSet(),
            listAllTimetableEntries(),
            listAllTimetableOverrides(overrideDate),
        ]);

        if (validClassDivisions.size > 0) {
            const pairKey = `${className.toLowerCase()}::${division.toLowerCase()}`;
            if (!validClassDivisions.has(pairKey)) {
                return NextResponse.json(
                    { error: `Class "${className}" / Division "${division}" was not found in the student registry.` },
                    { status: 400 }
                );
            }
        }

        // 1. Check overlap against this teacher's own non-cancelled schedule on overrideDate
        const ownSchedule = resolveScheduleForDate({
            dateStr: overrideDate,
            entries,
            overrides: existingOverrides,
            sessions: [],
        });

        const ownConflict = ownSchedule.find((lec) => {
            if (lec.isCancelled) return false;
            if (action === 'reschedule' && lec.timetableEntryId === timetableEntryId) return false;
            return doTimeRangesOverlap(startNorm, endNorm, lec.startTime, lec.endTime);
        });

        if (ownConflict) {
            return NextResponse.json(
                {
                    error: `Time overlaps with your scheduled lecture "${ownConflict.subject}" (${ownConflict.startTime}–${ownConflict.endTime}) on ${overrideDate}.`,
                },
                { status: 409 }
            );
        }

        // 2. Check cross-teacher overlap for the same Class + Division on overrideDate
        const entriesByTeacher = new Map<string, TimetableEntryRecord[]>();
        for (const e of allEntries) {
            if (e.teacher_id === auth.userId) continue;
            const list = entriesByTeacher.get(e.teacher_id) || [];
            list.push(e);
            entriesByTeacher.set(e.teacher_id, list);
        }
        const overridesByTeacher = new Map<string, TimetableOverrideRecord[]>();
        for (const o of allDateOverrides) {
            if (o.teacher_id === auth.userId) continue;
            const list = overridesByTeacher.get(o.teacher_id) || [];
            list.push(o);
            overridesByTeacher.set(o.teacher_id, list);
        }

        const otherTeacherIds = new Set<string>([
            ...Array.from(entriesByTeacher.keys()),
            ...Array.from(overridesByTeacher.keys()),
        ]);

        const targetCls = className.toLowerCase();
        const targetDiv = division.toLowerCase();

        for (const otherId of Array.from(otherTeacherIds)) {
            const otherSchedule = resolveScheduleForDate({
                dateStr: overrideDate,
                entries: entriesByTeacher.get(otherId) || [],
                overrides: overridesByTeacher.get(otherId) || [],
                sessions: [],
            });
            const classConflict = otherSchedule.find(
                (lec) =>
                    !lec.isCancelled &&
                    lec.className.trim().toLowerCase() === targetCls &&
                    lec.division.trim().toLowerCase() === targetDiv &&
                    doTimeRangesOverlap(startNorm, endNorm, lec.startTime, lec.endTime)
            );
            if (classConflict) {
                return NextResponse.json(
                    {
                        error: `Class ${className} / Div ${division} already has "${classConflict.subject}" (${classConflict.startTime}–${classConflict.endTime}) on ${overrideDate}.`,
                    },
                    { status: 409 }
                );
            }
        }

        const saved = await upsertTimetableOverride({
            id: uuid(),
            teacherId: auth.userId,
            timetableEntryId: action === 'reschedule' ? timetableEntryId : null,
            overrideDate,
            action,
            subjectId: assigned.id,
            subject: assigned.subjectName,
            subjectCode: assigned.subjectCode,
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
