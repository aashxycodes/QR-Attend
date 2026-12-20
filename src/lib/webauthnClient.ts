'use client';

function base64urlToUint8Array(base64url: string): Uint8Array {
    const padded = base64url.replace(/-/g, '+').replace(/_/g, '/') +
        '='.repeat((4 - (base64url.length % 4)) % 4);
    const binary = window.atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}

function bufferToBase64url(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return window.btoa(binary)
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
}

export function isWebAuthnSupported(): boolean {
    return (
        typeof window !== 'undefined' &&
        typeof window.PublicKeyCredential !== 'undefined' &&
        typeof navigator.credentials !== 'undefined'
    );
}

export async function registerDevicePasskey(): Promise<{ message: string }> {
    if (!isWebAuthnSupported()) {
        throw new Error('This browser or device does not support WebAuthn biometric passkeys.');
    }

    const challengeRes = await fetch('/api/student/passkey/challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ purpose: 'register' }),
    });
    const challengeData = await challengeRes.json().catch(() => ({}));
    if (!challengeRes.ok) {
        throw new Error(challengeData.error || 'Could not start biometric passkey registration.');
    }

    const opts = challengeData.options;
    const publicKey: PublicKeyCredentialCreationOptions = {
        challenge: base64urlToUint8Array(opts.challenge) as BufferSource,
        rp: opts.rp,
        user: {
            id: base64urlToUint8Array(opts.user.id) as BufferSource,
            name: opts.user.name,
            displayName: opts.user.displayName,
        },
        pubKeyCredParams: opts.pubKeyCredParams,
        authenticatorSelection: opts.authenticatorSelection,
        timeout: opts.timeout || 60000,
        attestation: opts.attestation || 'none',
    };

    let created: Credential | null = null;
    try {
        created = await navigator.credentials.create({ publicKey });
    } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.toLowerCase().includes('cancel') || msg.toLowerCase().includes('abort')) {
            throw new Error('Biometric passkey setup was cancelled.');
        }
        throw new Error(msg || 'Could not create biometric passkey on this device.');
    }

    if (!created || !(created instanceof PublicKeyCredential)) {
        throw new Error('No biometric credential returned by browser.');
    }

    const attResponse = created.response as AuthenticatorAttestationResponse;
    const registerRes = await fetch('/api/student/passkey/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            challengeToken: challengeData.challengeToken,
            credential: {
                id: created.id,
                rawId: bufferToBase64url(created.rawId),
                response: {
                    clientDataJSON: bufferToBase64url(attResponse.clientDataJSON),
                    attestationObject: bufferToBase64url(attResponse.attestationObject),
                },
            },
        }),
    });

    const registerData = await registerRes.json().catch(() => ({}));
    if (!registerRes.ok) {
        throw new Error(registerData.error || 'Failed to save biometric passkey.');
    }

    return { message: registerData.message || 'Biometric passkey registered.' };
}

export async function verifyDevicePasskeyForSession(sessionId: string): Promise<{ biometricProofToken: string }> {
    if (!isWebAuthnSupported()) {
        throw new Error('This browser does not support WebAuthn biometric verification.');
    }

    const challengeRes = await fetch('/api/student/passkey/challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ purpose: 'attend', sessionId }),
    });
    const challengeData = await challengeRes.json().catch(() => ({}));
    if (!challengeRes.ok) {
        throw new Error(challengeData.error || 'Biometric verification unavailable.');
    }

    const opts = challengeData.options;
    const publicKey: PublicKeyCredentialRequestOptions = {
        challenge: base64urlToUint8Array(opts.challenge) as BufferSource,
        rpId: opts.rpId,
        allowCredentials: (opts.allowCredentials || []).map((c: { type: PublicKeyCredentialType; id: string }) => ({
            type: c.type,
            id: base64urlToUint8Array(c.id) as BufferSource,
        })),
        userVerification: 'required',
        timeout: opts.timeout || 60000,
    };

    let assertionCred: Credential | null = null;
    try {
        assertionCred = await navigator.credentials.get({ publicKey });
    } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.toLowerCase().includes('cancel') || msg.toLowerCase().includes('abort')) {
            throw new Error('Biometric verification cancelled. Fingerprint / Face ID is required.');
        }
        throw new Error(msg || 'Biometric verification failed on this device.');
    }

    if (!assertionCred || !(assertionCred instanceof PublicKeyCredential)) {
        throw new Error('No biometric assertion returned by device.');
    }

    const assertRes = assertionCred.response as AuthenticatorAssertionResponse;
    const verifyRes = await fetch('/api/student/passkey/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            challengeToken: challengeData.challengeToken,
            sessionId,
            assertion: {
                id: assertionCred.id,
                rawId: bufferToBase64url(assertionCred.rawId),
                response: {
                    clientDataJSON: bufferToBase64url(assertRes.clientDataJSON),
                    authenticatorData: bufferToBase64url(assertRes.authenticatorData),
                    signature: bufferToBase64url(assertRes.signature),
                },
            },
        }),
    });

    const verifyData = await verifyRes.json().catch(() => ({}));
    if (!verifyRes.ok || !verifyData.biometricProofToken) {
        throw new Error(verifyData.error || 'Biometric verification could not be confirmed.');
    }

    return { biometricProofToken: verifyData.biometricProofToken };
}
