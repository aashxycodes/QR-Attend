import { NextRequest, NextResponse } from 'next/server';
import { getAuthStudent } from '@/lib/studentAuth';
import { getStudentAttendanceOverview } from '@/lib/db';

export async function GET(request: NextRequest) {
    const auth = await getAuthStudent();
    if (!auth) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const overview = await getStudentAttendanceOverview(auth.studentId);
        const searchParams = request.nextUrl.searchParams;

        const statusFilter = searchParams.get('status') || 'all';
        const subjectFilter = (searchParams.get('subject') || '').trim().toLowerCase();
        const dateFilter = (searchParams.get('date') || '').trim();
        const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
        const pageSize = Math.min(100, Math.max(1, parseInt(searchParams.get('pageSize') || '15', 10) || 15));

        let filtered = overview.records;
        if (statusFilter === 'present' || statusFilter === 'absent') {
            filtered = filtered.filter((r) => r.status === statusFilter);
        }
        if (subjectFilter && subjectFilter !== 'all') {
            filtered = filtered.filter((r) => r.subject.toLowerCase() === subjectFilter);
        }
        if (dateFilter) {
            filtered = filtered.filter((r) => r.date === dateFilter);
        }

        const totalFiltered = filtered.length;
        const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
        const safePage = Math.min(page, totalPages);
        const startIndex = (safePage - 1) * pageSize;
        const paginatedRecords = filtered.slice(startIndex, startIndex + pageSize);

        const subjects = Array.from(new Set(overview.records.map((r) => r.subject))).sort();

        return NextResponse.json({
            overview: {
                totalClasses: overview.totalClasses,
                totalPresent: overview.totalPresent,
                totalAbsent: overview.totalAbsent,
                attendancePercentage: overview.attendancePercentage,
            },
            records: paginatedRecords,
            pagination: {
                page: safePage,
                pageSize,
                totalItems: totalFiltered,
                totalPages,
            },
            subjects,
            monthlySummary: overview.monthlySummary,
            subjectSummary: overview.subjectSummary,
        });
    } catch (error) {
        console.error('Student attendance fetch error:', error);
        return NextResponse.json({ error: 'Failed to load attendance data.' }, { status: 500 });
    }
}
