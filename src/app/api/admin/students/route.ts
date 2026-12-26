import { NextRequest, NextResponse } from 'next/server';
import { getAuthAdmin } from '@/lib/auth';
import { requireSameOrigin } from '@/lib/csrf';
import {
    listRegisteredStudents,
    createRegisteredStudent,
    bulkImportRegisteredStudents,
    getRegisteredStudentById,
    deleteAllRegisteredStudents,
} from '@/lib/db';

export async function GET() {
    const user = await getAuthAdmin();
    if (!user) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const students = await listRegisteredStudents();
    return NextResponse.json({ students });
}

export async function POST(request: NextRequest) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const user = await getAuthAdmin();
    if (!user) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const body = await request.json();

        // Bulk import mode
        if (Array.isArray(body.students)) {
            const result = await bulkImportRegisteredStudents(body.students, user.userId);
            return NextResponse.json({
                message: `Imported ${result.inserted} new, updated ${result.updated}, skipped ${result.skipped}.`,
                ...result,
            });
        }

        // Single student add mode
        const { studentId, fullName, className, division, department, course, email } = body;
        if (!studentId || !fullName || !className || !division || !department || !course) {
            return NextResponse.json(
                { error: 'Student ID, Full Name, Class, Division, Department, and Course are required.' },
                { status: 400 }
            );
        }

        const existing = await getRegisteredStudentById(String(studentId));
        if (existing) {
            return NextResponse.json(
                { error: 'A student with this Student ID is already registered.' },
                { status: 409 }
            );
        }

        const student = await createRegisteredStudent({
            studentId: String(studentId),
            fullName: String(fullName),
            className: String(className),
            division: String(division),
            department: String(department),
            course: String(course),
            email: email ? String(email) : '',
            createdBy: user.userId,
        });

        return NextResponse.json({ student }, { status: 201 });
    } catch (error: unknown) {
        console.error('Admin students POST error:', error);
        const errObj = error as { code?: string; message?: string; details?: string } | null;
        if (errObj?.code === '42P01' || errObj?.code === 'PGRST205') {
            return NextResponse.json(
                { error: 'Table students_registry does not exist in Supabase. Run the SQL in Supabase_Instructions_Frontend.md first.' },
                { status: 500 }
            );
        }
        if (errObj?.code === '42501') {
            return NextResponse.json(
                { error: 'Supabase RLS policy is blocking writes to students_registry. Disable RLS or add a policy for the anon key.' },
                { status: 403 }
            );
        }
        return NextResponse.json(
            { error: errObj?.message || 'Failed to save student record.' },
            { status: 500 }
        );
    }
}

export async function DELETE(request: NextRequest) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const user = await getAuthAdmin();
    if (!user) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const deletedCount = await deleteAllRegisteredStudents();
        return NextResponse.json({
            message: `Cleared ${deletedCount} student record(s) from the registry.`,
            deletedCount,
        });
    } catch (error: unknown) {
        console.error('Admin clear all students error:', error);
        const errObj = error as { message?: string } | null;
        return NextResponse.json(
            { error: errObj?.message || 'Failed to clear student registry.' },
            { status: 500 }
        );
    }
}
