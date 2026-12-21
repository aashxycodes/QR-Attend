const express = require('express');
const router = express.Router();
const attendanceController = require('../controllers/attendanceController');
const {
    attendanceRateLimiter,
    requireAuthenticatedStudent,
    validateAttendanceData,
} = require('../middleware/security');

router.post('/mark',
    attendanceRateLimiter,
    requireAuthenticatedStudent,
    validateAttendanceData,
    attendanceController.markAttendance
);

module.exports = router;
