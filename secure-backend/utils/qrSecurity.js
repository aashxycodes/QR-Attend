const crypto = require('crypto');

const QR_TOKEN_TTL_SECONDS = 30;
const CHALLENGE_TOKEN_TTL_SECONDS = 120;
const PIN_STEP_SECONDS = 20;

let warnedMissingSecret = false;

function getSigningSecret() {
    const raw = process.env.QR_SIGNING_SECRET || process.env.JWT_SECRET;
    const secret = typeof raw === 'string' ? raw.trim() : '';
    if (secret) return secret;

    if (process.env.NODE_ENV === 'production') {
        const err = new Error('QR_SIGNING_SECRET (or JWT_SECRET) environment variable must be set in production.');
        err.code = 'MISSING_SIGNING_SECRET';
        throw err;
    }

    if (!warnedMissingSecret) {
        console.warn('Warning: QR_SIGNING_SECRET not set. Using insecure development fallback.');
        warnedMissingSecret = true;
    }
    return 'attendx-dev-qr-secret';
}

function signPayload(payloadObj) {
    const secret = getSigningSecret();
    const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
    const signature = crypto
        .createHmac('sha256', secret)
        .update(payloadB64)
        .digest('base64url');
    return `${payloadB64}.${signature}`;
}

function verifySignedToken(token) {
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
        const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
        return payload;
    } catch {
        return null;
    }
}

function verifyStudentAuthToken(authHeader) {
    if (!authHeader || typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
        return { valid: false, reason: 'Student authentication required.' };
    }
    const token = authHeader.slice(7).trim();
    const payload = verifySignedToken(token);
    if (!payload || payload.typ !== 'student_auth' || !payload.studentId || !payload.fullName) {
        return { valid: false, reason: 'Invalid student session token. Please sign in again.' };
    }
    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || now > payload.exp) {
        return { valid: false, reason: 'Student session token expired. Refresh and try again.' };
    }
    return {
        valid: true,
        student: {
            studentId: String(payload.studentId).trim().toUpperCase(),
            fullName: String(payload.fullName).trim(),
        },
    };
}

function verifyQrToken(token, expectedSessionId) {
    const payload = verifySignedToken(token);
    if (!payload || payload.typ !== 'qr') {
        return { valid: false, reason: 'Invalid QR token.' };
    }
    if (expectedSessionId && payload.sid !== expectedSessionId) {
        return { valid: false, reason: 'QR token does not match this session.' };
    }
    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || now > payload.exp) {
        return { valid: false, reason: 'QR code expired. Please scan the live QR code on screen.' };
    }
    return { valid: true, payload };
}

function createChallengeToken(sessionId, deviceHash) {
    const now = Math.floor(Date.now() / 1000);
    const payload = {
        typ: 'challenge',
        sid: sessionId,
        dev: deviceHash,
        iat: now,
        exp: now + CHALLENGE_TOKEN_TTL_SECONDS,
        jti: crypto.randomBytes(12).toString('hex'),
    };
    return {
        challengeToken: signPayload(payload),
        expiresAt: payload.exp,
        ttlSeconds: CHALLENGE_TOKEN_TTL_SECONDS,
    };
}

function verifyChallengeToken(token, expectedSessionId, expectedDeviceHash) {
    const payload = verifySignedToken(token);
    if (!payload || payload.typ !== 'challenge') {
        return { valid: false, reason: 'Invalid check-in challenge. Please re-scan the QR code.' };
    }
    if (payload.sid !== expectedSessionId || payload.dev !== expectedDeviceHash) {
        return { valid: false, reason: 'Check-in challenge is bound to a different device or session.' };
    }
    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || now > payload.exp) {
        return { valid: false, reason: 'Check-in window expired. Please scan the QR code again.' };
    }
    return { valid: true, payload };
}

function computePinForStep(sessionId, step) {
    const secret = getSigningSecret();
    const digest = crypto
        .createHmac('sha256', secret)
        .update(`pin:${sessionId}:${step}`)
        .digest();
    const num = digest.readUInt32BE(0) % 10000;
    return String(num).padStart(4, '0');
}

function verifyProjectorPin(sessionId, providedPin) {
    if (typeof providedPin !== 'string') return false;
    const normalized = providedPin.trim();
    if (!/^\d{4}$/.test(normalized)) return false;

    const currentStep = Math.floor(Date.now() / 1000 / PIN_STEP_SECONDS);
    const validPins = [
        computePinForStep(sessionId, currentStep),
        computePinForStep(sessionId, currentStep - 1),
    ];

    return validPins.some((expected) =>
        crypto.timingSafeEqual(Buffer.from(normalized, 'utf8'), Buffer.from(expected, 'utf8'))
    );
}

function verifyBiometricProofToken(token, expectedStudentId, expectedSessionId) {
    const payload = verifySignedToken(token);
    if (!payload || payload.typ !== 'biometric_proof') {
        return { valid: false, reason: 'Invalid biometric verification proof.' };
    }
    if (String(payload.studentId || '').trim().toUpperCase() !== String(expectedStudentId).trim().toUpperCase()) {
        return { valid: false, reason: 'Biometric proof belongs to a different student.' };
    }
    if (String(payload.sessionId || '').trim() !== String(expectedSessionId).trim()) {
        return { valid: false, reason: 'Biometric proof does not match this attendance session.' };
    }
    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || now > payload.exp) {
        return { valid: false, reason: 'Biometric verification expired. Please verify again.' };
    }
    if (!payload.credentialId || !payload.jti) {
        return { valid: false, reason: 'Malformed biometric proof.' };
    }
    return {
        valid: true,
        credentialId: String(payload.credentialId),
        jti: String(payload.jti),
        exp: payload.exp,
    };
}

function hashDeviceId(deviceId) {
    return crypto.createHash('sha256').update(String(deviceId)).digest('hex');
}

module.exports = {
    QR_TOKEN_TTL_SECONDS,
    CHALLENGE_TOKEN_TTL_SECONDS,
    PIN_STEP_SECONDS,
    verifyStudentAuthToken,
    verifyQrToken,
    createChallengeToken,
    verifyChallengeToken,
    verifyProjectorPin,
    verifyBiometricProofToken,
    hashDeviceId,
};
