import { NextRequest, NextResponse } from 'next/server';
import { getAuthTeacher } from '@/lib/auth';
import { getTeacherHistorySessions, getUserById } from '@/lib/db';

function csvEscape(value: string | number): string {
    const str = String(value ?? '');
    if (/[",\r\n]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
}

export async function GET(request: NextRequest) {
    const auth = await getAuthTeacher();
    if (!auth) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const teacherUser = await getUserById(auth.userId);
    if (!teacherUser || !teacherUser.teacher_id || teacherUser.is_active === false) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const allSessions = await getTeacherHistorySessions(auth.userId);
        const searchParams = request.nextUrl.searchParams;

        const dateFilter = (searchParams.get('date') || '').trim();
        const subjectFilter = (searchParams.get('subject') || '').trim().toLowerCase();
        const classFilter = (searchParams.get('className') || '').trim().toLowerCase();
        const divisionFilter = (searchParams.get('division') || '').trim().toLowerCase();
        const format = (searchParams.get('format') || '').trim().toLowerCase();

        let filtered = allSessions;
        if (dateFilter) {
            filtered = filtered.filter((s) => s.date === dateFilter);
        }
        if (subjectFilter && subjectFilter !== 'all') {
            filtered = filtered.filter((s) => s.subject.toLowerCase() === subjectFilter);
        }
        if (classFilter && classFilter !== 'all') {
            filtered = filtered.filter((s) => s.className.toLowerCase() === classFilter);
        }
        if (divisionFilter && divisionFilter !== 'all') {
            filtered = filtered.filter((s) => s.division.toLowerCase() === divisionFilter);
        }

        if (format === 'csv') {
            const lines: string[] = [
                'Date,Subject,Class,Division,Time,Room,Session Status,Student ID,Student Name,Attendance Status,Marked At',
            ];
            for (const s of filtered) {
                const timeRange = s.startTime && s.endTime ? `${s.startTime}-${s.endTime}` : '';
                if (s.attendees.length === 0) {
                    lines.push([
                        csvEscape(s.date),
                        csvEscape(s.subject),
                        csvEscape(s.className),
                        csvEscape(s.division),
                        csvEscape(timeRange),
                        csvEscape(s.room),
                        csvEscape(s.status),
                        '',
                        '',
                        'no_records',
                        '',
                    ].join(','));
                } else {
                    for (const a of s.attendees) {
                        lines.push([
                            csvEscape(s.date),
                            csvEscape(s.subject),
                            csvEscape(s.className),
                            csvEscape(s.division),
                            csvEscape(timeRange),
                            csvEscape(s.room),
                            csvEscape(s.status),
                            csvEscape(a.student_id),
                            csvEscape(a.student_name),
                            csvEscape(a.status === 'absent' ? 'absent' : 'present'),
                            csvEscape(a.marked_at),
                        ].join(','));
                    }
                }
            }

            return new NextResponse(lines.join('\n'), {
                status: 200,
                headers: {
                    'Content-Type': 'text/csv; charset=utf-8',
                    'Content-Disposition': `attachment; filename="teacher-attendance-report.csv"`,
                },
            });
        }

        const subjects = Array.from(new Set(allSessions.map((s) => s.subject).filter(Boolean))).sort();
        const classes = Array.from(new Set(allSessions.map((s) => s.className).filter(Boolean))).sort();
        const divisions = Array.from(new Set(allSessions.map((s) => s.division).filter(Boolean))).sort();

        return NextResponse.json({
            sessions: filtered,
            filters: { subjects, classes, divisions },
        });
    } catch (error) {
        console.error('Teacher history error:', error);
        return NextResponse.json({ error: 'Failed to load attendance history.' }, { status: 500 });
    }
}
