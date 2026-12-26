import { NextRequest, NextResponse } from 'next/server';
import { getAuthTeacher } from '@/lib/auth';
import { getTeacherHistoryBundle } from '@/lib/db';

function csvEscape(value: string | number): string {
    const str = String(value ?? '');
    const formulaSafe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    if (/[",\r\n]/.test(formulaSafe) || formulaSafe !== str) {
        return `"${formulaSafe.replace(/"/g, '""')}"`;
    }
    return formulaSafe;
}

export async function GET(request: NextRequest) {
    const auth = await getAuthTeacher();
    if (!auth) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const searchParams = request.nextUrl.searchParams;
        const dateFilter = (searchParams.get('date') || '').trim();
        const classFilter = (searchParams.get('className') || '').trim();
        const divisionFilter = (searchParams.get('division') || '').trim();
        const format = (searchParams.get('format') || '').trim().toLowerCase();

        const bundle = await getTeacherHistoryBundle(auth.userId, {
            date: dateFilter || undefined,
            className: classFilter || undefined,
            division: divisionFilter || undefined,
        });

        if (format === 'csv') {
            const lines: string[] = [
                'Section,Student ID,Student Name,Class,Division,Present Classes,Valid Sessions,Attendance %,Date,Time,Room,Subject,Session Status,Attendance Status,Verification Method,Marked At',
            ];

            for (const stat of bundle.studentStats) {
                lines.push([
                    csvEscape('Summary'),
                    csvEscape(stat.studentId),
                    csvEscape(stat.fullName),
                    csvEscape(stat.className),
                    csvEscape(stat.division),
                    csvEscape(stat.presentCount),
                    csvEscape(stat.validSessionsCount),
                    csvEscape(`${stat.attendancePercentage}%`),
                    '',
                    '',
                    '',
                    csvEscape(auth.assignedSubject ? `${auth.assignedSubject.subjectName} (${auth.assignedSubject.subjectCode})` : ''),
                    '',
                    '',
                    '',
                    '',
                ].join(','));
            }

            for (const s of bundle.sessions) {
                const timeRange = s.startTime && s.endTime ? `${s.startTime}-${s.endTime}` : '';
                const subjDisplay = s.subjectCode ? `${s.subject} (${s.subjectCode})` : s.subject;
                if (s.attendees.length === 0) {
                    lines.push([
                        csvEscape('Lecture'),
                        '',
                        '',
                        csvEscape(s.className),
                        csvEscape(s.division),
                        '',
                        '',
                        '',
                        csvEscape(s.date),
                        csvEscape(timeRange),
                        csvEscape(s.room),
                        csvEscape(subjDisplay),
                        csvEscape(s.status),
                        'no_records',
                        '',
                        '',
                    ].join(','));
                } else {
                    for (const a of s.attendees) {
                        lines.push([
                            csvEscape('Lecture'),
                            csvEscape(a.student_id),
                            csvEscape(a.student_name),
                            csvEscape(s.className),
                            csvEscape(s.division),
                            '',
                            '',
                            '',
                            csvEscape(s.date),
                            csvEscape(timeRange),
                            csvEscape(s.room),
                            csvEscape(subjDisplay),
                            csvEscape(s.status),
                            csvEscape(a.status === 'absent' ? 'absent' : 'present'),
                            csvEscape(a.verification_method || ''),
                            csvEscape(a.marked_at),
                        ].join(','));
                    }
                }
            }

            return new NextResponse(lines.join('\n'), {
                status: 200,
                headers: {
                    'Content-Type': 'text/csv; charset=utf-8',
                    'Content-Disposition': `attachment; filename="teacher-attendance-history.csv"`,
                },
            });
        }

        return NextResponse.json({
            assignedSubject: auth.assignedSubject || null,
            studentStats: bundle.studentStats,
            sessions: bundle.sessions,
            filters: bundle.filters,
        });
    } catch (error) {
        console.error('Teacher history error:', error);
        return NextResponse.json({ error: 'Failed to load attendance history.' }, { status: 500 });
    }
}
