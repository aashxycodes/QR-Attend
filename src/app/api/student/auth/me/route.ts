import { NextResponse } from 'next/server';
import { getAuthStudent } from '@/lib/studentAuth';
import { getRegisteredStudentById, getStudentAccountById } from '@/lib/db';
import { createStudentBackendAuthToken } from '@/lib/qrSecurity';
import { validateFaceDescriptor } from '@/lib/faceAuth';

export const dynamic = 'force-dynamic';

export async function GET() {
    const auth = await getAuthStudent();
    if (!auth) {
        return NextResponse.json({ student: null }, { status: 401 });
    }

    const [registered, account] = await Promise.all([
        getRegisteredStudentById(auth.studentId),
        getStudentAccountById(auth.studentId),
    ]);

    if (!registered || !account) {
        return NextResponse.json({ student: null }, { status: 401 });
    }

    const backendAuthToken = createStudentBackendAuthToken(
        registered.student_id,
        registered.full_name
    );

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
            hasFaceId: Boolean(validateFaceDescriptor(account.face_descriptor)),
            faceRegisteredAt: account.face_registered_at || null,
            createdAt: account.created_at,
        },
        backendAuthToken,
    });
}
