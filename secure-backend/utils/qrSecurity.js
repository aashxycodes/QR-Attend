const crypto = require('crypto');

const QR_TOKEN_TTL_SECONDS = 35;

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

function verifyBiometricProofToken(token, expectedStudentId, expectedSessionId) {
    const payload = verifySignedToken(token);
    if (!payload || (payload.typ !== 'face_proof' && payload.typ !== 'biometric_proof')) {
        return { valid: false, reason: 'Invalid facial verification proof.' };
    }
    if (String(payload.studentId || '').trim().toUpperCase() !== String(expectedStudentId).trim().toUpperCase()) {
        return { valid: false, reason: 'Facial proof belongs to a different student.' };
    }
    if (String(payload.sessionId || '').trim() !== String(expectedSessionId).trim()) {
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

function verifyQrGrantToken(token, expectedStudentId, expectedSessionId) {
    const payload = verifySignedToken(token);
    if (!payload || payload.typ !== 'qr_grant' || typeof payload.sid !== 'string') {
        return { valid: false, reason: 'Invalid QR verification grant.' };
    }
    if (String(payload.studentId || '').trim().toUpperCase() !== String(expectedStudentId || '').trim().toUpperCase()) {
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
    return { valid: true, payload };
}

function getInstitutionTimezone() {
    return (process.env.INSTITUTION_TIMEZONE || process.env.NEXT_PUBLIC_INSTITUTION_TIMEZONE || 'Asia/Kolkata').trim();
}

function institutionDateTimeToUtcDate(dateStr, timeStr) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || '')) || !/^\d{1,2}:\d{2}/.test(String(timeStr || ''))) {
        return null;
    }
    const [y, m, d] = dateStr.split('-').map(Number);
    const [hh, mm] = String(timeStr).split(':').map(Number);
    const tz = getInstitutionTimezone();
    const targetWallUtc = Date.UTC(y, m - 1, d, hh, mm, 0);
    let guess = targetWallUtc;
    const fmt = new Intl.DateTimeFormat('en-CA', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
    });
    for (let i = 0; i < 3; i++) {
        const parts = Object.fromEntries(fmt.formatToParts(new Date(guess)).map((p) => [p.type, p.value]));
        const renderedHour = parts.hour === '24' ? 0 : Number(parts.hour);
        const wallUtc = Date.UTC(
            Number(parts.year),
            Number(parts.month) - 1,
            Number(parts.day),
            renderedHour,
            Number(parts.minute),
            Number(parts.second)
        );
        const diff = targetWallUtc - wallUtc;
        if (diff === 0) break;
        guess += diff;
    }
    return new Date(guess);
}

function hashDeviceId(deviceId) {
    return crypto.createHash('sha256').update(String(deviceId)).digest('hex');
}

module.exports = {
    QR_TOKEN_TTL_SECONDS,
    verifyStudentAuthToken,
    verifyQrToken,
    verifyQrGrantToken,
    verifyBiometricProofToken,
    institutionDateTimeToUtcDate,
    hashDeviceId,
};
