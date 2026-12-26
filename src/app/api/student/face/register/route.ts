import { NextRequest, NextResponse } from 'next/server';
import { getAuthStudent } from '@/lib/studentAuth';
import { requireSameOrigin } from '@/lib/csrf';
import {
    getStudentAccountById,
    listRegisteredFaceDescriptors,
    normalizeStudentId,
    saveStudentFaceDescriptor,
} from '@/lib/db';
import {
    isDuplicateFaceMatch,
    validateFaceDescriptor,
    verifyLivenessChallengeAndTelemetry,
} from '@/lib/faceAuth';

export const dynamic = 'force-dynamic';

let registrationLockTail: Promise<void> = Promise.resolve();

async function withFaceRegistrationLock<T>(task: () => Promise<T>): Promise<T> {
    const prev = registrationLockTail;
    let release!: () => void;
    registrationLockTail = new Promise<void>((resolve) => {
        release = resolve;
    });
    await prev.catch(() => {});
    try {
        return await task();
    } finally {
        release();
    }
}

export async function POST(request: NextRequest) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const auth = await getAuthStudent();
    if (!auth) {
        return NextResponse.json({ error: 'Student login required.' }, { status: 401 });
    }

    try {
        const body = await request.json();
        const descriptor = validateFaceDescriptor(body.descriptor);

        if (!descriptor) {
            return NextResponse.json(
                { error: 'Valid 128-D face descriptor is required.' },
                { status: 400 }
            );
        }

        const livenessCheck = verifyLivenessChallengeAndTelemetry({
            token: body.challengeToken,
            studentId: auth.studentId,
            mode: 'register',
            telemetry: body.telemetry,
        });

        if (!livenessCheck.valid) {
            return NextResponse.json(
                { error: livenessCheck.reason },
                { status: 400 }
            );
        }

        return await withFaceRegistrationLock(async () => {
            const myId = normalizeStudentId(auth.studentId);
            const account = await getStudentAccountById(myId);
            if (!account) {
                return NextResponse.json({ error: 'Student account not found.' }, { status: 404 });
            }

            const existingOwnDescriptor = validateFaceDescriptor(account.face_descriptor);
            if (existingOwnDescriptor) {
                return NextResponse.json(
                    {
                        error: 'Your face is already registered for your account. Contact your administrator to reset it if needed.',
                    },
                    { status: 409 }
                );
            }

            // Anti-proxy check: compare only against OTHER students' valid templates (never self)
            const otherFaces = await listRegisteredFaceDescriptors(myId);
            for (const other of otherFaces) {
                if (other.id === account.id || other.student_id === myId) continue;
                if (isDuplicateFaceMatch(descriptor, other.face_descriptor)) {
                    return NextResponse.json(
                        {
                            error: 'This face matches another student account that is already registered. You cannot register the same face on multiple student IDs.',
                        },
                        { status: 409 }
                    );
                }
            }

            const hadCorruptedValue = account.face_descriptor !== null && account.face_descriptor !== undefined;
            await saveStudentFaceDescriptor(myId, descriptor, {
                accountId: account.id,
                allowReplaceInvalid: hadCorruptedValue,
            });

            return NextResponse.json(
                {
                    message: 'Face ID registered successfully.',
                    hasFaceId: true,
                },
                { status: 201 }
            );
        });
    } catch (error: unknown) {
        console.error('Face register error:', error);
        const errObj = error as { code?: string; message?: string } | null;
        if (errObj?.code === 'FACE_ALREADY_REGISTERED') {
            return NextResponse.json(
                {
                    error: 'Your face is already registered for your account. Contact your administrator to reset it if needed.',
                },
                { status: 409 }
            );
        }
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
