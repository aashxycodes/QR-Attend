import { NextRequest, NextResponse } from 'next/server';
import { getAuthStudent } from '@/lib/studentAuth';
import {
    getStudentAccountById,
    listRegisteredFaceDescriptors,
    normalizeStudentId,
    saveStudentFaceDescriptor,
} from '@/lib/db';
import {
    DUPLICATE_FACE_THRESHOLD,
    cosineSimilarity,
    euclideanDistance,
    validateFaceDescriptor,
} from '@/lib/faceAuth';

export async function POST(request: NextRequest) {
    const auth = await getAuthStudent();
    if (!auth) {
        return NextResponse.json({ error: 'Student login required.' }, { status: 401 });
    }

    try {
        const body = await request.json();
        const descriptor = validateFaceDescriptor(body.descriptor);
        const livenessPassed = body.livenessPassed === true;

        if (!descriptor) {
            return NextResponse.json(
                { error: 'Valid face Verifier is required.' },
                { status: 400 }
            );
        }

        if (!livenessPassed) {
            return NextResponse.json(
                { error: 'Live facial liveness check must pass before enrolling your face ID.' },
                { status: 400 }
            );
        }

        const account = await getStudentAccountById(auth.studentId);
        if (!account) {
            return NextResponse.json({ error: 'Student account not found.' }, { status: 404 });
        }

        if (account.face_descriptor && Array.isArray(account.face_descriptor) && account.face_descriptor.length === 128) {
            return NextResponse.json(
                {
                    error: 'Face ID is already registered for your account. Contact your administrator to reset it if needed.',
                },
                { status: 409 }
            );
        }

        // Anti-proxy check: block registering the same physical person's face across multiple student accounts
        const existingFaces = await listRegisteredFaceDescriptors();
        const myId = normalizeStudentId(auth.studentId);
        for (const other of existingFaces) {
            if (other.student_id === myId) continue;
            const dist = euclideanDistance(descriptor, other.face_descriptor);
            const sim = cosineSimilarity(descriptor, other.face_descriptor);
            if (dist < DUPLICATE_FACE_THRESHOLD || sim > 0.84) {
                return NextResponse.json(
                    {
                        error: 'This face closely matches an already registered student account. You cannot register the same face on another student ID.',
                    },
                    { status: 409 }
                );
            }
        }

        await saveStudentFaceDescriptor(auth.studentId, descriptor);
        return NextResponse.json(
            {
                message: 'Face ID registered successfully.',
                hasFaceId: true,
            },
            { status: 201 }
        );
    } catch (error: unknown) {
        console.error('Face register error:', error);
        const errObj = error as { code?: string; message?: string } | null;
        if (errObj?.code === '42703' || errObj?.code === 'PGRST204') {
            return NextResponse.json(
                { error: 'Face columns missing on student_accounts. Run the SQL migration in Supabase_Instructions_Frontend.md.' },
                { status: 500 }
            );
        }
        return NextResponse.json(
            { error: errObj?.message || 'Failed to register Face ID.' },
            { status: 500 }
        );
    }
}
