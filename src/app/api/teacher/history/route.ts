import { NextRequest, NextResponse } from 'next/server';
import { getAuthTeacher } from '@/lib/auth';
import { toCsvRow } from '@/lib/csv';
import { getTeacherHistoryBundle } from '@/lib/db';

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
                lines.push(toCsvRow([
                    'Summary',
                    stat.studentId,
                    stat.fullName,
                    stat.className,
                    stat.division,
                    stat.presentCount,
                    stat.validSessionsCount,
                    `${stat.attendancePercentage}%`,
                    '',
                    '',
                    '',
                    auth.assignedSubject ? `${auth.assignedSubject.subjectName} (${auth.assignedSubject.subjectCode})` : '',
                    '',
                    '',
                    '',
                    '',
                ]));
            }

            for (const s of bundle.sessions) {
                const timeRange = s.startTime && s.endTime ? `${s.startTime}-${s.endTime}` : '';
                const subjDisplay = s.subjectCode ? `${s.subject} (${s.subjectCode})` : s.subject;
                if (s.attendees.length === 0) {
                    lines.push(toCsvRow([
                        'Lecture',
                        '',
                        '',
                        s.className,
                        s.division,
                        '',
                        '',
                        '',
                        s.date,
                        timeRange,
                        s.room,
                        subjDisplay,
                        s.status,
                        'no_records',
                        '',
                        '',
                    ]));
                } else {
                    for (const a of s.attendees) {
                        lines.push(toCsvRow([
                            'Lecture',
                            a.student_id,
                            a.student_name,
                            s.className,
                            s.division,
                            '',
                            '',
                            '',
                            s.date,
                            timeRange,
                            s.room,
                            subjDisplay,
                            s.status,
                            a.status === 'absent' ? 'absent' : 'present',
                            a.verification_method || '',
                            a.marked_at,
                        ]));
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
