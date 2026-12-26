import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuid } from 'uuid';
import { getAuthAdmin, hashPassword } from '@/lib/auth';
import { requireSameOrigin } from '@/lib/csrf';
import {
    listTeachers,
    getTeacherByTeacherId,
    getUserByEmail,
    getSubjectById,
    createTeacherAccount,
    normalizeTeacherId,
} from '@/lib/db';

function formatTeacherResponse(t: Awaited<ReturnType<typeof listTeachers>>[number]) {
    return {
        id: t.id,
        teacherId: t.teacher_id,
        fullName: t.name,
        email: t.email,
        assignedSubjectId: t.assigned_subject_id || null,
        assignedSubjectName: t.assigned_subject?.subject_name || '',
        assignedSubjectCode: t.assigned_subject?.subject_code || '',
        department: t.department || '',
        phone: t.phone || '',
        institution: t.institution || '',
        isActive: t.is_active !== false,
        createdAt: t.created_at,
    };
}

export async function GET() {
    const admin = await getAuthAdmin();
    if (!admin) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const teachers = await listTeachers();
    return NextResponse.json({
        teachers: teachers.map(formatTeacherResponse),
    });
}

export async function POST(request: NextRequest) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const admin = await getAuthAdmin();
    if (!admin) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const {
            teacherId,
            fullName,
            email,
            password,
            assignedSubjectId,
            department,
            phone,
            institution,
        } = await request.json();

        if (!teacherId || !fullName || !email || !password) {
            return NextResponse.json(
                { error: 'Teacher ID, Full Name, Email, and Password are required.' },
                { status: 400 }
            );
        }

        if (!assignedSubjectId || typeof assignedSubjectId !== 'string') {
            return NextResponse.json(
                { error: 'Please assign a subject from Subject Management (one subject per teacher).' },
                { status: 400 }
            );
        }

        const assignedSubject = await getSubjectById(assignedSubjectId.trim());
        if (!assignedSubject) {
            return NextResponse.json(
                { error: 'Selected subject was not found in Subject Management.' },
                { status: 400 }
            );
        }

        if (typeof password !== 'string' || password.length < 6) {
            return NextResponse.json(
                { error: 'Initial password must be at least 6 characters.' },
                { status: 400 }
            );
        }

        const normalizedId = normalizeTeacherId(String(teacherId));
        const existingById = await getTeacherByTeacherId(normalizedId);
        if (existingById) {
            return NextResponse.json(
                { error: 'A teacher with this Teacher ID already exists.' },
                { status: 409 }
            );
        }

        const existingByEmail = await getUserByEmail(String(email));
        if (existingByEmail) {
            return NextResponse.json(
                { error: 'An account with this email already exists.' },
                { status: 409 }
            );
        }

        const created = await createTeacherAccount({
            id: uuid(),
            teacherId: normalizedId,
            fullName: String(fullName),
            email: String(email),
            passwordHash: hashPassword(password),
            assignedSubjectId: assignedSubject.id,
            department: department ? String(department) : '',
            phone: phone ? String(phone) : '',
            institution: institution ? String(institution) : '',
            createdBy: admin.userId,
        });

        return NextResponse.json(
            {
                teacher: formatTeacherResponse(created),
            },
            { status: 201 }
        );
    } catch (error: unknown) {
        console.error('Create teacher error:', error);
        const errObj = error as { code?: string; message?: string } | null;
        if (errObj?.code === '42703' || errObj?.code === 'PGRST204') {
            return NextResponse.json(
                { error: 'Users table is missing teacher columns. Run the updated SQL in Supabase_Instructions_Frontend.md first.' },
                { status: 500 }
            );
        }
        return NextResponse.json({ error: errObj?.message || 'Failed to create teacher account.' }, { status: 500 });
    }
}
