import { NextRequest, NextResponse } from 'next/server';
import { getAuthAdmin } from '@/lib/auth';
import { updateRegisteredStudent, deleteRegisteredStudent } from '@/lib/db';

export async function PATCH(
    request: NextRequest,
    { params }: { params: Promise<{ studentId: string }> }
) {
    const user = await getAuthAdmin();
    if (!user) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const { studentId } = await params;
        const body = await request.json();

        const updated = await updateRegisteredStudent(decodeURIComponent(studentId), {
            fullName: body.fullName,
            className: body.className,
            division: body.division,
            department: body.department,
            course: body.course,
            email: body.email,
        });

        return NextResponse.json({ student: updated });
    } catch (error) {
        console.error('Admin student PATCH error:', error);
        return NextResponse.json({ error: 'Failed to update student record.' }, { status: 500 });
    }
}

export async function DELETE(
    _request: NextRequest,
    { params }: { params: Promise<{ studentId: string }> }
) {
    const user = await getAuthAdmin();
    if (!user) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const { studentId } = await params;
        await deleteRegisteredStudent(decodeURIComponent(studentId));
        return NextResponse.json({ message: 'Student record deleted.' });
    } catch (error) {
        console.error('Admin student DELETE error:', error);
        return NextResponse.json({ error: 'Failed to delete student record.' }, { status: 500 });
    }
}
