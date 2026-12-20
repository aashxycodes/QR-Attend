const supabase = require('../config/supabaseClient');
const { v4: uuidv4 } = require('uuid');
const {
    verifyQrToken,
    createChallengeToken,
    verifyChallengeToken,
    verifyProjectorPin,
    verifyBiometricProofToken,
    hashDeviceId,
} = require('../utils/qrSecurity');

const usedTokens = new Map(); // jti -> expSeconds
const sessionDeviceRegistry = new Map(); // sessionId -> Set<deviceHash>
let warnedMissingExtraColumns = false;

function pruneExpiredTokens() {
    const now = Math.floor(Date.now() / 1000);
    for (const [jti, exp] of usedTokens.entries()) {
        if (now > exp) usedTokens.delete(jti);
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

// Step 1 (optional challenge flow): Exchange live QR token for a device-bound challenge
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

// Authenticated Student Attendance Marking (never trusts req.body.studentId)
exports.markAttendance = async (req, res) => {
    try {
        pruneExpiredTokens();

        // Always read authenticated student identity from verified server token
        const studentId = req.authStudent.studentId;
        const studentName = req.authStudent.fullName;

        const { qrToken, challengeToken, biometricProofToken, pin, deviceId } = req.body;
        let resolvedSessionId = req.body.sessionId ? String(req.body.sessionId).trim() : '';
        const ipAddress = req.ip || req.headers['x-forwarded-for'] || req.connection?.remoteAddress || 'unknown';
        const deviceHash = hashDeviceId(deviceId);

        console.log(`[ATTENDANCE ATTEMPT] IP: ${ipAddress} | AuthStudent: ${studentId}`);

        // Verify either direct live QR token (from Student Portal scanner) or challengeToken + PIN
        let consumedJti = null;
        let consumedExp = null;

        if (qrToken) {
            const qrCheck = verifyQrToken(qrToken, resolvedSessionId || undefined);
            if (!qrCheck.valid) {
                return res.status(403).json({
                    status: 'error',
                    message: qrCheck.reason,
                });
            }
            resolvedSessionId = qrCheck.payload.sid;
            consumedJti = `qr:${qrCheck.payload.jti}`;
            consumedExp = qrCheck.payload.exp;

            // Optional PIN check if PIN was provided alongside QR token
            if (pin && !verifyProjectorPin(resolvedSessionId, pin)) {
                return res.status(403).json({
                    status: 'error',
                    message: 'Invalid or expired classroom PIN.',
                });
            }
        } else {
            if (!resolvedSessionId) {
                return res.status(400).json({
                    status: 'error',
                    message: 'Session ID is required.',
                });
            }
            const challengeCheck = verifyChallengeToken(challengeToken, resolvedSessionId, deviceHash);
            if (!challengeCheck.valid) {
                return res.status(403).json({
                    status: 'error',
                    message: challengeCheck.reason,
                });
            }
            if (usedTokens.has(`ch:${challengeCheck.payload.jti}`)) {
                return res.status(409).json({
                    status: 'error',
                    message: 'This check-in token has already been used. Please re-scan the QR code.',
                });
            }
            if (!verifyProjectorPin(resolvedSessionId, pin)) {
                return res.status(403).json({
                    status: 'error',
                    message: 'Invalid or expired classroom PIN. Enter the current 4-digit code shown on screen.',
                });
            }
            consumedJti = `ch:${challengeCheck.payload.jti}`;
            consumedExp = challengeCheck.payload.exp;
        }

        // Verify student exists in central registry
        const { data: registeredStudent, error: regError } = await supabase
            .from('students_registry')
            .select('student_id, full_name, class_name, division, department, course')
            .ilike('student_id', studentId)
            .maybeSingle();

        if (regError || !registeredStudent) {
            return res.status(403).json({
                status: 'error',
                message: 'Your Student ID is not active in the central student registry.',
            });
        }

        // Verify session exists, is active, and is not expired
        const sessionResult = await fetchActiveSession(resolvedSessionId);
        if (sessionResult.errorStatus) {
            return res.status(sessionResult.errorStatus).json({
                status: 'error',
                message: sessionResult.errorMessage,
            });
        }
        const activeSession = sessionResult.session;

        // Enforce WebAuthn biometric passkey proof bound to student_accounts
        const { data: studentAccount, error: acctError } = await supabase
            .from('student_accounts')
            .select('passkey_credential_id')
            .ilike('student_id', studentId)
            .maybeSingle();

        if (acctError && isMissingColumnError(acctError)) {
            if (process.env.REQUIRE_BIOMETRIC_PASSKEY !== 'false') {
                return res.status(500).json({
                    status: 'error',
                    message: 'Passkey columns are missing in student_accounts. Run the SQL migration in Supabase_Instructions_Frontend.md.',
                });
            }
        } else {
            const registeredCredentialId = studentAccount?.passkey_credential_id || null;
            const requireBiometric =
                process.env.REQUIRE_BIOMETRIC_PASSKEY !== 'false' || Boolean(registeredCredentialId);

            if (requireBiometric) {
                if (!registeredCredentialId) {
                    return res.status(403).json({
                        status: 'error',
                        message: 'Biometric passkey not registered. Register your device passkey in the Student Portal first.',
                    });
                }
                if (!biometricProofToken) {
                    return res.status(403).json({
                        status: 'error',
                        message: 'Biometric fingerprint / Face ID verification is required to mark attendance.',
                    });
                }
                const bioCheck = verifyBiometricProofToken(biometricProofToken, studentId, resolvedSessionId);
                if (!bioCheck.valid) {
                    return res.status(403).json({
                        status: 'error',
                        message: bioCheck.reason,
                    });
                }
                if (bioCheck.credentialId !== registeredCredentialId) {
                    return res.status(403).json({
                        status: 'error',
                        message: 'Biometric proof does not match your registered device passkey.',
                    });
                }
                if (usedTokens.has(`bio:${bioCheck.jti}`)) {
                    return res.status(409).json({
                        status: 'error',
                        message: 'This biometric verification has already been used. Please scan again.',
                    });
                }
                req._consumedBioJti = `bio:${bioCheck.jti}`;
                req._consumedBioExp = bioCheck.exp;
            }
        }

        // Enforce target Class / Division / Department / Course if specified on the session
        if (registeredStudent) {
            const mismatch = (target, actual) => {
                const t = String(target || '').trim().toLowerCase();
                if (!t || t === 'all') return false;
                return String(actual || '').trim().toLowerCase() !== t;
            };
            if (
                mismatch(activeSession.target_class, registeredStudent.class_name) ||
                mismatch(activeSession.target_division, registeredStudent.division) ||
                mismatch(activeSession.target_department, registeredStudent.department) ||
                mismatch(activeSession.target_course, registeredStudent.course)
            ) {
                const scopeParts = [
                    activeSession.target_course,
                    activeSession.target_department,
                    activeSession.target_class,
                    activeSession.target_division ? `Div ${activeSession.target_division}` : '',
                ].filter(Boolean);
                return res.status(403).json({
                    status: 'error',
                    message: `This session is restricted to ${scopeParts.join(' / ')}.`,
                });
            }
        }

        // Enforce one check-in per student per session
        const { data: existingStudent } = await supabase
            .from('attendees')
            .select('id')
            .ilike('student_id', studentId)
            .eq('session_id', resolvedSessionId)
            .maybeSingle();

        if (existingStudent) {
            return res.status(409).json({
                status: 'error',
                message: 'You have already marked attendance for this session.',
            });
        }

        // Enforce one check-in per device per session
        if (getSessionDeviceSet(resolvedSessionId).has(deviceHash)) {
            return res.status(409).json({
                status: 'error',
                message: 'Attendance has already been marked from this device for this session.',
            });
        }

        const { data: existingDevice, error: devError } = await supabase
            .from('attendees')
            .select('id')
            .eq('session_id', resolvedSessionId)
            .eq('device_hash', deviceHash)
            .maybeSingle();

        if (!devError && existingDevice) {
            getSessionDeviceSet(resolvedSessionId).add(deviceHash);
            return res.status(409).json({
                status: 'error',
                message: 'Attendance has already been marked from this device for this session.',
            });
        }

        const resolvedSubject = (activeSession.subject || activeSession.title || '').trim();
        const baseRecord = {
            id: uuidv4(),
            student_id: studentId,
            student_name: registeredStudent?.full_name || studentName,
            session_id: resolvedSessionId,
        };

        let insertResult = await supabase
            .from('attendees')
            .insert([{
                ...baseRecord,
                status: 'present',
                subject: resolvedSubject,
                device_hash: deviceHash,
                ip_address: String(ipAddress),
            }])
            .select();

        if (insertResult.error && isMissingColumnError(insertResult.error)) {
            if (!warnedMissingExtraColumns) {
                console.warn('Note: Some optional columns on attendees are not present in Supabase; falling back to base columns.');
                warnedMissingExtraColumns = true;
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

        if (consumedJti && consumedExp && consumedJti.startsWith('ch:')) {
            usedTokens.set(consumedJti, consumedExp);
        }
        if (req._consumedBioJti && req._consumedBioExp) {
            usedTokens.set(req._consumedBioJti, req._consumedBioExp);
        }
        getSessionDeviceSet(resolvedSessionId).add(deviceHash);

        return res.status(201).json({
            status: 'success',
            message: 'Attendance marked as Present!',
            data: {
                studentId: attendanceRecord[0].student_id,
                studentName: attendanceRecord[0].student_name,
                sessionId: attendanceRecord[0].session_id,
                sessionTitle: activeSession.title,
                subject: resolvedSubject,
                markedAt: attendanceRecord[0].marked_at,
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
