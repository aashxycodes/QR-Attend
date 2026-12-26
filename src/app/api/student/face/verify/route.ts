import { NextRequest, NextResponse } from 'next/server';
import { getAuthStudent } from '@/lib/studentAuth';
import { requireSameOrigin } from '@/lib/csrf';
import { getStudentAccountById } from '@/lib/db';
import {
    FACE_MATCH_THRESHOLD,
    MIN_COSINE_SIMILARITY,
    cosineSimilarity,
    createFaceProofToken,
    distanceToConfidencePercent,
    euclideanDistance,
    validateFaceDescriptor,
    verifyLivenessChallengeAndTelemetry,
} from '@/lib/faceAuth';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { validateStudentSessionEligibility } from '@/lib/studentCheckin';

export async function POST(request: NextRequest) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const auth = await getAuthStudent();
    if (!auth) {
        return NextResponse.json({ error: 'Student login required.' }, { status: 401 });
    }

    const ip = getClientIp(request);
    const limit = checkRateLimit(`face-verify:${auth.studentId}:${ip}`, 30, 10 * 60 * 1000);
    if (!limit.allowed) {
        return NextResponse.json(
            { error: `Too many facial verification attempts. Retry in ${limit.retryAfterSeconds}s.` },
            { status: 429 }
        );
    }

    try {
        const body = await request.json();
        const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
        const descriptor = validateFaceDescriptor(body.descriptor);

        if (!sessionId) {
            return NextResponse.json({ error: 'Session ID is required.' }, { status: 400 });
        }

        if (!descriptor) {
            return NextResponse.json({ error: 'Invalid face descriptor.' }, { status: 400 });
        }

        const livenessCheck = verifyLivenessChallengeAndTelemetry({
            token: body.challengeToken,
            studentId: auth.studentId,
            mode: 'verify',
            telemetry: body.telemetry,
        });

        if (!livenessCheck.valid) {
            return NextResponse.json({ error: livenessCheck.reason }, { status: 403 });
        }

        const eligibility = await validateStudentSessionEligibility({
            studentId: auth.studentId,
            sessionId,
        });
        if (!eligibility.ok) {
            return NextResponse.json({ error: eligibility.message }, { status: eligibility.status });
        }

        const account = await getStudentAccountById(auth.studentId);
        if (!account || !account.face_descriptor || !Array.isArray(account.face_descriptor)) {
            return NextResponse.json(
                { error: 'Face ID is not registered yet. Register your face in the Student Portal first.' },
                { status: 403 }
            );
        }

        const storedDescriptor = validateFaceDescriptor(account.face_descriptor);
        if (!storedDescriptor) {
            return NextResponse.json(
                { error: 'Stored Face ID template is invalid. Ask an administrator to reset your Face ID.' },
                { status: 500 }
            );
        }

        const distance = euclideanDistance(descriptor, storedDescriptor);
        const similarity = cosineSimilarity(descriptor, storedDescriptor);
        const confidence = distanceToConfidencePercent(distance);

        if (distance > FACE_MATCH_THRESHOLD || similarity < MIN_COSINE_SIMILARITY) {
            return NextResponse.json(
                {
                    error: `Face did not match ${auth.studentId} (match ${confidence}%). Only the enrolled student can verify.`,
                    distance: Number(distance.toFixed(4)),
                    similarity: Number(similarity.toFixed(4)),
                    confidence,
                },
                { status: 403 }
            );
        }

        const biometricProofToken = createFaceProofToken({
            studentId: auth.studentId,
            sessionId,
            distance,
        });

        return NextResponse.json({
            biometricProofToken,
            distance: Number(distance.toFixed(4)),
            confidence,
        });
    } catch (error) {
        console.error('Face verify error:', error);
        return NextResponse.json({ error: 'Failed to verify Face ID.' }, { status: 500 });
    }
}
