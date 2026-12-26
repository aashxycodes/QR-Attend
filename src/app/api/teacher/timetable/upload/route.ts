import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuid } from 'uuid';
import { getAuthTeacher } from '@/lib/auth';
import { requireSameOrigin } from '@/lib/csrf';
import {
    getValidClassDivisionSet,
    listAllTimetableEntries,
    listTimetableEntries,
    saveTimetableEntries,
} from '@/lib/db';
import { validateTimetableCsv } from '@/lib/timetable';

export async function POST(request: NextRequest) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const auth = await getAuthTeacher();
    if (!auth) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!auth.assignedSubject) {
        return NextResponse.json(
            { error: 'No subject is assigned to your teacher account. Contact your administrator to assign a subject first.' },
            { status: 403 }
        );
    }

    try {
        const body = await request.json();
        const csvText = typeof body.csvText === 'string' ? body.csvText : '';
        const mode: 'replace' | 'append' = body.mode === 'replace' ? 'replace' : 'append';
        const previewOnly = Boolean(body.previewOnly);

        if (!csvText.trim()) {
            return NextResponse.json({ error: 'CSV content is empty.' }, { status: 400 });
        }

        const [existingEntries, allEntries, validClassDivisions] = await Promise.all([
            listTimetableEntries(auth.userId),
            listAllTimetableEntries(),
            getValidClassDivisionSet(),
        ]);

        const otherTeachersEntries = allEntries.filter((e) => e.teacher_id !== auth.userId);

        const validation = validateTimetableCsv(csvText, {
            mode,
            existingEntries,
            validClassDivisions,
            assignedSubject: auth.assignedSubject,
            otherTeachersEntries,
        });

        if (previewOnly) {
            return NextResponse.json({
                headerError: validation.headerError,
                rows: validation.rows,
                summary: {
                    total: validation.rows.length,
                    valid: validation.validRows.length,
                    invalid: validation.invalidCount,
                    existingCount: existingEntries.length,
                },
            });
        }

        if (validation.headerError) {
            return NextResponse.json({ error: validation.headerError }, { status: 400 });
        }

        if (validation.validRows.length === 0) {
            return NextResponse.json(
                { error: 'No valid timetable rows to import. Fix the highlighted errors first.' },
                { status: 400 }
            );
        }

        if (validation.invalidCount > 0) {
            return NextResponse.json(
                {
                    error: `Found ${validation.invalidCount} invalid/duplicate/overlapping row(s). Please fix them before importing.`,
                    rows: validation.rows,
                },
                { status: 400 }
            );
        }

        const saved = await saveTimetableEntries({
            teacherId: auth.userId,
            mode,
            rows: validation.validRows.map((r) => ({
                day_of_week: r.day,
                subject_id: auth.assignedSubject!.id,
                subject: auth.assignedSubject!.subjectName,
                subject_code: auth.assignedSubject!.subjectCode,
                class_name: r.className,
                division: r.division,
                start_time: r.startTime,
                end_time: r.endTime,
                room: r.room,
            })),
            generateId: () => uuid(),
        });

        return NextResponse.json(
            {
                message:
                    mode === 'replace'
                        ? `Replaced timetable with ${saved.insertedCount} lecture(s).`
                        : `Added ${saved.insertedCount} lecture(s) to your timetable.`,
                insertedCount: saved.insertedCount,
            },
            { status: 201 }
        );
    } catch (error: unknown) {
        console.error('Upload timetable error:', error);
        const errObj = error as { code?: string; message?: string } | null;
        if (errObj?.code === '42P01' || errObj?.code === 'PGRST205') {
            return NextResponse.json(
                { error: 'Timetable tables do not exist in Supabase yet. Run Supabase_Instructions_Frontend.md first.' },
                { status: 500 }
            );
        }
        return NextResponse.json({ error: errObj?.message || 'Failed to upload timetable.' }, { status: 500 });
    }
}
