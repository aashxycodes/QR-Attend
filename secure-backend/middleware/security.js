const rateLimit = require('express-rate-limit');
const { validationResult, body } = require('express-validator');
const { verifyStudentAuthToken } = require('../utils/qrSecurity');

const attendanceRateLimiter = rateLimit({
    windowMs: 5 * 60 * 1000,
    max: 60,
    message: {
        status: 'error',
        message: 'Too many attendance requests from this network, please try again shortly.'
    },
    standardHeaders: true,
    legacyHeaders: false,
});

const apiRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 200,
    message: {
        status: 'error',
        message: 'Too many requests overall, please slow down.'
    }
});

// Enforce authenticated student identity from signed Authorization header (never trust req.body.studentId)
function requireAuthenticatedStudent(req, res, next) {
    try {
        const result = verifyStudentAuthToken(req.headers.authorization);
        if (!result.valid) {
            return res.status(401).json({
                status: 'error',
                message: result.reason,
            });
        }
        req.authStudent = result.student;
        next();
    } catch (error) {
        if (error.code === 'MISSING_SIGNING_SECRET') {
            return res.status(500).json({
                status: 'error',
                message: 'Backend QR_SIGNING_SECRET is not configured on the server.',
            });
        }
        return res.status(401).json({
            status: 'error',
            message: 'Student authentication failed.',
        });
    }
}

const validateChallengeData = [
    body('sessionId').isString().trim().notEmpty().withMessage('Valid Session ID is required'),
    body('qrToken').isString().trim().notEmpty().withMessage('Live QR token is required'),
    body('deviceId').isString().trim().isLength({ min: 8, max: 128 }).withMessage('Valid Device ID is required'),
    (req, res, next) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({
                status: 'error',
                message: 'Invalid check-in request. Please scan the live QR code again.',
                errors: errors.array()
            });
        }
        next();
    }
];

const validateAttendanceData = [
    body('sessionId').optional().isString().trim(),
    body('qrToken').optional().isString().trim(),
    body('challengeToken').optional().isString().trim(),
    body('biometricProofToken').optional().isString().trim(),
    body('pin').optional().isString().trim(),
    body('deviceId').isString().trim().isLength({ min: 8, max: 128 }).withMessage('Valid Device ID is required'),

    (req, res, next) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({
                status: 'error',
                message: errors.array()[0]?.msg || 'Invalid input data. Backend validation failed.',
                errors: errors.array()
            });
        }
        if (!req.body.qrToken && !req.body.challengeToken) {
            return res.status(400).json({
                status: 'error',
                message: 'A live QR token is required to mark attendance.',
            });
        }
        next();
    }
];

module.exports = {
    attendanceRateLimiter,
    apiRateLimiter,
    requireAuthenticatedStudent,
    validateChallengeData,
    validateAttendanceData
};
