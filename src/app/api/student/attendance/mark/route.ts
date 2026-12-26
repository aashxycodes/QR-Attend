import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthStudent } from '@/lib/studentAuth';
import { requireSameOrigin } from '@/lib/csrf';
import {
    createStudentBackendAuthToken,
    hashDeviceId,
    verifyBiometricProofToken,
    verifyQrGrantToken,
    verifyQrToken,
} from '@/lib/qrSecurity';
import { markQrAttendanceInDb } from '@/lib/db';
import { validateStudentSessionEligibility } from '@/lib/studentCheckin';

const usedProofTokens = new Map<string, number>();
const sessionDeviceRegistry = new Map<string, Set<string>>();

function pruneExpiredProofTokens() {
    const now = Math.floor(Date.now() / 1000);
    usedProofTokens.forEach((exp, jti) => {
        if (now > exp) usedProofTokens.delete(jti);
    });
}

function getSessionDeviceSet(sessionId: string): Set<string> {
    let set = sessionDeviceRegistry.get(sessionId);
    if (!set) {
        set = new Set<string>();
        sessionDeviceRegistry.set(sessionId, set);
    }
    return set;
}

export async function POST(request: NextRequest) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) return csrfError;

    const auth = await getAuthStudent();
    if (!auth) {
        return NextResponse.json(
            { error: 'Student login required.', message: 'Student login required.' },
            { status: 401 }
        );
    }

    try {
        const body = await request.json();
        const sessionIdInput = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
        const qrToken = typeof body.qrToken === 'string' ? body.qrToken.trim() : '';
        const qrGrantToken = typeof body.qrGrantToken === 'string' ? body.qrGrantToken.trim() : '';
        const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
        const biometricProofToken =
            typeof body.biometricProofToken === 'string' ? body.biometricProofToken.trim() : '';

        if (!qrGrantToken && !qrToken) {
            return NextResponse.json(
                {
                    error: 'A live QR scan is required to mark attendance.',
                    message: 'A live QR scan is required to mark attendance.',
                },
                { status: 400 }
            );
        }

        if (deviceId.length < 8 || deviceId.length > 128) {
            return NextResponse.json(
                {
                    error: 'Valid device identifier is required.',
                    message: 'Valid device identifier is required.',
                },
                { status: 400 }
            );
        }

        // Optional forwarding only when server-side SECURE_BACKEND_URL is explicitly configured.
        // Fall back to the built-in Next.js verifier if the remote service fails, returns non-JSON,
        // or returns an empty/misconfigured error response.
        const configuredBackendUrl = (process.env.SECURE_BACKEND_URL || '').trim().replace(/\/$/, '');
        const shouldTryRemoteBackend =
            Boolean(configuredBackendUrl) &&
            !(process.env.NODE_ENV === 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)/i.test(configuredBackendUrl));

        if (shouldTryRemoteBackend) {
            try {
                const backendToken = createStudentBackendAuthToken(auth.studentId, auth.fullName);
                const controller = new AbortController();
                const timeout = setTimeout(() => controller.abort(), 8000);

                const backendRes = await fetch(`${configuredBackendUrl}/api/v1/attendance/mark`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${backendToken}`,
                    },
                    body: JSON.stringify({
                        sessionId: sessionIdInput,
                        qrToken,
                        qrGrantToken,
                        deviceId,
                        biometricProofToken,
                    }),
                    signal: controller.signal,
                }).finally(() => clearTimeout(timeout));

                const rawText = await backendRes.text();
                let data: Record<string, unknown> | null = null;
                try {
                    data = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : null;
                } catch {
                    data = null;
                }

                const hasDomainMessage = Boolean(
                    data && (typeof data.message === 'string' || typeof data.error === 'string')
                );
                const canTrustRemoteResponse =
                    data !== null &&
                    (backendRes.ok ||
                        ((backendRes.status === 400 || backendRes.status === 403 || backendRes.status === 409) &&
                            hasDomainMessage));

                if (canTrustRemoteResponse) {
                    return NextResponse.json(data, { status: backendRes.status });
                }

                console.warn(
                    `Secure backend returned ${backendRes.status}; falling back to built-in Next.js verification.`
                );
            } catch (remoteErr) {
                console.warn('Secure backend unreachable; verifying QR attendance natively:', remoteErr);
            }
        }

        // Built-in Next.js verification path
        pruneExpiredProofTokens();

        let resolvedSessionId = '';
        let consumedGrantJti: string | null = null;
        let consumedGrantExp: number | null = null;

        if (qrGrantToken) {
            const grantCheck = verifyQrGrantToken(
                qrGrantToken,
                auth.studentId,
                sessionIdInput || undefined
            );
            if (!grantCheck.valid) {
                return NextResponse.json(
                    { error: grantCheck.reason, message: grantCheck.reason },
                    { status: 403 }
                );
            }
            const grantKey = `grant:${grantCheck.payload.jti}`;
            if (usedProofTokens.has(grantKey)) {
                return NextResponse.json(
                    {
                        error: 'This QR check-in has already been used. Please scan again.',
                        message: 'This QR check-in has already been used. Please scan again.',
                    },
                    { status: 409 }
                );
            }
            resolvedSessionId = grantCheck.payload.sid;
            consumedGrantJti = grantKey;
            consumedGrantExp = grantCheck.payload.exp;
        } else {
            const qrCheck = verifyQrToken(qrToken, sessionIdInput || undefined);
            if (!qrCheck.valid) {
                return NextResponse.json(
                    { error: qrCheck.reason, message: qrCheck.reason },
                    { status: 403 }
                );
            }
            resolvedSessionId = qrCheck.payload.sid;
        }

        const deviceHash = hashDeviceId(deviceId);
        if (getSessionDeviceSet(resolvedSessionId).has(deviceHash)) {
            return NextResponse.json(
                {
                    error: 'Attendance has already been marked from this device for this session.',
                    message: 'Attendance has already been marked from this device for this session.',
                },
                { status: 409 }
            );
        }

        const eligibility = await validateStudentSessionEligibility({
            studentId: auth.studentId,
            sessionId: resolvedSessionId,
            deviceHash,
        });

        if (!eligibility.ok) {
            return NextResponse.json(
                { error: eligibility.message, message: eligibility.message },
                { status: eligibility.status }
            );
        }

        const { registeredStudent, activeSession, hasRegisteredFace } = eligibility;
        const requireFace = process.env.REQUIRE_FACE_BIOMETRIC !== 'false' || hasRegisteredFace;

        let consumedBioJti: string | null = null;
        let consumedBioExp: number | null = null;

        if (requireFace) {
            if (!biometricProofToken) {
                return NextResponse.json(
                    {
                        error: 'Live facial verification is required to mark attendance.',
                        message: 'Live facial verification is required to mark attendance.',
                    },
                    { status: 403 }
                );
            }
            const bioCheck = verifyBiometricProofToken(
                biometricProofToken,
                auth.studentId,
                resolvedSessionId
            );
            if (!bioCheck.valid) {
                return NextResponse.json(
                    { error: bioCheck.reason, message: bioCheck.reason },
                    { status: 403 }
                );
            }
            const bioKey = `bio:${bioCheck.jti}`;
            if (usedProofTokens.has(bioKey)) {
                return NextResponse.json(
                    {
                        error: 'This facial verification has already been used. Please scan again.',
                        message: 'This facial verification has already been used. Please scan again.',
                    },
                    { status: 409 }
                );
            }
            consumedBioJti = bioKey;
            consumedBioExp = bioCheck.exp;
        }

        const resolvedSubject = (activeSession.subject || activeSession.title || '').trim();
        const ipAddress =
            request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
            request.headers.get('x-real-ip') ||
            'unknown';

        const writeResult = await markQrAttendanceInDb({
            id: crypto.randomUUID(),
            sessionId: resolvedSessionId,
            studentId: auth.studentId,
            studentName: registeredStudent.full_name || auth.fullName,
            subject: resolvedSubject,
            deviceHash,
            ipAddress,
            verificationMethod: requireFace ? 'QR + Face Biometric' : 'QR',
        });

        if ('conflict' in writeResult) {
            if (writeResult.conflict === 'device') {
                getSessionDeviceSet(resolvedSessionId).add(deviceHash);
                return NextResponse.json(
                    {
                        error: 'Attendance has already been marked from this device for this session.',
                        message: 'Attendance has already been marked from this device for this session.',
                    },
                    { status: 409 }
                );
            }
            return NextResponse.json(
                {
                    error: 'You have already marked attendance for this session.',
                    message: 'You have already marked attendance for this session.',
                },
                { status: 409 }
            );
        }

        if (consumedGrantJti && consumedGrantExp) {
            usedProofTokens.set(consumedGrantJti, consumedGrantExp);
        }
        if (consumedBioJti && consumedBioExp) {
            usedProofTokens.set(consumedBioJti, consumedBioExp);
        }
        getSessionDeviceSet(resolvedSessionId).add(deviceHash);

        return NextResponse.json(
            {
                status: 'success',
                message: 'Attendance marked as Present!',
                data: {
                    studentId: writeResult.attendee.student_id,
                    studentName: writeResult.attendee.student_name,
                    sessionId: writeResult.attendee.session_id,
                    sessionTitle: activeSession.title,
                    subject: resolvedSubject,
                    markedAt: writeResult.attendee.marked_at || new Date().toISOString(),
                },
            },
            { status: 201 }
        );
    } catch (error) {
        console.error('Student attendance verification error:', error);
        const pgCode = (error as { code?: string } | null)?.code;
        if (pgCode === '42501') {
            return NextResponse.json(
                {
                    error: 'Database write blocked by permissions. Check SUPABASE_SERVICE_ROLE_KEY.',
                    message: 'Database write blocked by permissions. Check SUPABASE_SERVICE_ROLE_KEY.',
                },
                { status: 500 }
            );
        }
        return NextResponse.json(
            {
                error: 'Failed to verify QR attendance on server.',
                message: 'Failed to verify QR attendance on server.',
            },
            { status: 500 }
        );
    }
}
