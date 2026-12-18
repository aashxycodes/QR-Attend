import crypto from 'crypto';

export const QR_TOKEN_TTL_SECONDS = 30;
export const PIN_STEP_SECONDS = 20;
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

export function getProjectorPinInfo(sessionId: string): { pin: string; pinRemainingSeconds: number } {
    const nowSec = Math.floor(Date.now() / 1000);
    const step = Math.floor(nowSec / PIN_STEP_SECONDS);
    const nextFlipSec = (step + 1) * PIN_STEP_SECONDS;
    const pinRemainingSeconds = Math.max(1, nextFlipSec - nowSec);

    const secret = getSigningSecret();
    const digest = crypto
        .createHmac('sha256', secret)
        .update(`pin:${sessionId}:${step}`)
        .digest();
    const num = digest.readUInt32BE(0) % 10000;
    const pin = String(num).padStart(4, '0');

    return { pin, pinRemainingSeconds };
}
