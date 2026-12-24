import crypto from 'crypto';

export const FACE_DESCRIPTOR_LENGTH = 128;
export const FACE_MATCH_THRESHOLD = 0.38;
export const MIN_COSINE_SIMILARITY = 0.86;
export const DUPLICATE_FACE_THRESHOLD = 0.40;
export const DUPLICATE_MIN_COSINE_SIMILARITY = 0.88;
export const LIVENESS_CHALLENGE_TTL_SECONDS = 180;
export const MIN_LIVENESS_EAR_DELTA = 0.045;
export const MIN_LIVENESS_YAW_DELTA = 0.055;

const consumedLivenessChallenges = new Map<string, number>();

function pruneConsumedChallenges() {
    const now = Math.floor(Date.now() / 1000);
    consumedLivenessChallenges.forEach((exp, jti) => {
        if (now > exp) consumedLivenessChallenges.delete(jti);
    });
}

function getSigningSecret(): string {
    const raw = process.env.QR_SIGNING_SECRET || process.env.JWT_SECRET;
    const secret = typeof raw === 'string' ? raw.trim() : '';
    if (secret) return secret;

    if (process.env.NODE_ENV === 'production') {
        throw new Error('QR_SIGNING_SECRET (or JWT_SECRET) environment variable must be set in production.');
    }
    return 'attendx-dev-qr-secret';
}

function signPayload(payloadObj: Record<string, unknown>): string {
    const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
    const signature = crypto
        .createHmac('sha256', getSigningSecret())
        .update(payloadB64)
        .digest('base64url');
    return `${payloadB64}.${signature}`;
}

function verifySignedPayload(token: string): Record<string, unknown> | null {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payloadB64, providedSig] = parts;
    if (!payloadB64 || !providedSig) return null;

    const expectedSig = crypto
        .createHmac('sha256', getSigningSecret())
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

export interface LivenessTelemetry {
    frameCount: number;
    durationMs: number;
    earDelta: number;
    yawDelta: number;
}

export function createLivenessChallengeToken(params: {
    studentId: string;
    mode: 'register' | 'verify';
}): { challengeToken: string; expiresInSeconds: number } {
    const now = Math.floor(Date.now() / 1000);
    return {
        challengeToken: signPayload({
            typ: 'liveness_challenge',
            studentId: params.studentId.trim().toUpperCase(),
            mode: params.mode,
            iat: now,
            exp: now + LIVENESS_CHALLENGE_TTL_SECONDS,
            jti: crypto.randomBytes(12).toString('hex'),
        }),
        expiresInSeconds: LIVENESS_CHALLENGE_TTL_SECONDS,
    };
}

export function verifyLivenessChallengeAndTelemetry(params: {
    token: unknown;
    studentId: string;
    mode: 'register' | 'verify';
    telemetry: unknown;
    consume?: boolean;
}): { valid: true } | { valid: false; reason: string } {
    pruneConsumedChallenges();
    if (typeof params.token !== 'string' || !params.token.trim()) {
        return { valid: false, reason: 'Server liveness challenge token is required. Please retry the face scan.' };
    }
    const payload = verifySignedPayload(params.token.trim());
    if (!payload || payload.typ !== 'liveness_challenge') {
        return { valid: false, reason: 'Invalid liveness challenge token.' };
    }
    if (String(payload.studentId || '').trim().toUpperCase() !== params.studentId.trim().toUpperCase()) {
        return { valid: false, reason: 'Liveness challenge belongs to a different student.' };
    }
    if (payload.mode !== params.mode) {
        return { valid: false, reason: 'Liveness challenge mode mismatch.' };
    }
    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || now > payload.exp) {
        return { valid: false, reason: 'Liveness challenge expired. Please retry the face scan.' };
    }
    const jti = typeof payload.jti === 'string' ? payload.jti : '';
    if (!jti || consumedLivenessChallenges.has(jti)) {
        return { valid: false, reason: 'Liveness challenge has already been used. Please retry the face scan.' };
    }

    const t = params.telemetry as Partial<LivenessTelemetry> | null;
    if (
        !t ||
        typeof t !== 'object' ||
        typeof t.frameCount !== 'number' ||
        typeof t.durationMs !== 'number' ||
        typeof t.earDelta !== 'number' ||
        typeof t.yawDelta !== 'number' ||
        !Number.isFinite(t.frameCount) ||
        !Number.isFinite(t.durationMs) ||
        !Number.isFinite(t.earDelta) ||
        !Number.isFinite(t.yawDelta)
    ) {
        return { valid: false, reason: 'Valid facial liveness telemetry is required.' };
    }

    if (t.frameCount < 3 || t.durationMs < 400 || t.durationMs > LIVENESS_CHALLENGE_TTL_SECONDS * 1000) {
        return { valid: false, reason: 'Live face capture duration or frame count was insufficient.' };
    }

    if (t.earDelta < MIN_LIVENESS_EAR_DELTA || t.yawDelta < MIN_LIVENESS_YAW_DELTA) {
        return {
            valid: false,
            reason: 'Liveness check requires both an eye blink and slight head movement.',
        };
    }

    if (params.consume !== false) {
        consumedLivenessChallenges.set(jti, payload.exp);
    }
    return { valid: true };
}

export function validateFaceDescriptor(raw: unknown): number[] | null {
    if (!Array.isArray(raw) || raw.length !== FACE_DESCRIPTOR_LENGTH) {
        return null;
    }
    const vector: number[] = [];
    let normSq = 0;
    for (const val of raw) {
        if (typeof val !== 'number' || !Number.isFinite(val) || Math.abs(val) > 5) {
            return null;
        }
        vector.push(val);
        normSq += val * val;
    }
    if (Math.sqrt(normSq) < 0.1) {
        return null;
    }
    return vector;
}

export function euclideanDistance(a: number[], b: number[]): number {
    if (a.length !== b.length) {
        throw new Error('Face descriptor length mismatch.');
    }
    let sum = 0;
    for (let i = 0; i < a.length; i++) {
        const diff = a[i] - b[i];
        sum += diff * diff;
    }
    return Math.sqrt(sum);
}

export function cosineSimilarity(a: number[], b: number[]): number {
    if (a.length !== b.length) {
        throw new Error('Face descriptor length mismatch.');
    }
    let dot = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < a.length; i++) {
        dot += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
    }
    const denom = Math.sqrt(normA) * Math.sqrt(normB);
    return denom > 0 ? dot / denom : 0;
}

export function isDuplicateFaceMatch(candidateRaw: unknown, registeredRaw: unknown): boolean {
    const candidate = validateFaceDescriptor(candidateRaw);
    const registered = validateFaceDescriptor(registeredRaw);
    if (!candidate || !registered) {
        return false;
    }
    const distance = euclideanDistance(candidate, registered);
    const similarity = cosineSimilarity(candidate, registered);
    return distance < DUPLICATE_FACE_THRESHOLD && similarity >= DUPLICATE_MIN_COSINE_SIMILARITY;
}

export function distanceToConfidencePercent(distance: number): number {
    // ResNet-34 face embeddings: distance 0 -> 100%, 0.50 -> ~70%, >=1.0 -> 0%
    const pct = Math.max(0, Math.min(100, Math.round((1 - distance * 0.6) * 100)));
    return pct;
}

export function createFaceProofToken(params: {
    studentId: string;
    sessionId: string;
    distance: number;
}): string {
    const now = Math.floor(Date.now() / 1000);
    return signPayload({
        typ: 'face_proof',
        studentId: params.studentId.trim().toUpperCase(),
        sessionId: params.sessionId.trim(),
        distance: Number(params.distance.toFixed(4)),
        iat: now,
        exp: now + 90,
        jti: crypto.randomBytes(12).toString('hex'),
    });
}
