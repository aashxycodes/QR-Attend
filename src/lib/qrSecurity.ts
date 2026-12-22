import crypto from 'crypto';

export const QR_ROTATE_INTERVAL_SECONDS = 30;
export const QR_TOKEN_TTL_SECONDS = 35;
export const QR_GRANT_TTL_SECONDS = 120;
export const STUDENT_AUTH_TTL_SECONDS = 600;

let warnedMissingSecret = false;

function getSigningSecret(): string {
    const raw = process.env.QR_SIGNING_SECRET || process.env.JWT_SECRET;
    const secret = typeof raw === 'string' ? raw.trim() : '';
    if (secret) return secret;

    if (process.env.NODE_ENV === 'production') {
        throw new Error('QR_SIGNING_SECRET (or JWT_SECRET) environment variable must be set in production.');
    }

    if (!warnedMissingSecret) {
        console.warn('Warning: QR_SIGNING_SECRET not set. Using insecure development fallback.');
        warnedMissingSecret = true;
    }
    return 'attendx-dev-qr-secret';
}

function signPayload(payloadObj: Record<string, unknown>): string {
    const secret = getSigningSecret();
    const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
    const signature = crypto
        .createHmac('sha256', secret)
        .update(payloadB64)
        .digest('base64url');
    return `${payloadB64}.${signature}`;
}

function verifySignedToken(token: string): Record<string, unknown> | null {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 2) return null;

    const [payloadB64, providedSig] = parts;
    if (!payloadB64 || !providedSig) return null;

    const secret = getSigningSecret();
    const expectedSig = crypto
        .createHmac('sha256', secret)
        .update(payloadB64)
        .digest('base64url');

    const providedBuf = Buffer.from(providedSig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (providedBuf.length !== expectedBuf.length) return null;
    if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null;

    try {
        return JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as Record<string, unknown>;
    } catch {
        return null;
    }
}

export function verifyQrToken(
    token: string,
    expectedSessionId?: string
): { valid: true; payload: { sid: string; exp: number; jti: string } } | { valid: false; reason: string } {
    const payload = verifySignedToken(token);
    if (!payload || payload.typ !== 'qr' || typeof payload.sid !== 'string') {
        return { valid: false, reason: 'Invalid QR token.' };
    }
    if (expectedSessionId && payload.sid !== expectedSessionId) {
        return { valid: false, reason: 'QR token does not match this session.' };
    }
    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || now > payload.exp) {
        return { valid: false, reason: 'QR code expired. Please scan the live QR code on screen.' };
    }
    return {
        valid: true,
        payload: {
            sid: payload.sid,
            exp: payload.exp,
            jti: typeof payload.jti === 'string' ? payload.jti : '',
        },
    };
}

export function verifyBiometricProofToken(
    token: string,
    expectedStudentId: string,
    expectedSessionId: string
): { valid: true; jti: string; exp: number } | { valid: false; reason: string } {
    const payload = verifySignedToken(token);
    if (!payload || (payload.typ !== 'face_proof' && payload.typ !== 'biometric_proof')) {
        return { valid: false, reason: 'Invalid facial verification proof.' };
    }
    if (String(payload.studentId || '').trim().toUpperCase() !== expectedStudentId.trim().toUpperCase()) {
        return { valid: false, reason: 'Facial proof belongs to a different student.' };
    }
    if (String(payload.sessionId || '').trim() !== expectedSessionId.trim()) {
        return { valid: false, reason: 'Facial proof does not match this attendance session.' };
    }
    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || now > payload.exp) {
        return { valid: false, reason: 'Facial verification expired. Please scan again.' };
    }
    if (!payload.jti) {
        return { valid: false, reason: 'Malformed facial proof.' };
    }
    return {
        valid: true,
        jti: String(payload.jti),
        exp: payload.exp,
    };
}

export function hashDeviceId(deviceId: string): string {
    return crypto.createHash('sha256').update(String(deviceId)).digest('hex');
}

export function createQrToken(sessionId: string): { token: string; expiresInSeconds: number } {
    const now = Math.floor(Date.now() / 1000);
    const payload = {
        typ: 'qr',
        sid: sessionId,
        iat: now,
        exp: now + QR_TOKEN_TTL_SECONDS,
        jti: crypto.randomBytes(8).toString('hex'),
    };
    return {
        token: signPayload(payload),
        expiresInSeconds: QR_TOKEN_TTL_SECONDS,
    };
}

export function createQrGrantToken(params: {
    studentId: string;
    sessionId: string;
    qrJti: string;
}): { token: string; expiresInSeconds: number } {
    const now = Math.floor(Date.now() / 1000);
    const payload = {
        typ: 'qr_grant',
        studentId: params.studentId.trim().toUpperCase(),
        sid: params.sessionId.trim(),
        qrJti: params.qrJti,
        iat: now,
        exp: now + QR_GRANT_TTL_SECONDS,
        jti: crypto.randomBytes(12).toString('hex'),
    };
    return {
        token: signPayload(payload),
        expiresInSeconds: QR_GRANT_TTL_SECONDS,
    };
}

export function verifyQrGrantToken(
    token: string,
    expectedStudentId: string,
    expectedSessionId?: string
): {
    valid: true;
    payload: { sid: string; studentId: string; qrJti: string; exp: number; jti: string };
} | { valid: false; reason: string } {
    const payload = verifySignedToken(token);
    if (!payload || payload.typ !== 'qr_grant' || typeof payload.sid !== 'string') {
        return { valid: false, reason: 'Invalid QR verification grant.' };
    }
    if (String(payload.studentId || '').trim().toUpperCase() !== expectedStudentId.trim().toUpperCase()) {
        return { valid: false, reason: 'QR verification belongs to a different student.' };
    }
    if (expectedSessionId && payload.sid !== expectedSessionId) {
        return { valid: false, reason: 'QR verification does not match this session.' };
    }
    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || now > payload.exp) {
        return { valid: false, reason: 'QR check-in window expired. Please scan the live QR code on screen.' };
    }
    if (!payload.jti) {
        return { valid: false, reason: 'Malformed QR verification grant.' };
    }
    return {
        valid: true,
        payload: {
            sid: payload.sid,
            studentId: String(payload.studentId),
            qrJti: typeof payload.qrJti === 'string' ? payload.qrJti : '',
            exp: payload.exp,
            jti: String(payload.jti),
        },
    };
}

export function createStudentBackendAuthToken(studentId: string, fullName: string): string {
    const now = Math.floor(Date.now() / 1000);
    const payload = {
        typ: 'student_auth',
        studentId,
        fullName,
        iat: now,
        exp: now + STUDENT_AUTH_TTL_SECONDS,
        jti: crypto.randomBytes(8).toString('hex'),
    };
    return signPayload(payload);
}
