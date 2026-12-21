import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthStudent } from '@/lib/studentAuth';
import {
    createStudentBackendAuthToken,
    hashDeviceId,
    verifyBiometricProofToken,
    verifyQrToken,
} from '@/lib/qrSecurity';
import {
    doesStudentMatchSession,
    getRegisteredStudentById,
    getSessionById,
    getStudentAccountById,
    markQrAttendanceInDb,
} from '@/lib/db';

const usedBioTokens = new Map<string, number>();
const sessionDeviceRegistry = new Map<string, Set<string>>();

function pruneExpiredBioTokens() {
    const now = Math.floor(Date.now() / 1000);
    for (const [jti, exp] of usedBioTokens.entries()) {
        if (now > exp) usedBioTokens.delete(jti);
    }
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
    const auth = await getAuthStudent();
    if (!auth) {
        return NextResponse.json({ error: 'Student login required.' }, { status: 401 });
    }

    try {
        const body = await request.json();
        const sessionIdInput = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
        const qrToken = typeof body.qrToken === 'string' ? body.qrToken.trim() : '';
        const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
        const biometricProofToken =
            typeof body.biometricProofToken === 'string' ? body.biometricProofToken.trim() : '';

        if (!qrToken) {
            return NextResponse.json(
                { error: 'A live QR scan is required to mark attendance.' },
                { status: 400 }
            );
        }

        if (deviceId.length < 8 || deviceId.length > 128) {
            return NextResponse.json(
                { error: 'Valid device identifier is required.' },
                { status: 400 }
            );
        }

        // Optional forwarding to standalone secure-backend if explicitly configured and reachable
        const configuredBackendUrl = (
            process.env.SECURE_BACKEND_URL ||
            process.env.NEXT_PUBLIC_SECURE_API_URL ||
            ''
        )
            .trim()
            .replace(/\/$/, '');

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
                        deviceId,
                        biometricProofToken,
                    }),
                    signal: controller.signal,
                }).finally(() => clearTimeout(timeout));

                const data = await backendRes.json().catch(() => ({}));
                return NextResponse.json(data, { status: backendRes.status });
            } catch (remoteErr) {
                console.warn('Secure backend unreachable; verifying QR attendance natively:', remoteErr);
            }
        }

        // Built-in Next.js verification path (avoids CORS / localhost connection errors)
        pruneExpiredBioTokens();

        const qrCheck = verifyQrToken(qrToken, sessionIdInput || undefined);
        if (!qrCheck.valid) {
            return NextResponse.json({ error: qrCheck.reason, message: qrCheck.reason }, { status: 403 });
        }
        const resolvedSessionId = qrCheck.payload.sid;

        const registeredStudent = await getRegisteredStudentById(auth.studentId);
        if (!registeredStudent) {
            return NextResponse.json(
                {
                    error: 'Your Student ID is not active in the central student registry.',
                    message: 'Your Student ID is not active in the central student registry.',
                },
                { status: 403 }
            );
        }

        const activeSession = await getSessionById(resolvedSessionId);
        if (!activeSession) {
            return NextResponse.json(
                { error: 'Invalid Session ID. This session does not exist.', message: 'Invalid Session ID. This session does not exist.' },
                { status: 404 }
            );
        }

        if (activeSession.status !== 'active') {
            return NextResponse.json(
                {
                    error: 'This session is closed and no longer accepting attendance.',
                    message: 'This session is closed and no longer accepting attendance.',
                },
                { status: 403 }
            );
        }

        if (activeSession.expires_at && new Date() > new Date(activeSession.expires_at)) {
            return NextResponse.json(
                { error: 'Session expired. Attendance is closed.', message: 'Session expired. Attendance is closed.' },
                { status: 403 }
            );
        }

        const studentAccount = await getStudentAccountById(auth.studentId);
        const hasRegisteredFace =
            Array.isArray(studentAccount?.face_descriptor) && studentAccount.face_descriptor.length === 128;
        const requireFace = process.env.REQUIRE_FACE_BIOMETRIC !== 'false' || hasRegisteredFace;

        let consumedBioJti: string | null = null;
        let consumedBioExp: number | null = null;

        if (requireFace) {
            if (!hasRegisteredFace) {
                return NextResponse.json(
                    {
                        error: 'Face ID not registered yet. Register your face in the Student Portal first.',
                        message: 'Face ID not registered yet. Register your face in the Student Portal first.',
                    },
                    { status: 403 }
                );
            }
            if (!biometricProofToken) {
                return NextResponse.json(
                    {
                        error: 'Live facial verification is required to mark attendance.',
                        message: 'Live facial verification is required to mark attendance.',
                    },
                    { status: 403 }
                );
            }
            const bioCheck = verifyBiometricProofToken(biometricProofToken, auth.studentId, resolvedSessionId);
            if (!bioCheck.valid) {
                return NextResponse.json({ error: bioCheck.reason, message: bioCheck.reason }, { status: 403 });
            }
            const bioKey = `bio:${bioCheck.jti}`;
            if (usedBioTokens.has(bioKey)) {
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

        if (!doesStudentMatchSession(registeredStudent, activeSession)) {
            const scopeParts = [
                activeSession.target_course,
                activeSession.target_department,
                activeSession.target_class,
                activeSession.target_division ? `Div ${activeSession.target_division}` : '',
            ].filter(Boolean);
            const msg = `This session is restricted to ${scopeParts.join(' / ')}.`;
            return NextResponse.json({ error: msg, message: msg }, { status: 403 });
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

        if (consumedBioJti && consumedBioExp) {
            usedBioTokens.set(consumedBioJti, consumedBioExp);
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
        return NextResponse.json(
            { error: 'Failed to verify QR attendance on server.', message: 'Failed to verify QR attendance on server.' },
            { status: 500 }
        );
    }
}
