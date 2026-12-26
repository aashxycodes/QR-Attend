import { NextRequest, NextResponse } from 'next/server';
import { getAuthAdmin, hashPassword } from '@/lib/auth';
import { requireSameOrigin } from '@/lib/csrf';
import {
    getSubjectById,
    getTeacherByTeacherId,
    updateTeacherByAdmin,
    deleteTeacherByAdmin,
} from '@/lib/db';

export async function PATCH(
    request: NextRequest,
    { params }: { params: Promise<{ teacherId: string }> }
) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const admin = await getAuthAdmin();
    if (!admin) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const { teacherId } = await params;
        const decodedId = decodeURIComponent(teacherId);
        const existing = await getTeacherByTeacherId(decodedId);
        if (!existing) {
            return NextResponse.json({ error: 'Teacher not found.' }, { status: 404 });
        }

        const body = await request.json();
        const updates: Parameters<typeof updateTeacherByAdmin>[1] = {};

        if (body.fullName !== undefined) updates.fullName = String(body.fullName);
        if (body.email !== undefined) updates.email = String(body.email);
        if (body.assignedSubjectId !== undefined) {
            const subjectId = typeof body.assignedSubjectId === 'string' ? body.assignedSubjectId.trim() : '';
            if (!subjectId) {
                return NextResponse.json(
                    { error: 'Assigned Subject is required (one subject per teacher).' },
                    { status: 400 }
                );
            }
            const subject = await getSubjectById(subjectId);
            if (!subject) {
                return NextResponse.json(
                    { error: 'Selected subject was not found in Subject Management.' },
                    { status: 400 }
                );
            }
            updates.assignedSubjectId = subject.id;
        }
        if (body.department !== undefined) updates.department = String(body.department);
        if (body.phone !== undefined) updates.phone = String(body.phone);
        if (body.institution !== undefined) updates.institution = String(body.institution);
        if (typeof body.isActive === 'boolean') updates.isActive = body.isActive;
        if (typeof body.newPassword === 'string' && body.newPassword.length > 0) {
            if (body.newPassword.length < 6) {
                return NextResponse.json({ error: 'Password must be at least 6 characters.' }, { status: 400 });
            }
            updates.passwordHash = hashPassword(body.newPassword);
        }

        const updated = await updateTeacherByAdmin(decodedId, updates);
        return NextResponse.json({
            teacher: {
                id: updated.id,
                teacherId: updated.teacher_id,
                fullName: updated.name,
                email: updated.email,
                assignedSubjectId: updated.assigned_subject_id || null,
                assignedSubjectName: updated.assigned_subject?.subject_name || '',
                assignedSubjectCode: updated.assigned_subject?.subject_code || '',
                department: updated.department || '',
                phone: updated.phone || '',
                institution: updated.institution || '',
                isActive: updated.is_active !== false,
                createdAt: updated.created_at,
            },
        });
    } catch (error) {
        console.error('Update teacher error:', error);
        return NextResponse.json({ error: 'Failed to update teacher account.' }, { status: 500 });
    }
}

export async function DELETE(
    request: NextRequest,
    { params }: { params: Promise<{ teacherId: string }> }
) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const admin = await getAuthAdmin();
    if (!admin) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const { teacherId } = await params;
        await deleteTeacherByAdmin(decodeURIComponent(teacherId));
        return NextResponse.json({ message: 'Teacher account deleted.' });
    } catch (error) {
        console.error('Delete teacher error:', error);
        return NextResponse.json({ error: 'Failed to delete teacher account.' }, { status: 500 });
    }
}
