import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuid } from 'uuid';
import { getAuthAdmin } from '@/lib/auth';
import { requireSameOrigin } from '@/lib/csrf';
import {
    createSubject,
    getSubjectByCode,
    listSubjects,
    normalizeSubjectCode,
} from '@/lib/db';

export async function GET() {
    const admin = await getAuthAdmin();
    if (!admin) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const subjects = await listSubjects();
    return NextResponse.json({
        subjects: subjects.map((s) => ({
            id: s.id,
            subjectName: s.subject_name,
            subjectCode: s.subject_code,
            assignedTeacherCount: s.assigned_teacher_count,
            timetableRefsCount: s.timetable_refs_count,
            sessionRefsCount: s.session_refs_count,
            inUse: s.in_use,
            createdAt: s.created_at,
            updatedAt: s.updated_at,
        })),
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
        const body = await request.json();
        const subjectName = typeof body.subjectName === 'string' ? body.subjectName.trim() : '';
        const subjectCodeRaw = typeof body.subjectCode === 'string' ? body.subjectCode.trim() : '';
        const subjectCode = normalizeSubjectCode(subjectCodeRaw);

        if (!subjectName || !subjectCode) {
            return NextResponse.json(
                { error: 'Subject Name and Subject Code are required.' },
                { status: 400 }
            );
        }

        const existing = await getSubjectByCode(subjectCode);
        if (existing) {
            return NextResponse.json(
                { error: `Subject code "${subjectCode}" already exists (${existing.subject_name}).` },
                { status: 409 }
            );
        }

        const created = await createSubject({
            id: uuid(),
            subjectName,
            subjectCode,
            createdBy: admin.userId,
        });

        return NextResponse.json(
            {
                subject: {
                    id: created.id,
                    subjectName: created.subject_name,
                    subjectCode: created.subject_code,
                    assignedTeacherCount: 0,
                    timetableRefsCount: 0,
                    sessionRefsCount: 0,
                    inUse: false,
                    createdAt: created.created_at,
                    updatedAt: created.updated_at,
                },
            },
            { status: 201 }
        );
    } catch (error: unknown) {
        console.error('Create subject error:', error);
        const errObj = error as { code?: string; message?: string } | null;
        if (errObj?.code === '23505') {
            return NextResponse.json(
                { error: 'A subject with this Subject Code already exists.' },
                { status: 409 }
            );
        }
        if (errObj?.code === '42P01' || errObj?.code === 'PGRST205') {
            return NextResponse.json(
                { error: 'The subjects table does not exist in Supabase yet. Run the updated SQL in Supabase_Instructions_Frontend.md first.' },
                { status: 500 }
            );
        }
        return NextResponse.json(
            { error: errObj?.message || 'Failed to create subject.' },
            { status: 500 }
        );
    }
}
