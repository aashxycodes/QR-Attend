import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {
    TIMETABLE_CSV_TEMPLATE,
    validateTimetableCsv,
    resolveScheduleForDate,
    evaluateLectureAttendanceWindow,
    institutionDateTimeToUtcDate,
    type TimetableEntryLike,
    type TimetableOverrideLike,
} from '../src/lib/timetable';
import {
    createToken,
    verifyToken,
    hashPassword,
    verifyPassword,
    resolveEffectiveRole,
} from '../src/lib/authCore';
import {
    QR_GRANT_TTL_SECONDS,
    QR_ROTATE_INTERVAL_SECONDS,
    QR_TOKEN_TTL_SECONDS,
    createQrGrantToken,
    createQrToken,
    createStudentBackendAuthToken,
    hashDeviceId,
    verifyBiometricProofToken,
    verifyQrGrantToken,
    verifyQrToken,
} from '../src/lib/qrSecurity';
import { checkRateLimit } from '../src/lib/rateLimit';
import {
    FACE_MATCH_THRESHOLD,
    MIN_COSINE_SIMILARITY,
    DUPLICATE_FACE_THRESHOLD,
    DUPLICATE_MIN_COSINE_SIMILARITY,
    isDuplicateFaceMatch,
    validateFaceDescriptor,
    euclideanDistance,
    cosineSimilarity,
    distanceToConfidencePercent,
    createFaceProofToken,
    createLivenessChallengeToken,
    verifyLivenessChallengeAndTelemetry,
} from '../src/lib/faceAuth';
import {
    verifySameOriginRequest,
} from '../src/lib/csrf';
import {
    csvCell,
    toCsvRow,
} from '../src/lib/csv';
import {
    escapeHtml,
    isBrevoEmailConfigured,
    isValidEmailAddress,
    sendAbsenceAlertEmail,
} from '../src/lib/email';
import {
    computeStudentAttendanceFromData,
    computeTeacherHistoryFromData,
    type Attendee,
    type RegisteredStudent,
    type Session,
} from '../src/lib/db';

process.env.JWT_SECRET = 'test-jwt-secret-for-unit-tests-123456';
process.env.QR_SIGNING_SECRET = 'test-qr-secret-for-unit-tests-123456';

test('CSV template parses cleanly with zero errors', () => {
    const validClassDivs = new Set(['ty::a', 'ty::b']);
    const result = validateTimetableCsv(TIMETABLE_CSV_TEMPLATE, {
        mode: 'replace',
        validClassDivisions: validClassDivs,
    });

    assert.equal(result.headerError, null);
    assert.equal(result.invalidCount, 0);
    assert.equal(result.validRows.length, 3);
    assert.equal(result.validRows[0].day, 'Monday');
    assert.equal(result.validRows[0].subject, 'Web Design');
    assert.equal(result.validRows[0].startTime, '09:00');
});

test('CSV validation catches missing columns, invalid day/time, wrong class/division, duplicates, and overlaps', () => {
    // 1. Missing required column
    const missingCol = validateTimetableCsv('day,subject,class,division,startTime\nMonday,Math,TY,A,09:00', {
        mode: 'replace',
    });
    assert.ok(missingCol.headerError?.includes('endTime'));

    // 2. Row errors: invalid day, invalid time, wrong class/division, duplicate, overlap
    const badCsv = [
        'day,subject,class,division,startTime,endTime,room',
        'Monday,Web Design,TY,A,09:00,10:00,Room 101',
        'Monday,Web Design,TY,A,09:00,10:00,Room 101', // duplicate in file
        'Monday,Physics,TY,A,09:30,10:30,Room 102',    // overlap with 09:00-10:00
        'Funday,Chemistry,TY,A,11:00,10:00,Room 103',  // invalid day + end <= start
        'Tuesday,Biology,TY,Z,10:00,11:00,Room 104',   // wrong class/division
    ].join('\n');

    const res = validateTimetableCsv(badCsv, {
        mode: 'replace',
        validClassDivisions: new Set(['ty::a', 'ty::b']),
    });

    assert.equal(res.headerError, null);
    assert.equal(res.validRows.length, 1);
    assert.equal(res.invalidCount, 4);
    assert.equal(res.rows[1].isDuplicate, true);
    assert.equal(res.rows[2].isOverlap, true);
    assert.ok(res.rows[3].errors.some((e) => e.includes('Invalid day')));
    assert.ok(res.rows[3].errors.some((e) => e.includes('must be after startTime')));
    assert.ok(res.rows[4].errors.some((e) => e.includes('not found in student registry')));
});

test('Append mode detects duplicates and overlaps against existing timetable', () => {
    const existing: TimetableEntryLike[] = [
        {
            id: 'e1',
            day_of_week: 'Monday',
            subject: 'Web Design',
            class_name: 'TY',
            division: 'A',
            start_time: '09:00',
            end_time: '10:00',
            room: 'Room 101',
        },
    ];

    const csv = [
        'day,subject,class,division,startTime,endTime',
        'Monday,Web Design,TY,A,09:00,10:00',
        'Monday,OS,TY,B,09:30,10:30',
        'Monday,DBMS,TY,A,10:00,11:00',
    ].join('\n');

    const res = validateTimetableCsv(csv, {
        mode: 'append',
        existingEntries: existing,
    });

    assert.equal(res.validRows.length, 1);
    assert.equal(res.validRows[0].subject, 'DBMS');
    assert.equal(res.rows[0].isDuplicate, true);
    assert.equal(res.rows[1].isOverlap, true);
});

test('Weekly resolution sorts chronologically and applies date-wise overrides without mutating regular entries', () => {
    const entries: TimetableEntryLike[] = [
        {
            id: 'entry-2',
            day_of_week: 'Monday',
            subject: 'C Programming',
            class_name: 'TY',
            division: 'B',
            start_time: '11:00',
            end_time: '12:00',
            room: 'Room 102',
        },
        {
            id: 'entry-1',
            day_of_week: 'Monday',
            subject: 'Web Design',
            class_name: 'TY',
            division: 'A',
            start_time: '09:00',
            end_time: '10:00',
            room: 'Room 101',
        },
    ];

    const overrides: TimetableOverrideLike[] = [
        {
            id: 'ov-cancel',
            teacher_id: 't1',
            timetable_entry_id: 'entry-1',
            override_date: '2026-12-21', // Monday
            action: 'cancel',
            notes: 'Faculty meeting',
        },
        {
            id: 'ov-resched',
            teacher_id: 't1',
            timetable_entry_id: 'entry-2',
            override_date: '2026-12-21',
            action: 'reschedule',
            subject: 'C Programming',
            class_name: 'TY',
            division: 'B',
            start_time: '13:00',
            end_time: '14:00',
            room: 'Lab 3',
        },
        {
            id: 'ov-extra',
            teacher_id: 't1',
            timetable_entry_id: null,
            override_date: '2026-12-21',
            action: 'extra',
            subject: 'Project Lab',
            class_name: 'TY',
            division: 'A',
            start_time: '10:00',
            end_time: '11:00',
            room: 'Lab 1',
        },
    ];

    // Date with overrides (2026-12-21) in explicit Asia/Kolkata timezone
    const istNow = institutionDateTimeToUtcDate('2026-12-21', '10:30', 'Asia/Kolkata')!;
    const modifiedDay = resolveScheduleForDate({
        dateStr: '2026-12-21',
        entries,
        overrides,
        sessions: [],
        now: istNow,
        timeZone: 'Asia/Kolkata',
    });

    assert.equal(modifiedDay.length, 3);
    assert.equal(modifiedDay[0].subject, 'Web Design');
    assert.equal(modifiedDay[0].lectureStatus, 'cancelled');
    assert.equal(modifiedDay[0].attendanceWindow, 'cancelled');
    assert.equal(modifiedDay[1].subject, 'Project Lab');
    assert.equal(modifiedDay[1].isExtra, true);
    assert.equal(modifiedDay[1].lectureStatus, 'in_progress');
    assert.equal(modifiedDay[1].attendanceWindow, 'active_window');
    assert.equal(modifiedDay[2].subject, 'C Programming');
    assert.equal(modifiedDay[2].startTime, '13:00');
    assert.equal(modifiedDay[2].room, 'Lab 3');
    assert.equal(modifiedDay[2].isRescheduled, true);
    assert.equal(modifiedDay[2].lectureStatus, 'upcoming');
    assert.equal(modifiedDay[2].attendanceWindow, 'before_start');

    // Next Monday (2026-12-28) has untouched regular schedule
    const nextMonday = resolveScheduleForDate({
        dateStr: '2026-12-28',
        entries,
        overrides,
        sessions: [],
        now: istNow,
        timeZone: 'Asia/Kolkata',
    });

    assert.equal(nextMonday.length, 2);
    assert.equal(nextMonday[0].startTime, '09:00');
    assert.equal(nextMonday[0].isCancelled, false);
    assert.equal(nextMonday[1].startTime, '11:00');
    assert.equal(nextMonday[1].room, 'Room 102');
});

test('Auth JWT roles, password hashing, and cross-secret QR verification work end-to-end', async () => {
    const backendQrPath = path.resolve(process.cwd(), 'secure-backend/utils/qrSecurity.js');
    const backendQr = await import(backendQrPath) as {
        QR_TOKEN_TTL_SECONDS: number;
        verifyQrToken: (token: string, expectedSessionId?: string) => { valid: boolean; payload?: { sid: string } };
        verifyStudentAuthToken: (authHeader: string) => { valid: boolean; student?: { studentId: string; fullName: string } };
    };

    const pwHash = hashPassword('SecretPass123');
    assert.equal(verifyPassword('SecretPass123', pwHash), true);
    assert.equal(verifyPassword('WrongPass', pwHash), false);

    assert.equal(resolveEffectiveRole('teacher', 'TCH2026001'), 'teacher');
    assert.equal(resolveEffectiveRole('teacher', null), 'teacher'); // fail-closed: never promote missing teacherId to admin
    assert.equal(resolveEffectiveRole('admin', null), 'admin');

    const teacherToken = await createToken('u-teacher', 't@edu.org', 'Prof Maya', 'teacher', 'TCH2026001');
    const verifiedTeacher = await verifyToken(teacherToken);
    assert.equal(verifiedTeacher?.role, 'teacher');
    assert.equal(verifiedTeacher?.teacherId, 'TCH2026001');

    // QR token created by Next.js verifies cleanly in Express backend
    const { token: qrToken } = createQrToken('sess-123');
    const qrCheck = backendQr.verifyQrToken(qrToken, 'sess-123');
    assert.equal(qrCheck.valid, true);
    assert.equal(qrCheck.payload?.sid, 'sess-123');

    // Wrong session ID is rejected
    const wrongSessionCheck = backendQr.verifyQrToken(qrToken, 'sess-999');
    assert.equal(wrongSessionCheck.valid, false);

    // Tampered token is rejected
    const tampered = `${qrToken.slice(0, -3)}xxx`;
    assert.equal(backendQr.verifyQrToken(tampered, 'sess-123').valid, false);

    // Student backend auth token verifies cleanly
    const stuToken = createStudentBackendAuthToken('STU2026001', 'Aarav Sharma');
    const stuCheck = backendQr.verifyStudentAuthToken(`Bearer ${stuToken}`);
    assert.equal(stuCheck.valid, true);
    assert.equal(stuCheck.student?.studentId, 'STU2026001');

    // QR rotation uses 30s rotation interval and 35s backend TTL without 4-digit PIN
    assert.equal(QR_ROTATE_INTERVAL_SECONDS, 30);
    assert.equal(QR_TOKEN_TTL_SECONDS, 35);
    assert.equal(backendQr.QR_TOKEN_TTL_SECONDS, 35);

    // Built-in Next.js QR + face proof + device hash verification matches Express backend
    const nextQrCheck = verifyQrToken(qrToken, 'sess-123');
    assert.equal(nextQrCheck.valid, true);
    assert.equal(verifyQrToken(qrToken, 'sess-999').valid, false);
    assert.equal(hashDeviceId('device-12345').length, 64);

    // Pre-face QR scan grant preserves student & session binding across face scan duration
    assert.equal(QR_GRANT_TTL_SECONDS, 120);
    const { token: grantToken } = createQrGrantToken({
        studentId: 'STU2026001',
        sessionId: 'sess-123',
        qrJti: nextQrCheck.valid ? nextQrCheck.payload.jti : 'jti',
    });
    assert.equal(verifyQrGrantToken(grantToken, 'STU2026001', 'sess-123').valid, true);
    assert.equal(verifyQrGrantToken(grantToken, 'STU2026002', 'sess-123').valid, false);
    assert.equal(verifyQrGrantToken(grantToken, 'STU2026001', 'sess-999').valid, false);
    assert.equal(verifyQrGrantToken(`${grantToken.slice(0, -3)}xxx`, 'STU2026001', 'sess-123').valid, false);
});

test('Student attendance computation respects targeted class/division and closed sessions', () => {
    const student: RegisteredStudent = {
        id: 'reg-1',
        student_id: 'STU2026001',
        full_name: 'Aarav Sharma',
        class_name: 'TY',
        division: 'A',
        department: 'CS',
        course: 'BSc',
        created_at: '2026-01-01T00:00:00.000Z',
    };

    const sessions: Session[] = [
        {
            id: 's1',
            title: 'Web Design (TY A)',
            subject: 'Web Design',
            description: '',
            target_class: 'TY',
            target_division: 'A',
            creator_id: 't1',
            status: 'closed',
            expires_at: null,
            created_at: '2026-12-10T09:00:00.000Z',
        },
        {
            id: 's2',
            title: 'C Programming (TY B)',
            subject: 'C Programming',
            description: '',
            target_class: 'TY',
            target_division: 'B', // different division
            creator_id: 't1',
            status: 'closed',
            expires_at: null,
            created_at: '2026-12-10T10:00:00.000Z',
        },
        {
            id: 's3',
            title: 'DBMS (TY A)',
            subject: 'DBMS',
            description: '',
            target_class: 'TY',
            target_division: 'A',
            creator_id: 't1',
            status: 'active', // still active -> not auto-absent
            expires_at: null,
            created_at: '2026-12-10T11:00:00.000Z',
        },
    ];

    const overview = computeStudentAttendanceFromData(student, [
        {
            id: 'att-1',
            session_id: 's1',
            student_id: 'STU2026001',
            student_name: 'Aarav Sharma',
            status: 'present',
            subject: 'Web Design',
            marked_at: '2026-12-10T09:05:00.000Z',
        },
    ], sessions);

    assert.equal(overview.totalClasses, 1);
    assert.equal(overview.totalPresent, 1);
    assert.equal(overview.totalAbsent, 0);
    assert.equal(overview.attendancePercentage, 100);
});

test('Rate limiter blocks excessive requests within the time window', () => {
    const key = `test-limit-${Date.now()}`;
    assert.equal(checkRateLimit(key, 3, 60_000).allowed, true);
    assert.equal(checkRateLimit(key, 3, 60_000).allowed, true);
    assert.equal(checkRateLimit(key, 3, 60_000).allowed, true);
    const blocked = checkRateLimit(key, 3, 60_000);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSeconds >= 1);
});

test('Deep-learning 128-D face descriptor validation, strict thresholds, cosine check, and face proof token work end-to-end', async () => {
    const enrolled = Array.from({ length: 128 }, (_, i) => (i % 2 === 0 ? 0.12 : -0.08));
    const samePersonLive = enrolled.map((v, i) => v + (i % 3 === 0 ? 0.015 : -0.01));
    const borderlineOtherPerson = enrolled.map((v, i) => v + (i % 2 === 0 ? 0.039 : -0.039));
    const differentPerson = enrolled.map((v) => -v);

    assert.ok(validateFaceDescriptor(enrolled));
    assert.equal(validateFaceDescriptor(new Array(128).fill(0)), null); // reject zero vector
    assert.equal(validateFaceDescriptor([0.1, 0.2]), null); // reject wrong dimensions

    const sameDist = euclideanDistance(enrolled, samePersonLive);
    const sameSim = cosineSimilarity(enrolled, samePersonLive);
    const borderlineDist = euclideanDistance(enrolled, borderlineOtherPerson);
    const diffDist = euclideanDistance(enrolled, differentPerson);
    const diffSim = cosineSimilarity(enrolled, differentPerson);

    assert.ok(sameDist <= FACE_MATCH_THRESHOLD);
    assert.ok(sameSim >= MIN_COSINE_SIMILARITY);
    assert.ok(borderlineDist > FACE_MATCH_THRESHOLD && borderlineDist < 0.50);
    assert.ok(diffDist > FACE_MATCH_THRESHOLD);
    assert.ok(diffSim < MIN_COSINE_SIMILARITY);
    assert.ok(sameDist < DUPLICATE_FACE_THRESHOLD);
    assert.ok(DUPLICATE_MIN_COSINE_SIMILARITY >= 0.88);
    assert.ok(distanceToConfidencePercent(sameDist) >= 85);

    // Duplicate-face anti-proxy check:
    // 1. Same physical person across two accounts IS detected as duplicate
    assert.equal(isDuplicateFaceMatch(enrolled, samePersonLive), true);
    // 2. Two different students whose cosine similarity happens to be ~0.85 but Euclidean distance >= 0.45
    //    must NOT be falsely rejected (regression test for previous `|| sim > 0.84` bug)
    const distinctStudentWithHighCosine = enrolled.map((v, i) => v + (i % 2 === 0 ? 0.055 : -0.055));
    const distinctDist = euclideanDistance(enrolled, distinctStudentWithHighCosine);
    const distinctSim = cosineSimilarity(enrolled, distinctStudentWithHighCosine);
    assert.ok(distinctDist > 0.55);
    assert.ok(distinctSim > 0.84);
    assert.equal(isDuplicateFaceMatch(enrolled, distinctStudentWithHighCosine), false);
    // 3. Borderline lookalike / different person is NOT falsely blocked from registering
    assert.equal(isDuplicateFaceMatch(enrolled, borderlineOtherPerson), false);
    assert.equal(isDuplicateFaceMatch(enrolled, differentPerson), false);
    // 4. Invalid, empty, or corrupted descriptors are handled safely
    assert.equal(isDuplicateFaceMatch(enrolled, []), false);
    assert.equal(isDuplicateFaceMatch(enrolled, new Array(128).fill(0)), false);
    assert.equal(isDuplicateFaceMatch(enrolled, [NaN, ...new Array(127).fill(0.1)]), false);

    const faceProof = createFaceProofToken({
        studentId: 'STU2026001',
        sessionId: 'sess-face-1',
        distance: sameDist,
    });
    const backendQrPath = path.resolve(process.cwd(), 'secure-backend/utils/qrSecurity.js');
    const backendQr = await import(backendQrPath) as {
        verifyBiometricProofToken: (t: string, s: string, sess: string) => { valid: boolean; jti?: string };
    };

    const proofCheck = backendQr.verifyBiometricProofToken(faceProof, 'STU2026001', 'sess-face-1');
    assert.equal(proofCheck.valid, true);
    assert.ok(proofCheck.jti);
    assert.equal(verifyBiometricProofToken(faceProof, 'STU2026001', 'sess-face-1').valid, true);

    // Wrong student or wrong session rejected
    assert.equal(backendQr.verifyBiometricProofToken(faceProof, 'STU2026002', 'sess-face-1').valid, false);
    assert.equal(verifyBiometricProofToken(faceProof, 'STU2026002', 'sess-face-1').valid, false);
    assert.equal(backendQr.verifyBiometricProofToken(faceProof, 'STU2026001', 'sess-other').valid, false);
});

test('Time-based lecture attendance window enforces start/end boundaries across timezones', () => {
    const beforeStart = institutionDateTimeToUtcDate('2026-12-22', '09:59', 'Asia/Kolkata')!;
    const atStart = institutionDateTimeToUtcDate('2026-12-22', '10:00', 'Asia/Kolkata')!;
    const midWindow = institutionDateTimeToUtcDate('2026-12-22', '10:45', 'Asia/Kolkata')!;
    const atEnd = institutionDateTimeToUtcDate('2026-12-22', '11:00', 'Asia/Kolkata')!;

    assert.equal(
        evaluateLectureAttendanceWindow({
            dateStr: '2026-12-22',
            startTime: '10:00',
            endTime: '11:00',
            isCancelled: false,
            now: beforeStart,
            timeZone: 'Asia/Kolkata',
        }),
        'before_start'
    );
    assert.equal(
        evaluateLectureAttendanceWindow({
            dateStr: '2026-12-22',
            startTime: '10:00',
            endTime: '11:00',
            isCancelled: false,
            now: atStart,
            timeZone: 'Asia/Kolkata',
        }),
        'active_window'
    );
    assert.equal(
        evaluateLectureAttendanceWindow({
            dateStr: '2026-12-22',
            startTime: '10:00',
            endTime: '11:00',
            isCancelled: false,
            now: midWindow,
            timeZone: 'Asia/Kolkata',
        }),
        'active_window'
    );
    assert.equal(
        evaluateLectureAttendanceWindow({
            dateStr: '2026-12-22',
            startTime: '10:00',
            endTime: '11:00',
            isCancelled: false,
            now: atEnd,
            timeZone: 'Asia/Kolkata',
        }),
        'ended'
    );
    assert.equal(
        evaluateLectureAttendanceWindow({
            dateStr: '2026-12-22',
            startTime: '10:00',
            endTime: '11:00',
            isCancelled: true,
            now: midWindow,
            timeZone: 'Asia/Kolkata',
        }),
        'cancelled'
    );
});

test('Single-subject CSV validation rejects other subjects and cross-teacher class/division overlaps', () => {
    const csv = [
        'day,subject,class,division,startTime,endTime,room,subjectCode',
        'Monday,Mathematics,TY,A,09:00,10:00,204,MATH101',
        'Monday,Physics,TY,A,10:00,11:00,205,PHY101',
        'Monday,Mathematics,TY,A,11:00,12:00,206,MATH101',
    ].join('\n');

    const otherTeachersEntries: TimetableEntryLike[] = [
        {
            id: 'other-1',
            day_of_week: 'Monday',
            subject: 'Physics',
            subject_code: 'PHY101',
            class_name: 'TY',
            division: 'A',
            start_time: '11:30',
            end_time: '12:30',
            room: '102',
        },
    ];

    const res = validateTimetableCsv(csv, {
        mode: 'replace',
        validClassDivisions: new Set(['ty::a']),
        assignedSubject: {
            id: 'subj-math',
            subjectName: 'Mathematics',
            subjectCode: 'MATH101',
        },
        otherTeachersEntries,
    });

    assert.equal(res.validRows.length, 1);
    assert.equal(res.invalidCount, 2);
    assert.ok(res.rows[1].errors.some((e) => e.includes('assigned subject')));
    assert.equal(res.rows[2].isOverlap, true);
    assert.ok(res.rows[2].errors.some((e) => e.includes('another teacher')));
});

test('Teacher attendance history calculates percentages from finalized sessions only and filters by Class/Division/Date', () => {
    const students: RegisteredStudent[] = [
        {
            id: 'r1',
            student_id: 'STU001',
            full_name: 'Aarav',
            class_name: 'TY',
            division: 'A',
            department: 'CS',
            course: 'BSc',
            created_at: '2026-01-01T00:00:00.000Z',
        },
        {
            id: 'r2',
            student_id: 'STU002',
            full_name: 'Diya',
            class_name: 'TY',
            division: 'A',
            department: 'CS',
            course: 'BSc',
            created_at: '2026-01-01T00:00:00.000Z',
        },
        {
            id: 'r3',
            student_id: 'STU003',
            full_name: 'Kabir',
            class_name: 'TY',
            division: 'B',
            department: 'CS',
            course: 'BSc',
            created_at: '2026-01-01T00:00:00.000Z',
        },
    ];

    const sessions: Session[] = [
        {
            id: 'sess-closed-1',
            title: 'Mathematics (MATH101) · TY A',
            subject: 'Mathematics',
            subject_code: 'MATH101',
            description: '',
            target_class: 'TY',
            target_division: 'A',
            lecture_date: '2026-12-20',
            start_time: '10:00',
            end_time: '11:00',
            creator_id: 't1',
            status: 'closed',
            expires_at: '2026-12-20T05:30:00.000Z',
            created_at: '2026-12-20T04:30:00.000Z',
        },
        {
            id: 'sess-closed-2',
            title: 'Mathematics (MATH101) · TY A',
            subject: 'Mathematics',
            subject_code: 'MATH101',
            description: '',
            target_class: 'TY',
            target_division: 'A',
            lecture_date: '2026-12-21',
            start_time: '10:00',
            end_time: '11:00',
            creator_id: 't1',
            status: 'closed',
            expires_at: '2026-12-21T05:30:00.000Z',
            created_at: '2026-12-21T04:30:00.000Z',
        },
        {
            // Active (not yet finalized) must NOT distort finalized percentage
            id: 'sess-active-3',
            title: 'Mathematics (MATH101) · TY A',
            subject: 'Mathematics',
            subject_code: 'MATH101',
            description: '',
            target_class: 'TY',
            target_division: 'A',
            lecture_date: '2026-12-22',
            start_time: '10:00',
            end_time: '11:00',
            creator_id: 't1',
            status: 'active',
            expires_at: '2099-12-22T05:30:00.000Z',
            created_at: '2026-12-22T04:30:00.000Z',
        },
        {
            // Cancelled session must NOT count
            id: 'sess-cancelled',
            title: 'Mathematics (MATH101) · TY A',
            subject: 'Mathematics',
            subject_code: 'MATH101',
            description: '',
            target_class: 'TY',
            target_division: 'A',
            lecture_date: '2026-12-19',
            creator_id: 't1',
            status: 'cancelled',
            expires_at: null,
            created_at: '2026-12-19T04:30:00.000Z',
        },
    ];

    const attendees: Attendee[] = [
        { id: 'a1', session_id: 'sess-closed-1', student_id: 'STU001', student_name: 'Aarav', status: 'present', marked_at: '2026-12-20T04:35:00.000Z' },
        // Duplicate record for STU001 in sess-closed-1 should be deduplicated
        { id: 'a1-dup', session_id: 'sess-closed-1', student_id: 'STU001', student_name: 'Aarav', status: 'present', marked_at: '2026-12-20T04:36:00.000Z' },
        { id: 'a2', session_id: 'sess-closed-1', student_id: 'STU002', student_name: 'Diya', status: 'absent', marked_at: '2026-12-20T05:30:00.000Z' },
        { id: 'a3', session_id: 'sess-closed-2', student_id: 'STU001', student_name: 'Aarav', status: 'present', marked_at: '2026-12-21T04:35:00.000Z' },
        { id: 'a4', session_id: 'sess-closed-2', student_id: 'STU002', student_name: 'Diya', status: 'present', marked_at: '2026-12-21T04:36:00.000Z' },
    ];

    const tyABundle = computeTeacherHistoryFromData({
        sessions,
        attendees,
        students,
        filters: { className: 'TY', division: 'A' },
        now: new Date('2026-12-22T04:40:00.000Z'),
    });

    assert.equal(tyABundle.studentStats.length, 2);
    assert.equal(tyABundle.studentStats[0].studentId, 'STU001');
    assert.equal(tyABundle.studentStats[0].validSessionsCount, 2);
    assert.equal(tyABundle.studentStats[0].presentCount, 2);
    assert.equal(tyABundle.studentStats[0].attendancePercentage, 100);

    assert.equal(tyABundle.studentStats[1].studentId, 'STU002');
    assert.equal(tyABundle.studentStats[1].validSessionsCount, 2);
    assert.equal(tyABundle.studentStats[1].presentCount, 1);
    assert.equal(tyABundle.studentStats[1].attendancePercentage, 50);

    // Date filter narrows valid sessions & percentages cleanly
    const singleDateBundle = computeTeacherHistoryFromData({
        sessions,
        attendees,
        students,
        filters: { className: 'TY', division: 'A', date: '2026-12-20' },
        now: new Date('2026-12-22T04:40:00.000Z'),
    });
    assert.equal(singleDateBundle.sessions.length, 1);
    assert.equal(singleDateBundle.studentStats[1].attendancePercentage, 0);

    // Different division with zero sessions has 0 valid sessions
    const tyBBundle = computeTeacherHistoryFromData({
        sessions,
        attendees,
        students,
        filters: { className: 'TY', division: 'B' },
        now: new Date('2026-12-22T04:40:00.000Z'),
    });
    assert.equal(tyBBundle.studentStats.length, 1);
    assert.equal(tyBBundle.studentStats[0].validSessionsCount, 0);
    assert.equal(tyBBundle.studentStats[0].attendancePercentage, 0);
});

test('Server-signed liveness challenge rejects spoofs, static photos, and token replays', () => {
    const ch = createLivenessChallengeToken({ studentId: 'STU001', mode: 'verify' });

    // 1. Static photo / insufficient telemetry fails
    const noMotion = verifyLivenessChallengeAndTelemetry({
        token: ch.challengeToken,
        studentId: 'STU001',
        mode: 'verify',
        telemetry: { frameCount: 5, durationMs: 1200, earDelta: 0.01, yawDelta: 0.08 },
    });
    assert.equal(noMotion.valid, false);

    // 2. Wrong student fails
    const wrongStudent = verifyLivenessChallengeAndTelemetry({
        token: ch.challengeToken,
        studentId: 'STU999',
        mode: 'verify',
        telemetry: { frameCount: 5, durationMs: 1200, earDelta: 0.07, yawDelta: 0.08 },
    });
    assert.equal(wrongStudent.valid, false);

    // 3. Valid blink + head turn succeeds and consumes challenge once
    const valid = verifyLivenessChallengeAndTelemetry({
        token: ch.challengeToken,
        studentId: 'STU001',
        mode: 'verify',
        telemetry: { frameCount: 6, durationMs: 1500, earDelta: 0.07, yawDelta: 0.08 },
    });
    assert.equal(valid.valid, true);

    // 4. Replay of same challenge token is rejected
    const replay = verifyLivenessChallengeAndTelemetry({
        token: ch.challengeToken,
        studentId: 'STU001',
        mode: 'verify',
        telemetry: { frameCount: 6, durationMs: 1500, earDelta: 0.07, yawDelta: 0.08 },
    });
    assert.equal(replay.valid, false);
});

test('resolveEffectiveRole fails closed to teacher for non-admin or teacherId rows', () => {
    assert.equal(resolveEffectiveRole('admin', null), 'admin');
    assert.equal(resolveEffectiveRole('admin', ''), 'admin');
    assert.equal(resolveEffectiveRole('admin', 'TCH01'), 'teacher');
    assert.equal(resolveEffectiveRole('teacher', null), 'teacher');
    assert.equal(resolveEffectiveRole('student', null), 'teacher');
    assert.equal(resolveEffectiveRole(undefined, undefined), 'teacher');
});

test('CSRF helper verifies Origin and Referer against Host for mutating methods', () => {
    const makeReq = (method: string, headersMap: Record<string, string>) => ({
        method,
        headers: new Headers(headersMap),
        nextUrl: { host: 'attendx.example.com' } as unknown as URL,
    }) as unknown as Parameters<typeof verifySameOriginRequest>[0];

    // Safe GET always allowed
    assert.equal(verifySameOriginRequest(makeReq('GET', { origin: 'https://evil.com', host: 'attendx.example.com' })).ok, true);
    // Same-origin POST allowed
    assert.equal(verifySameOriginRequest(makeReq('POST', { origin: 'https://attendx.example.com', host: 'attendx.example.com' })).ok, true);
    // Cross-origin POST blocked
    assert.equal(verifySameOriginRequest(makeReq('POST', { origin: 'https://evil.com', host: 'attendx.example.com' })).ok, false);
    // Cross-origin Referer without Origin blocked
    assert.equal(verifySameOriginRequest(makeReq('PATCH', { referer: 'https://evil.com/form', host: 'attendx.example.com' })).ok, false);
    // Null origin blocked
    assert.equal(verifySameOriginRequest(makeReq('DELETE', { origin: 'null', host: 'attendx.example.com' })).ok, false);
    // sec-fetch-site cross-site blocked
    assert.equal(verifySameOriginRequest(makeReq('POST', { 'sec-fetch-site': 'cross-site', host: 'attendx.example.com' })).ok, false);
});

test('CSV export neutralizes ASCII and full-width formula prefixes with RFC 4180 quoting', () => {
    assert.equal(csvCell('=CMD()'), `"'=CMD()"`);
    assert.equal(csvCell('+1+1'), `"'+1+1"`);
    assert.equal(csvCell('-10'), `"'-10"`);
    assert.equal(csvCell('@SUM(A1)'), `"'@SUM(A1)"`);
    assert.equal(csvCell('\tcalc'), `"'\tcalc"`);
    assert.equal(csvCell('\uFF1D1+1'), `"'\uFF1D1+1"`);
    assert.equal(csvCell('\uFF0B1'), `"'\uFF0B1"`);
    assert.equal(csvCell('\uFF0D1'), `"'\uFF0D1"`);
    assert.equal(csvCell('\uFF20SUM'), `"'\uFF20SUM"`);
    assert.equal(csvCell('Aarav "Ace"'), `"Aarav ""Ace"""`);
    assert.equal(toCsvRow(['STU001', 'Aarav']), `"STU001","Aarav"`);
});

test('Brevo absence email helper validates emails, escapes HTML, and fails safely when unconfigured', async () => {
    delete process.env.BREVO_API_KEY;
    delete process.env.BREVO_SENDER_EMAIL;

    assert.equal(isBrevoEmailConfigured(), false);
    assert.equal(isValidEmailAddress('student@college.edu'), true);
    assert.equal(isValidEmailAddress('not-an-email'), false);
    assert.equal(escapeHtml('<script>alert("x")</script>'), '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');

    const res = await sendAbsenceAlertEmail({
        toEmail: 'student@college.edu',
        studentName: 'Aarav <Test>',
        studentId: 'STU001',
        subjectName: 'Mathematics',
        subjectCode: 'MATH101',
        className: 'TY',
        division: 'A',
        lectureDate: '2026-12-27',
        startTime: '10:00',
        endTime: '11:00',
        room: '204',
    });
    assert.equal(res.sent, false);
});
