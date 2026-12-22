import { NextResponse } from 'next/server';
import { getAuthTeacher } from '@/lib/auth';
import { getUserById } from '@/lib/db';

export async function GET() {
    const auth = await getAuthTeacher();
    if (!auth) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const user = await getUserById(auth.userId);
    if (!user || !user.teacher_id || user.is_active === false) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    return NextResponse.json({
        teacher: {
            id: user.id,
            teacherId: user.teacher_id,
            fullName: user.name,
            email: user.email,
            assignedSubject: user.assigned_subject
                ? {
                    id: user.assigned_subject.id,
                    subjectName: user.assigned_subject.subject_name,
                    subjectCode: user.assigned_subject.subject_code,
                }
                : null,
            department: user.department || '',
            phone: user.phone || '',
            institution: user.institution || '',
            bio: user.bio || '',
            profilePicture: user.profile_picture || null,
            createdAt: user.created_at,
        },
    });
}
