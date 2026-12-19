import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuid } from 'uuid';
import { getAuthAdmin, hashPassword } from '@/lib/auth';
import {
    listTeachers,
    getTeacherByTeacherId,
    getUserByEmail,
    createTeacherAccount,
    normalizeTeacherId,
} from '@/lib/db';

export async function GET() {
    const admin = await getAuthAdmin();
    if (!admin) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const teachers = await listTeachers();
    return NextResponse.json({
        teachers: teachers.map((t) => ({
            id: t.id,
            teacherId: t.teacher_id,
            fullName: t.name,
            email: t.email,
            department: t.department || '',
            phone: t.phone || '',
            institution: t.institution || '',
            isActive: t.is_active !== false,
            createdAt: t.created_at,
        })),
    });
}

export async function POST(request: NextRequest) {
    const admin = await getAuthAdmin();
    if (!admin) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const { teacherId, fullName, email, password, department, phone, institution } = await request.json();

        if (!teacherId || !fullName || !email || !password) {
            return NextResponse.json(
                { error: 'Teacher ID, Full Name, Email, and Password are required.' },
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
            department: department ? String(department) : '',
            phone: phone ? String(phone) : '',
            institution: institution ? String(institution) : '',
            createdBy: admin.userId,
        });

        return NextResponse.json(
            {
                teacher: {
                    id: created.id,
                    teacherId: created.teacher_id,
                    fullName: created.name,
                    email: created.email,
                    department: created.department || '',
                    phone: created.phone || '',
                    institution: created.institution || '',
                    isActive: created.is_active !== false,
                    createdAt: created.created_at,
                },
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
