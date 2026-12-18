const express = require('express');
const router = express.Router();
const attendanceController = require('../controllers/attendanceController');
const {
    attendanceRateLimiter,
    requireAuthenticatedStudent,
    validateChallengeData,
    validateAttendanceData,
} = require('../middleware/security');

router.post('/challenge',
    attendanceRateLimiter,
    requireAuthenticatedStudent,
    validateChallengeData,
    attendanceController.createChallenge
);

router.post('/mark',
    attendanceRateLimiter,
    requireAuthenticatedStudent,
    validateAttendanceData,
    attendanceController.markAttendance
);

module.exports = router;
