import { NextRequest, NextResponse } from 'next/server';
import { getAuthTeacher } from '@/lib/auth';
import {
    getRegistryFilterOptions,
    getSessionsWithCounts,
    getTimetableByTeacher,
    listTimetableEntries,
    listTimetableOverrides,
} from '@/lib/db';
import {
    DAYS_OF_WEEK,
    formatLocalDateYYYYMMDD,
    getDateForDayInCurrentWeek,
    getDayOfWeekFromDateStr,
    getInstitutionTimezone,
    resolveScheduleForDate,
    type DayOfWeek,
} from '@/lib/timetable';

export async function GET(request: NextRequest) {
    const auth = await getAuthTeacher();
    if (!auth) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const requestedDate = request.nextUrl.searchParams.get('date') || '';
        const now = new Date();
        const timeZone = getInstitutionTimezone();
        const todayDate = /^\d{4}-\d{2}-\d{2}$/.test(requestedDate)
            ? requestedDate
            : formatLocalDateYYYYMMDD(now, timeZone);

        const [timetable, entries, overrides, sessions, registryOptions] = await Promise.all([
            getTimetableByTeacher(auth.userId),
            listTimetableEntries(auth.userId),
            listTimetableOverrides(auth.userId),
            getSessionsWithCounts(auth.userId),
            getRegistryFilterOptions(),
        ]);

        const weekly: Record<DayOfWeek, { date: string; lectures: ReturnType<typeof resolveScheduleForDate> }> = {
            Monday: { date: '', lectures: [] },
            Tuesday: { date: '', lectures: [] },
            Wednesday: { date: '', lectures: [] },
            Thursday: { date: '', lectures: [] },
            Friday: { date: '', lectures: [] },
            Saturday: { date: '', lectures: [] },
            Sunday: { date: '', lectures: [] },
        };

        for (const day of DAYS_OF_WEEK) {
            const dateForDay = getDateForDayInCurrentWeek(day, now, timeZone);
            weekly[day] = {
                date: dateForDay,
                lectures: resolveScheduleForDate({
                    dateStr: dateForDay,
                    entries,
                    overrides,
                    sessions,
                    now,
                    timeZone,
                }),
            };
        }

        const todayLectures = resolveScheduleForDate({
            dateStr: todayDate,
            entries,
            overrides,
            sessions,
            now,
            timeZone,
        });

        return NextResponse.json({
            assignedSubject: auth.assignedSubject || null,
            serverNowIso: now.toISOString(),
            institutionTimezone: timeZone,
            registryOptions: {
                classes: registryOptions.classes,
                divisions: registryOptions.divisions,
            },
            timetable,
            entries,
            overrides,
            currentDay: getDayOfWeekFromDateStr(formatLocalDateYYYYMMDD(now, timeZone)),
            selectedDate: todayDate,
            selectedDay: getDayOfWeekFromDateStr(todayDate),
            weekly,
            todayLectures,
        });
    } catch (error) {
        console.error('Fetch timetable error:', error);
        return NextResponse.json({ error: 'Failed to load timetable.' }, { status: 500 });
    }
}
