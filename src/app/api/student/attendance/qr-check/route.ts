import { NextRequest, NextResponse } from 'next/server';
import { getAuthStudent } from '@/lib/studentAuth';
import { requireSameOrigin } from '@/lib/csrf';
import { createQrGrantToken, hashDeviceId, verifyQrToken } from '@/lib/qrSecurity';
import { validateStudentSessionEligibility } from '@/lib/studentCheckin';

export async function POST(request: NextRequest) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const auth = await getAuthStudent();
    if (!auth) {
        return NextResponse.json(
            {
                error: 'Your student session expired. Please sign in again.',
                message: 'Your student session expired. Please sign in again.',
            },
            { status: 401 }
        );
    }

    try {
        const body = await request.json().catch(() => ({}));
        const sessionIdInput = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
        const qrToken = typeof body.qrToken === 'string' ? body.qrToken.trim() : '';
        const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';

        if (!qrToken) {
            return NextResponse.json(
                {
                    error: 'A live QR scan is required to mark attendance.',
                    message: 'A live QR scan is required to mark attendance.',
                },
                { status: 400 }
            );
        }

        const qrCheck = verifyQrToken(qrToken, sessionIdInput || undefined);
        if (!qrCheck.valid) {
            return NextResponse.json(
                { error: qrCheck.reason, message: qrCheck.reason },
                { status: 403 }
            );
        }

        const deviceHash =
            deviceId.length >= 8 && deviceId.length <= 128 ? hashDeviceId(deviceId) : undefined;

        const eligibility = await validateStudentSessionEligibility({
            studentId: auth.studentId,
            sessionId: qrCheck.payload.sid,
            deviceHash,
        });

        if (!eligibility.ok) {
            return NextResponse.json(
                { error: eligibility.message, message: eligibility.message },
                { status: eligibility.status }
            );
        }

        const grant = createQrGrantToken({
            studentId: auth.studentId,
            sessionId: qrCheck.payload.sid,
            qrJti: qrCheck.payload.jti,
        });

        return NextResponse.json({
            qrGrantToken: grant.token,
            expiresInSeconds: grant.expiresInSeconds,
            sessionId: eligibility.activeSession.id,
            sessionTitle: eligibility.activeSession.title,
            subject: (eligibility.activeSession.subject || eligibility.activeSession.title || '').trim(),
            studentId: eligibility.registeredStudent.student_id,
            hasFaceId: eligibility.hasRegisteredFace,
        });
    } catch (error) {
        console.error('Student QR pre-check error:', error);
        return NextResponse.json(
            {
                error: 'Failed to validate QR code on server.',
                message: 'Failed to validate QR code on server.',
            },
            { status: 500 }
        );
    }
}
