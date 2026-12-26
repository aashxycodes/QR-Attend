import { NextRequest, NextResponse } from 'next/server';
import { getAuthAdmin } from '@/lib/auth';
import { requireSameOrigin } from '@/lib/csrf';
import { normalizeStudentId, updateRegisteredStudent, deleteRegisteredStudent } from '@/lib/db';

export async function PATCH(
    request: NextRequest,
    { params }: { params: Promise<{ studentId: string }> }
) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const user = await getAuthAdmin();
    if (!user) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const { studentId } = await params;
        const decodedId = normalizeStudentId(decodeURIComponent(studentId));
        const body = await request.json();

        const requestedIdRaw =
            body.studentId !== undefined ? body.studentId : body.student_id;
        if (requestedIdRaw !== undefined) {
            const requestedNormalized = normalizeStudentId(String(requestedIdRaw));
            if (requestedNormalized !== decodedId) {
                return NextResponse.json(
                    { error: 'Student ID is immutable and cannot be renamed once created.' },
                    { status: 400 }
                );
            }
        }

        const updated = await updateRegisteredStudent(decodedId, {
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
    request: NextRequest,
    { params }: { params: Promise<{ studentId: string }> }
) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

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
