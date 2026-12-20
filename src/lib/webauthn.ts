import crypto from 'crypto';

const CHALLENGE_TTL_SECONDS = 180;

function getSigningSecret(): string {
    const raw = process.env.QR_SIGNING_SECRET || process.env.JWT_SECRET;
    const secret = typeof raw === 'string' ? raw.trim() : '';
    if (secret) return secret;

    if (process.env.NODE_ENV === 'production') {
        throw new Error('QR_SIGNING_SECRET (or JWT_SECRET) environment variable must be set in production.');
    }
    return 'attendx-dev-qr-secret';
}

function signObject(payloadObj: Record<string, unknown>): string {
    const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
    const sig = crypto
        .createHmac('sha256', getSigningSecret())
        .update(payloadB64)
        .digest('base64url');
    return `${payloadB64}.${sig}`;
}

export function verifySignedObject(token: string): Record<string, unknown> | null {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payloadB64, sig] = parts;
    if (!payloadB64 || !sig) return null;

    const expectedSig = crypto
        .createHmac('sha256', getSigningSecret())
        .update(payloadB64)
        .digest('base64url');

    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

    try {
        return JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as Record<string, unknown>;
    } catch {
        return null;
    }
}

export function createWebAuthnChallengeToken(params: {
    studentId: string;
    purpose: 'register' | 'attend';
    rpId: string;
    origin: string;
    sessionId?: string;
}): { challenge: string; challengeToken: string } {
    const challenge = crypto.randomBytes(32).toString('base64url');
    const now = Math.floor(Date.now() / 1000);
    const challengeToken = signObject({
        typ: 'webauthn_challenge',
        challenge,
        studentId: params.studentId.trim().toUpperCase(),
        purpose: params.purpose,
        rpId: params.rpId,
        origin: params.origin,
        sessionId: params.sessionId || '',
        iat: now,
        exp: now + CHALLENGE_TTL_SECONDS,
    });
    return { challenge, challengeToken };
}

export function verifyWebAuthnChallengeToken(
    token: string,
    expectedPurpose: 'register' | 'attend',
    expectedStudentId: string
): {
    valid: boolean;
    reason?: string;
    challenge?: string;
    rpId?: string;
    origin?: string;
    sessionId?: string;
} {
    const payload = verifySignedObject(token);
    if (!payload || payload.typ !== 'webauthn_challenge') {
        return { valid: false, reason: 'Invalid biometric challenge token.' };
    }
    if (payload.purpose !== expectedPurpose) {
        return { valid: false, reason: 'Biometric challenge purpose mismatch.' };
    }
    if (String(payload.studentId || '').toUpperCase() !== expectedStudentId.trim().toUpperCase()) {
        return { valid: false, reason: 'Biometric challenge belongs to a different student.' };
    }
    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || now > payload.exp) {
        return { valid: false, reason: 'Biometric prompt expired. Please try again.' };
    }
    return {
        valid: true,
        challenge: String(payload.challenge),
        rpId: String(payload.rpId),
        origin: String(payload.origin),
        sessionId: String(payload.sessionId || ''),
    };
}

export function createBiometricProofToken(params: {
    studentId: string;
    sessionId: string;
    credentialId: string;
}): string {
    const now = Math.floor(Date.now() / 1000);
    return signObject({
        typ: 'biometric_proof',
        studentId: params.studentId.trim().toUpperCase(),
        sessionId: params.sessionId.trim(),
        credentialId: params.credentialId,
        iat: now,
        exp: now + 90,
        jti: crypto.randomBytes(12).toString('hex'),
    });
}

// --- Minimal RFC 8949 CBOR Decoder (for WebAuthn attestationObject & COSE keys) ---
function decodeCborValue(buf: Buffer, offset = 0): { value: unknown; nextOffset: number } {
    if (offset >= buf.length) throw new Error('Unexpected end of CBOR data');
    const initial = buf[offset++];
    const major = initial >> 5;
    const addl = initial & 0x1f;

    const readLength = (): number => {
        if (addl < 24) return addl;
        if (addl === 24) {
            const v = buf.readUInt8(offset);
            offset += 1;
            return v;
        }
        if (addl === 25) {
            const v = buf.readUInt16BE(offset);
            offset += 2;
            return v;
        }
        if (addl === 26) {
            const v = buf.readUInt32BE(offset);
            offset += 4;
            return v;
        }
        throw new Error('Unsupported CBOR integer length');
    };

    if (major === 0) {
        return { value: readLength(), nextOffset: offset };
    }
    if (major === 1) {
        return { value: -1 - readLength(), nextOffset: offset };
    }
    if (major === 2) {
        const len = readLength();
        const slice = buf.subarray(offset, offset + len);
        return { value: slice, nextOffset: offset + len };
    }
    if (major === 3) {
        const len = readLength();
        const str = buf.subarray(offset, offset + len).toString('utf8');
        return { value: str, nextOffset: offset + len };
    }
    if (major === 4) {
        const len = readLength();
        const arr: unknown[] = [];
        for (let i = 0; i < len; i++) {
            const item = decodeCborValue(buf, offset);
            arr.push(item.value);
            offset = item.nextOffset;
        }
        return { value: arr, nextOffset: offset };
    }
    if (major === 5) {
        const len = readLength();
        const map = new Map<string | number, unknown>();
        for (let i = 0; i < len; i++) {
            const k = decodeCborValue(buf, offset);
            offset = k.nextOffset;
            const v = decodeCborValue(buf, offset);
            offset = v.nextOffset;
            map.set(k.value as string | number, v.value);
        }
        return { value: map, nextOffset: offset };
    }
    if (major === 7) {
        if (addl === 20) return { value: false, nextOffset: offset };
        if (addl === 21) return { value: true, nextOffset: offset };
        if (addl === 22) return { value: null, nextOffset: offset };
        throw new Error(`Unsupported CBOR simple value: ${addl}`);
    }
    throw new Error(`Unsupported CBOR major type: ${major}`);
}

function coseMapToPublicKeyPem(coseMap: Map<string | number, unknown>): {
    pem: string;
    algorithm: number;
} {
    const kty = coseMap.get(1);
    const alg = Number(coseMap.get(3));

    if (kty === 2 && alg === -7) {
        // EC2 P-256 (ES256)
        const crv = coseMap.get(-1);
        const x = coseMap.get(-2);
        const y = coseMap.get(-3);
        if (crv !== 1 || !Buffer.isBuffer(x) || !Buffer.isBuffer(y)) {
            throw new Error('Invalid EC2 P-256 COSE public key');
        }
        const keyObj = crypto.createPublicKey({
            key: {
                kty: 'EC',
                crv: 'P-256',
                x: x.toString('base64url'),
                y: y.toString('base64url'),
            },
            format: 'jwk',
        });
        return {
            pem: keyObj.export({ type: 'spki', format: 'pem' }).toString(),
            algorithm: alg,
        };
    }

    if (kty === 3 && alg === -257) {
        // RSA (RS256)
        const n = coseMap.get(-1);
        const e = coseMap.get(-2);
        if (!Buffer.isBuffer(n) || !Buffer.isBuffer(e)) {
            throw new Error('Invalid RSA COSE public key');
        }
        const keyObj = crypto.createPublicKey({
            key: {
                kty: 'RSA',
                n: n.toString('base64url'),
                e: e.toString('base64url'),
            },
            format: 'jwk',
        });
        return {
            pem: keyObj.export({ type: 'spki', format: 'pem' }).toString(),
            algorithm: alg,
        };
    }

    throw new Error(`Unsupported passkey algorithm (${alg}). Please use a standard ES256/RS256 authenticator.`);
}

export function verifyRegistrationResponse(params: {
    clientDataJSONB64: string;
    attestationObjectB64: string;
    expectedChallenge: string;
    expectedOrigin: string;
    expectedRpId: string;
}): {
    credentialId: string;
    publicKeyPem: string;
    algorithm: number;
    signCount: number;
} {
    const clientDataBuf = Buffer.from(params.clientDataJSONB64, 'base64url');
    const clientData = JSON.parse(clientDataBuf.toString('utf8')) as {
        type?: string;
        challenge?: string;
        origin?: string;
    };

    if (clientData.type !== 'webauthn.create') {
        throw new Error('Invalid WebAuthn registration type.');
    }
    if (clientData.challenge !== params.expectedChallenge) {
        throw new Error('WebAuthn challenge mismatch.');
    }
    if (clientData.origin !== params.expectedOrigin) {
        throw new Error('WebAuthn origin mismatch.');
    }

    const attBuf = Buffer.from(params.attestationObjectB64, 'base64url');
    const decoded = decodeCborValue(attBuf, 0).value;
    if (!(decoded instanceof Map)) {
        throw new Error('Malformed attestationObject.');
    }

    const authData = decoded.get('authData');
    if (!Buffer.isBuffer(authData) || authData.length < 55) {
        throw new Error('Malformed authenticator data.');
    }

    const rpIdHash = authData.subarray(0, 32);
    const expectedRpHash = crypto.createHash('sha256').update(params.expectedRpId).digest();
    if (!crypto.timingSafeEqual(rpIdHash, expectedRpHash)) {
        throw new Error('RP ID mismatch.');
    }

    const flags = authData[32];
    const userPresent = (flags & 0x01) !== 0;
    const userVerified = (flags & 0x04) !== 0;
    const hasAttestedCred = (flags & 0x40) !== 0;

    if (!userPresent || !userVerified) {
        throw new Error('Biometric / device user verification is required.');
    }
    if (!hasAttestedCred) {
        throw new Error('Missing attested credential data.');
    }

    const signCount = authData.readUInt32BE(33);
    const credIdLen = authData.readUInt16BE(53);
    const credEnd = 55 + credIdLen;
    if (authData.length <= credEnd) {
        throw new Error('Truncated credential public key.');
    }

    const credentialIdBuf = authData.subarray(55, credEnd);
    const coseDecoded = decodeCborValue(authData, credEnd).value;
    if (!(coseDecoded instanceof Map)) {
        throw new Error('Invalid COSE public key.');
    }

    const { pem, algorithm } = coseMapToPublicKeyPem(coseDecoded);

    return {
        credentialId: credentialIdBuf.toString('base64url'),
        publicKeyPem: pem,
        algorithm,
        signCount,
    };
}

export function verifyAssertionResponse(params: {
    clientDataJSONB64: string;
    authenticatorDataB64: string;
    signatureB64: string;
    expectedChallenge: string;
    expectedOrigin: string;
    expectedRpId: string;
    storedPublicKeyPem: string;
    storedCounter: number;
}): { newCounter: number } {
    const clientDataBuf = Buffer.from(params.clientDataJSONB64, 'base64url');
    const clientData = JSON.parse(clientDataBuf.toString('utf8')) as {
        type?: string;
        challenge?: string;
        origin?: string;
    };

    if (clientData.type !== 'webauthn.get') {
        throw new Error('Invalid WebAuthn assertion type.');
    }
    if (clientData.challenge !== params.expectedChallenge) {
        throw new Error('Biometric challenge mismatch.');
    }
    if (clientData.origin !== params.expectedOrigin) {
        throw new Error('WebAuthn origin mismatch.');
    }

    const authDataBuf = Buffer.from(params.authenticatorDataB64, 'base64url');
    if (authDataBuf.length < 37) {
        throw new Error('Malformed authenticatorData.');
    }

    const rpIdHash = authDataBuf.subarray(0, 32);
    const expectedRpHash = crypto.createHash('sha256').update(params.expectedRpId).digest();
    if (!crypto.timingSafeEqual(rpIdHash, expectedRpHash)) {
        throw new Error('RP ID mismatch.');
    }

    const flags = authDataBuf[32];
    const userPresent = (flags & 0x01) !== 0;
    const userVerified = (flags & 0x04) !== 0;
    if (!userPresent || !userVerified) {
        throw new Error('Biometric / device user verification is required.');
    }

    const newCounter = authDataBuf.readUInt32BE(33);
    if ((params.storedCounter > 0 || newCounter > 0) && newCounter <= params.storedCounter) {
        throw new Error('Authenticator counter anomaly detected.');
    }

    const clientDataHash = crypto.createHash('sha256').update(clientDataBuf).digest();
    const signedData = Buffer.concat([authDataBuf, clientDataHash]);
    const signatureBuf = Buffer.from(params.signatureB64, 'base64url');

    const verified = crypto.verify('sha256', signedData, params.storedPublicKeyPem, signatureBuf);
    if (!verified) {
        throw new Error('Invalid biometric passkey signature.');
    }

    return { newCounter };
}

export function resolveWebAuthnRpFromHeaders(headers: Headers): { rpId: string; origin: string } {
    const originHeader = headers.get('origin');
    const hostHeader = headers.get('x-forwarded-host') || headers.get('host') || 'localhost:3000';
    const proto = headers.get('x-forwarded-proto') || (hostHeader.startsWith('localhost') ? 'http' : 'https');

    if (originHeader) {
        const parsed = new URL(originHeader);
        if (parsed.host !== hostHeader) {
            throw new Error('Origin header does not match host.');
        }
        return { rpId: parsed.hostname, origin: parsed.origin };
    }

    const fallbackOrigin = `${proto}://${hostHeader}`;
    return { rpId: new URL(fallbackOrigin).hostname, origin: fallbackOrigin };
}
