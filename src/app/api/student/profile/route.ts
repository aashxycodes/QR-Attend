import { NextRequest, NextResponse } from 'next/server';
import { getAuthStudent } from '@/lib/studentAuth';
import { requireSameOrigin } from '@/lib/csrf';
import {
    getRegisteredStudentById,
    getStudentAccountById,
    updateStudentAccountProfile,
} from '@/lib/db';

export async function GET() {
    const auth = await getAuthStudent();
    if (!auth) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const [registered, account] = await Promise.all([
        getRegisteredStudentById(auth.studentId),
        getStudentAccountById(auth.studentId),
    ]);

    if (!registered || !account) {
        return NextResponse.json({ error: 'Student account not found.' }, { status: 404 });
    }

    return NextResponse.json({
        student: {
            studentId: registered.student_id,
            fullName: registered.full_name,
            className: registered.class_name,
            division: registered.division,
            department: registered.department,
            course: registered.course,
            email: registered.email || '',
            phone: account.phone || '',
            bio: account.bio || '',
            profilePicture: account.profile_picture || null,
            createdAt: account.created_at,
        },
    });
}

export async function PATCH(request: NextRequest) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const auth = await getAuthStudent();
    if (!auth) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const body = await request.json();
        // Only permitted personal fields may be modified by the student.
        // Student ID, name, class, division, department, and course are admin-locked.
        const updates: { phone?: string; bio?: string } = {};
        if (typeof body.phone === 'string') updates.phone = body.phone.trim().slice(0, 32);
        if (typeof body.bio === 'string') updates.bio = body.bio.trim().slice(0, 300);

        const updatedAccount = await updateStudentAccountProfile(auth.studentId, updates);
        const registered = await getRegisteredStudentById(auth.studentId);

        return NextResponse.json({
            student: {
                studentId: registered?.student_id || auth.studentId,
                fullName: registered?.full_name || auth.fullName,
                className: registered?.class_name || '',
                division: registered?.division || '',
                department: registered?.department || '',
                course: registered?.course || '',
                email: registered?.email || '',
                phone: updatedAccount.phone || '',
                bio: updatedAccount.bio || '',
                profilePicture: updatedAccount.profile_picture || null,
                createdAt: updatedAccount.created_at,
            },
            message: 'Profile updated.',
        });
    } catch (error) {
        console.error('Update student profile error:', error);
        return NextResponse.json({ error: 'Failed to update profile.' }, { status: 500 });
    }
}
