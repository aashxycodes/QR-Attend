import { NextRequest, NextResponse } from 'next/server';
import { getAuthStudent } from '@/lib/studentAuth';
import { getStudentAccountById, saveStudentPasskey } from '@/lib/db';
import { verifyRegistrationResponse, verifyWebAuthnChallengeToken } from '@/lib/webauthn';

export async function POST(request: NextRequest) {
    const auth = await getAuthStudent();
    if (!auth) {
        return NextResponse.json({ error: 'Student login required.' }, { status: 401 });
    }

    try {
        const { challengeToken, credential } = await request.json();

        if (!challengeToken || !credential?.response?.clientDataJSON || !credential?.response?.attestationObject) {
            return NextResponse.json({ error: 'Incomplete passkey registration payload.' }, { status: 400 });
        }

        const account = await getStudentAccountById(auth.studentId);
        if (!account) {
            return NextResponse.json({ error: 'Student account not found.' }, { status: 404 });
        }

        if (account.passkey_credential_id) {
            return NextResponse.json(
                { error: 'A passkey is already bound to this account. Ask an administrator to reset it first.' },
                { status: 409 }
            );
        }

        const challengeCheck = verifyWebAuthnChallengeToken(challengeToken, 'register', auth.studentId);
        if (!challengeCheck.valid || !challengeCheck.challenge || !challengeCheck.origin || !challengeCheck.rpId) {
            return NextResponse.json({ error: challengeCheck.reason || 'Invalid challenge.' }, { status: 403 });
        }

        const verified = verifyRegistrationResponse({
            clientDataJSONB64: String(credential.response.clientDataJSON),
            attestationObjectB64: String(credential.response.attestationObject),
            expectedChallenge: challengeCheck.challenge,
            expectedOrigin: challengeCheck.origin,
            expectedRpId: challengeCheck.rpId,
        });

        await saveStudentPasskey({
            studentId: auth.studentId,
            credentialId: verified.credentialId,
            publicKeyPem: verified.publicKeyPem,
            algorithm: verified.algorithm,
            counter: verified.signCount,
        });

        return NextResponse.json(
            {
                message: 'Biometric passkey bound to your account.',
                hasPasskey: true,
            },
            { status: 201 }
        );
    } catch (error: unknown) {
        console.error('Passkey register error:', error);
        const errObj = error as { code?: string; message?: string } | null;
        if (errObj?.code === '23505') {
            return NextResponse.json(
                { error: 'This device passkey is already bound to another student account.' },
                { status: 409 }
            );
        }
        if (errObj?.code === '42703' || errObj?.code === 'PGRST204') {
            return NextResponse.json(
                { error: 'Passkey columns missing on student_accounts. Run the SQL migration in Supabase_Instructions_Frontend.md.' },
                { status: 500 }
            );
        }
        return NextResponse.json(
            { error: errObj?.message || 'Failed to register biometric passkey.' },
            { status: 400 }
        );
    }
}
