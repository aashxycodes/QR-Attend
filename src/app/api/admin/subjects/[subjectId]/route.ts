import { NextRequest, NextResponse } from 'next/server';
import { getAuthAdmin } from '@/lib/auth';
import { requireSameOrigin } from '@/lib/csrf';
import {
    deleteSubjectById,
    getSubjectByCode,
    getSubjectById,
    getSubjectUsageSummary,
    normalizeSubjectCode,
    updateSubject,
} from '@/lib/db';

export async function PATCH(
    request: NextRequest,
    { params }: { params: Promise<{ subjectId: string }> }
) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const admin = await getAuthAdmin();
    if (!admin) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const { subjectId } = await params;
        const existing = await getSubjectById(subjectId);
        if (!existing) {
            return NextResponse.json({ error: 'Subject not found.' }, { status: 404 });
        }

        const body = await request.json();
        const subjectName =
            body.subjectName !== undefined ? String(body.subjectName).trim() : existing.subject_name;
        const subjectCode =
            body.subjectCode !== undefined
                ? normalizeSubjectCode(String(body.subjectCode))
                : existing.subject_code;

        if (!subjectName || !subjectCode) {
            return NextResponse.json(
                { error: 'Subject Name and Subject Code cannot be empty.' },
                { status: 400 }
            );
        }

        const duplicate = await getSubjectByCode(subjectCode);
        if (duplicate && duplicate.id !== existing.id) {
            return NextResponse.json(
                { error: `Subject code "${subjectCode}" is already used by "${duplicate.subject_name}".` },
                { status: 409 }
            );
        }

        const updated = await updateSubject(existing.id, { subjectName, subjectCode });
        return NextResponse.json({
            subject: {
                id: updated.id,
                subjectName: updated.subject_name,
                subjectCode: updated.subject_code,
                createdAt: updated.created_at,
                updatedAt: updated.updated_at,
            },
        });
    } catch (error: unknown) {
        console.error('Update subject error:', error);
        const errObj = error as { code?: string; message?: string } | null;
        if (errObj?.code === '23505') {
            return NextResponse.json(
                { error: 'Another subject already uses that Subject Code.' },
                { status: 409 }
            );
        }
        return NextResponse.json(
            { error: errObj?.message || 'Failed to update subject.' },
            { status: 500 }
        );
    }
}

export async function DELETE(
    request: NextRequest,
    { params }: { params: Promise<{ subjectId: string }> }
) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const admin = await getAuthAdmin();
    if (!admin) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const { subjectId } = await params;
        const usage = await getSubjectUsageSummary(subjectId);
        if (!usage.subject) {
            return NextResponse.json({ error: 'Subject not found.' }, { status: 404 });
        }

        if (usage.totalRefs > 0) {
            const parts: string[] = [];
            if (usage.assignedTeachers > 0) parts.push(`${usage.assignedTeachers} teacher assignment(s)`);
            if (usage.timetableRefs > 0) parts.push(`${usage.timetableRefs} timetable lecture(s)`);
            if (usage.sessionRefs > 0) parts.push(`${usage.sessionRefs} attendance session(s)`);
            return NextResponse.json(
                {
                    error: `Cannot delete "${usage.subject.subject_name} (${usage.subject.subject_code})": currently referenced by ${parts.join(', ')}.`,
                },
                { status: 409 }
            );
        }

        await deleteSubjectById(subjectId);
        return NextResponse.json({
            message: `Deleted subject "${usage.subject.subject_name} (${usage.subject.subject_code})".`,
        });
    } catch (error: unknown) {
        console.error('Delete subject error:', error);
        const errObj = error as { code?: string; message?: string } | null;
        if (errObj?.code === '23503') {
            return NextResponse.json(
                { error: 'Cannot delete subject because it is referenced by existing teachers or records.' },
                { status: 409 }
            );
        }
        return NextResponse.json(
            { error: errObj?.message || 'Failed to delete subject.' },
            { status: 500 }
        );
    }
}
