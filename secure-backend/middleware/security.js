const rateLimit = require('express-rate-limit');
const { validationResult, body } = require('express-validator');

// Rate limiter tuned for classrooms behind shared NAT Wi-Fi while still blocking automated spam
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

// General API rate limiter
const apiRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 200,
    message: {
        status: 'error',
        message: 'Too many requests overall, please slow down.'
    }
});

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
    body('studentId').isString().trim().notEmpty().withMessage('Valid Student ID is required').escape(),
    body('studentName').isString().trim().notEmpty().withMessage('Valid Student Name is required').escape(),
    body('sessionId').isString().trim().notEmpty().withMessage('Valid Session ID is required'),
    body('pin').isString().trim().matches(/^\d{4}$/).withMessage('Valid 4-digit classroom PIN is required'),
    body('deviceId').isString().trim().isLength({ min: 8, max: 128 }).withMessage('Valid Device ID is required'),
    body('challengeToken').isString().trim().notEmpty().withMessage('Check-in challenge token is required'),

    (req, res, next) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({
                status: 'error',
                message: errors.array()[0]?.msg || 'Invalid input data. Backend validation failed.',
                errors: errors.array()
            });
        }
        next();
    }
];

module.exports = {
    attendanceRateLimiter,
    apiRateLimiter,
    validateChallengeData,
    validateAttendanceData
};
