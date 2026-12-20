import { NextRequest, NextResponse } from 'next/server';
import { getAuthStudent } from '@/lib/studentAuth';
import { getRegisteredStudentById, getStudentAccountById } from '@/lib/db';
import { createWebAuthnChallengeToken, resolveWebAuthnRpFromHeaders } from '@/lib/webauthn';

export async function POST(request: NextRequest) {
    const auth = await getAuthStudent();
    if (!auth) {
        return NextResponse.json({ error: 'Student login required.' }, { status: 401 });
    }

    try {
        const body = await request.json().catch(() => ({}));
        const purpose = body.purpose === 'attend' ? 'attend' : 'register';
        const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';

        const [registered, account] = await Promise.all([
            getRegisteredStudentById(auth.studentId),
            getStudentAccountById(auth.studentId),
        ]);

        if (!registered || !account) {
            return NextResponse.json({ error: 'Student account not found.' }, { status: 404 });
        }

        const { rpId, origin } = resolveWebAuthnRpFromHeaders(request.headers);

        if (purpose === 'register') {
            if (account.passkey_credential_id) {
                return NextResponse.json(
                    {
                        error: 'A biometric passkey is already bound to your account. Contact your administrator to reset it if you changed devices.',
                    },
                    { status: 409 }
                );
            }

            const { challenge, challengeToken } = createWebAuthnChallengeToken({
                studentId: registered.student_id,
                purpose: 'register',
                rpId,
                origin,
            });

            return NextResponse.json({
                challengeToken,
                options: {
                    challenge,
                    rp: {
                        name: 'AttendX',
                        id: rpId,
                    },
                    user: {
                        id: Buffer.from(registered.student_id, 'utf8').toString('base64url'),
                        name: registered.student_id,
                        displayName: registered.full_name,
                    },
                    pubKeyCredParams: [
                        { type: 'public-key', alg: -7 },   // ES256
                        { type: 'public-key', alg: -257 }, // RS256
                    ],
                    authenticatorSelection: {
                        authenticatorAttachment: 'platform',
                        userVerification: 'required',
                        residentKey: 'preferred',
                    },
                    timeout: 60000,
                    attestation: 'none',
                },
            });
        }

        if (!account.passkey_credential_id || !account.passkey_public_key) {
            return NextResponse.json(
                {
                    error: 'No biometric passkey registered for your account yet. Please register your device passkey first.',
                    code: 'PASSKEY_NOT_REGISTERED',
                },
                { status: 403 }
            );
        }

        if (!sessionId) {
            return NextResponse.json({ error: 'Session ID is required for attendance verification.' }, { status: 400 });
        }

        const { challenge, challengeToken } = createWebAuthnChallengeToken({
            studentId: registered.student_id,
            purpose: 'attend',
            rpId,
            origin,
            sessionId,
        });

        return NextResponse.json({
            challengeToken,
            options: {
                challenge,
                rpId,
                allowCredentials: [
                    {
                        type: 'public-key',
                        id: account.passkey_credential_id,
                    },
                ],
                userVerification: 'required',
                timeout: 60000,
            },
        });
    } catch (error) {
        console.error('Passkey challenge error:', error);
        return NextResponse.json({ error: 'Could not initialize biometric verification.' }, { status: 500 });
    }
}
