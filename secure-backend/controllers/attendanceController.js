const supabase = require('../config/supabaseClient');
const { v4: uuidv4 } = require('uuid');
const {
    verifyQrToken,
    createChallengeToken,
    verifyChallengeToken,
    verifyProjectorPin,
    hashDeviceId,
} = require('../utils/qrSecurity');

// In-memory replay & per-device-per-session guards (backed by Supabase device_hash when column exists)
const usedChallenges = new Map(); // jti -> expSeconds
const sessionDeviceRegistry = new Map(); // sessionId -> Set<deviceHash>
let warnedMissingDeviceColumn = false;

function pruneExpiredChallenges() {
    const now = Math.floor(Date.now() / 1000);
    for (const [jti, exp] of usedChallenges.entries()) {
        if (now > exp) usedChallenges.delete(jti);
    }
}

function getSessionDeviceSet(sessionId) {
    let set = sessionDeviceRegistry.get(sessionId);
    if (!set) {
        set = new Set();
        sessionDeviceRegistry.set(sessionId, set);
    }
    return set;
}

function isMissingColumnError(error) {
    if (!error) return false;
    return error.code === '42703' || error.code === 'PGRST204' ||
        (typeof error.message === 'string' && error.message.toLowerCase().includes('column'));
}

async function fetchActiveSession(sessionId) {
    const { data: activeSession, error } = await supabase
        .from('sessions_dashboard')
        .select('*')
        .eq('id', sessionId)
        .single();

    if (error || !activeSession) {
        return { errorStatus: 404, errorMessage: 'Invalid Session ID. This session does not exist.' };
    }

    if (activeSession.status !== 'active') {
        return { errorStatus: 403, errorMessage: 'This session is closed and no longer accepting attendance.' };
    }

    if (activeSession.expires_at && new Date() > new Date(activeSession.expires_at)) {
        return { errorStatus: 403, errorMessage: 'Session expired. Attendance is closed.' };
    }

    return { session: activeSession };
}

// Step 1: Exchange live QR token for a device-bound check-in challenge
exports.createChallenge = async (req, res) => {
    try {
        const { sessionId, qrToken, deviceId } = req.body;

        const qrCheck = verifyQrToken(qrToken, sessionId);
        if (!qrCheck.valid) {
            return res.status(403).json({
                status: 'error',
                message: qrCheck.reason,
            });
        }

        const sessionResult = await fetchActiveSession(sessionId);
        if (sessionResult.errorStatus) {
            return res.status(sessionResult.errorStatus).json({
                status: 'error',
                message: sessionResult.errorMessage,
            });
        }

        const deviceHash = hashDeviceId(deviceId);

        // Reject early if this device already checked in for this session
        if (getSessionDeviceSet(sessionId).has(deviceHash)) {
            return res.status(409).json({
                status: 'error',
                message: 'Attendance has already been marked from this device for this session.',
            });
        }

        const { data: existingDevice, error: devLookupError } = await supabase
            .from('attendees')
            .select('id')
            .eq('session_id', sessionId)
            .eq('device_hash', deviceHash)
            .maybeSingle();

        if (!devLookupError && existingDevice) {
            getSessionDeviceSet(sessionId).add(deviceHash);
            return res.status(409).json({
                status: 'error',
                message: 'Attendance has already been marked from this device for this session.',
            });
        }

        const challenge = createChallengeToken(sessionId, deviceHash);
        return res.status(200).json({
            status: 'success',
            challengeToken: challenge.challengeToken,
            expiresInSeconds: challenge.ttlSeconds,
        });
    } catch (error) {
        console.error(`[CHALLENGE ERROR] ${error.message}`);
        if (error.code === 'MISSING_SIGNING_SECRET') {
            return res.status(500).json({
                status: 'error',
                message: 'Backend QR_SIGNING_SECRET is not configured on the server.',
            });
        }
        return res.status(500).json({
            status: 'error',
            message: 'Server error while verifying QR code.',
        });
    }
};

// Step 2: Mark attendance with challenge token + live rotating projector PIN + device lock
exports.markAttendance = async (req, res) => {
    try {
        pruneExpiredChallenges();

        const { studentId, studentName, sessionId, pin, deviceId, challengeToken } = req.body;
        const ipAddress = req.ip || req.headers['x-forwarded-for'] || req.connection?.remoteAddress || 'unknown';
        const deviceHash = hashDeviceId(deviceId);

        console.log(`[ATTENDANCE ATTEMPT] IP: ${ipAddress} | Student: ${studentId} | Session: ${sessionId}`);

        // 1. Verify challenge token & device binding
        const challengeCheck = verifyChallengeToken(challengeToken, sessionId, deviceHash);
        if (!challengeCheck.valid) {
            return res.status(403).json({
                status: 'error',
                message: challengeCheck.reason,
            });
        }

        if (usedChallenges.has(challengeCheck.payload.jti)) {
            return res.status(409).json({
                status: 'error',
                message: 'This check-in token has already been used. Please re-scan the QR code.',
            });
        }

        // 2. Verify live rotating 4-digit projector PIN
        if (!verifyProjectorPin(sessionId, pin)) {
            return res.status(403).json({
                status: 'error',
                message: 'Invalid or expired classroom PIN. Enter the current 4-digit code shown on screen.',
            });
        }

        // 3. Verify session exists, is active, and is not expired
        const sessionResult = await fetchActiveSession(sessionId);
        if (sessionResult.errorStatus) {
            return res.status(sessionResult.errorStatus).json({
                status: 'error',
                message: sessionResult.errorMessage,
            });
        }

        // 4. Enforce one check-in per device per session
        if (getSessionDeviceSet(sessionId).has(deviceHash)) {
            return res.status(409).json({
                status: 'error',
                message: 'Attendance has already been marked from this device for this session.',
            });
        }

        const { data: existingDevice, error: devError } = await supabase
            .from('attendees')
            .select('id')
            .eq('session_id', sessionId)
            .eq('device_hash', deviceHash)
            .maybeSingle();

        if (!devError && existingDevice) {
            getSessionDeviceSet(sessionId).add(deviceHash);
            return res.status(409).json({
                status: 'error',
                message: 'Attendance has already been marked from this device for this session.',
            });
        }

        // 5. Enforce one check-in per Student ID per session
        const { data: existingStudent } = await supabase
            .from('attendees')
            .select('id')
            .eq('student_id', studentId)
            .eq('session_id', sessionId)
            .maybeSingle();

        if (existingStudent) {
            return res.status(409).json({
                status: 'error',
                message: 'Attendance already marked for this Student ID.',
            });
        }

        // 6. Store in Supabase (include device_hash & ip_address if columns exist, fallback cleanly if not migrated yet)
        const baseRecord = {
            id: uuidv4(),
            student_id: studentId,
            student_name: studentName,
            session_id: sessionId,
        };

        let insertResult = await supabase
            .from('attendees')
            .insert([{
                ...baseRecord,
                device_hash: deviceHash,
                ip_address: String(ipAddress),
            }])
            .select();

        if (insertResult.error && isMissingColumnError(insertResult.error)) {
            if (!warnedMissingDeviceColumn) {
                console.warn('Note: attendees.device_hash/ip_address columns not present in Supabase; falling back to base columns + in-memory device guard.');
                warnedMissingDeviceColumn = true;
            }
            insertResult = await supabase
                .from('attendees')
                .insert([baseRecord])
                .select();
        }

        if (insertResult.error) {
            console.error('Insert error attendance:', insertResult.error);
            throw insertResult.error;
        }

        const attendanceRecord = insertResult.data;

        // Mark challenge & device as consumed
        usedChallenges.set(challengeCheck.payload.jti, challengeCheck.payload.exp);
        getSessionDeviceSet(sessionId).add(deviceHash);

        return res.status(201).json({
            status: 'success',
            message: 'Attendance securely logged!',
            data: {
                studentId: attendanceRecord[0].student_id,
                sessionId: attendanceRecord[0].session_id,
            }
        });
    } catch (error) {
        console.error(`[ATTENDANCE ERROR] ${error.message}`);
        if (error.code === 'MISSING_SIGNING_SECRET') {
            return res.status(500).json({
                status: 'error',
                message: 'Backend QR_SIGNING_SECRET is not configured on the server.',
            });
        }
        if (error.code === '23505') {
            return res.status(409).json({
                status: 'error',
                message: 'Attendance already marked for this Student ID or device.',
            });
        }

        return res.status(500).json({
            status: 'error',
            message: 'Server error while processing attendance.',
        });
    }
};
