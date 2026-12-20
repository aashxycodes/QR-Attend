import { NextRequest, NextResponse } from 'next/server';
import { getAuthStudent } from '@/lib/studentAuth';
import { getStudentAccountById, updateStudentPasskeyCounter } from '@/lib/db';
import {
    createBiometricProofToken,
    verifyAssertionResponse,
    verifyWebAuthnChallengeToken,
} from '@/lib/webauthn';

export async function POST(request: NextRequest) {
    const auth = await getAuthStudent();
    if (!auth) {
        return NextResponse.json({ error: 'Student login required.' }, { status: 401 });
    }

    try {
        const { challengeToken, sessionId, assertion } = await request.json();

        if (
            !challengeToken ||
            !sessionId ||
            !assertion?.id ||
            !assertion?.response?.clientDataJSON ||
            !assertion?.response?.authenticatorData ||
            !assertion?.response?.signature
        ) {
            return NextResponse.json({ error: 'Incomplete biometric verification payload.' }, { status: 400 });
        }

        const account = await getStudentAccountById(auth.studentId);
        if (!account || !account.passkey_credential_id || !account.passkey_public_key) {
            return NextResponse.json({ error: 'No biometric passkey registered for your account.' }, { status: 403 });
        }

        if (String(assertion.id) !== account.passkey_credential_id) {
            return NextResponse.json(
                { error: 'Passkey credential does not match your registered device.' },
                { status: 403 }
            );
        }

        const challengeCheck = verifyWebAuthnChallengeToken(challengeToken, 'attend', auth.studentId);
        if (!challengeCheck.valid || !challengeCheck.challenge || !challengeCheck.origin || !challengeCheck.rpId) {
            return NextResponse.json({ error: challengeCheck.reason || 'Invalid challenge.' }, { status: 403 });
        }

        if (challengeCheck.sessionId !== String(sessionId).trim()) {
            return NextResponse.json({ error: 'Biometric prompt was issued for a different session.' }, { status: 403 });
        }

        const { newCounter } = verifyAssertionResponse({
            clientDataJSONB64: String(assertion.response.clientDataJSON),
            authenticatorDataB64: String(assertion.response.authenticatorData),
            signatureB64: String(assertion.response.signature),
            expectedChallenge: challengeCheck.challenge,
            expectedOrigin: challengeCheck.origin,
            expectedRpId: challengeCheck.rpId,
            storedPublicKeyPem: account.passkey_public_key,
            storedCounter: Number(account.passkey_counter || 0),
        });

        await updateStudentPasskeyCounter(auth.studentId, newCounter);

        const biometricProofToken = createBiometricProofToken({
            studentId: auth.studentId,
            sessionId: String(sessionId).trim(),
            credentialId: account.passkey_credential_id,
        });

        return NextResponse.json({ biometricProofToken });
    } catch (error: unknown) {
        console.error('Passkey verify error:', error);
        const errObj = error as { message?: string } | null;
        return NextResponse.json(
            { error: errObj?.message || 'Biometric verification failed.' },
            { status: 403 }
        );
    }
}
