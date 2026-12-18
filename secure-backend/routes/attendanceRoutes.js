const express = require('express');
const router = express.Router();
const attendanceController = require('../controllers/attendanceController');
const {
    attendanceRateLimiter,
    validateChallengeData,
    validateAttendanceData,
} = require('../middleware/security');

// Exchange a live rotating QR token for a short-lived, device-bound check-in challenge
router.post('/challenge',
    attendanceRateLimiter,
    validateChallengeData,
    attendanceController.createChallenge
);

// Mark attendance using the device-bound challenge token + live rotating classroom PIN
router.post('/mark',
    attendanceRateLimiter,
    validateAttendanceData,
    attendanceController.markAttendance
);

module.exports = router;
