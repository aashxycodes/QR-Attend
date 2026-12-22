import crypto from 'crypto';

export const FACE_DESCRIPTOR_LENGTH = 128;
export const FACE_MATCH_THRESHOLD = 0.38;
export const MIN_COSINE_SIMILARITY = 0.86;
export const DUPLICATE_FACE_THRESHOLD = 0.40;
export const DUPLICATE_MIN_COSINE_SIMILARITY = 0.88;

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
