import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import path from 'node:path';
import {
    TIMETABLE_CSV_TEMPLATE,
    validateTimetableCsv,
    resolveScheduleForDate,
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
import { createQrToken, createStudentBackendAuthToken, getProjectorPinInfo } from '../src/lib/qrSecurity';
import { checkRateLimit } from '../src/lib/rateLimit';
import {
    createWebAuthnChallengeToken,
    verifyWebAuthnChallengeToken,
    verifyRegistrationResponse,
    verifyAssertionResponse,
    createBiometricProofToken,
} from '../src/lib/webauthn';
import { computeStudentAttendanceFromData, type RegisteredStudent, type Session } from '../src/lib/db';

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

    // Date with overrides (2026-12-21)
    const modifiedDay = resolveScheduleForDate({
        dateStr: '2026-12-21',
        entries,
        overrides,
        sessions: [],
        now: new Date(2026, 11, 21, 10, 30),
    });

    assert.equal(modifiedDay.length, 3);
    assert.equal(modifiedDay[0].subject, 'Web Design');
    assert.equal(modifiedDay[0].lectureStatus, 'cancelled');
    assert.equal(modifiedDay[1].subject, 'Project Lab');
    assert.equal(modifiedDay[1].isExtra, true);
    assert.equal(modifiedDay[1].lectureStatus, 'in_progress');
    assert.equal(modifiedDay[2].subject, 'C Programming');
    assert.equal(modifiedDay[2].startTime, '13:00');
    assert.equal(modifiedDay[2].room, 'Lab 3');
    assert.equal(modifiedDay[2].isRescheduled, true);
    assert.equal(modifiedDay[2].lectureStatus, 'upcoming');

    // Next Monday (2026-12-28) has untouched regular schedule
    const nextMonday = resolveScheduleForDate({
        dateStr: '2026-12-28',
        entries,
        overrides,
        sessions: [],
        now: new Date(2026, 11, 21, 10, 30),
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
        verifyQrToken: (token: string, expectedSessionId?: string) => { valid: boolean; payload?: { sid: string } };
        verifyStudentAuthToken: (authHeader: string) => { valid: boolean; student?: { studentId: string; fullName: string } };
        verifyProjectorPin: (sessionId: string, providedPin: string) => boolean;
    };

    const pwHash = hashPassword('SecretPass123');
    assert.equal(verifyPassword('SecretPass123', pwHash), true);
    assert.equal(verifyPassword('WrongPass', pwHash), false);

    assert.equal(resolveEffectiveRole('teacher', 'TCH2026001'), 'teacher');
    assert.equal(resolveEffectiveRole('teacher', null), 'admin'); // legacy admin safety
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

    // Projector PIN matches backend verification
    const { pin } = getProjectorPinInfo('sess-123');
    assert.equal(backendQr.verifyProjectorPin('sess-123', pin), true);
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

function encodeCborBytes(buf: Buffer): Buffer {
    const len = buf.length;
    if (len < 24) return Buffer.concat([Buffer.from([0x40 | len]), buf]);
    if (len < 256) return Buffer.concat([Buffer.from([0x58, len]), buf]);
    const hdr = Buffer.alloc(3);
    hdr[0] = 0x59;
    hdr.writeUInt16BE(len, 1);
    return Buffer.concat([hdr, buf]);
}

function encodeCborText(str: string): Buffer {
    const buf = Buffer.from(str, 'utf8');
    return Buffer.concat([Buffer.from([0x60 | buf.length]), buf]);
}

function encodeCborInt(n: number): Buffer {
    if (n >= 0) return Buffer.from([n]);
    return Buffer.from([0x20 | (-1 - n)]);
}

test('WebAuthn CBOR registration, ECDSA assertion verification, and biometric proof token work end-to-end', async () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const jwk = publicKey.export({ format: 'jwk' }) as { x: string; y: string };
    const xBuf = Buffer.from(jwk.x, 'base64url');
    const yBuf = Buffer.from(jwk.y, 'base64url');

    // Encode COSE EC2 P-256 map: {1: 2, 3: -7, -1: 1, -2: x, -3: y}
    const coseKey = Buffer.concat([
        Buffer.from([0xa5]),
        encodeCborInt(1), encodeCborInt(2),
        encodeCborInt(3), encodeCborInt(-7),
        encodeCborInt(-1), encodeCborInt(1),
        encodeCborInt(-2), encodeCborBytes(xBuf),
        encodeCborInt(-3), encodeCborBytes(yBuf),
    ]);

    const rpId = 'localhost';
    const origin = 'http://localhost:3000';
    const regChallenge = createWebAuthnChallengeToken({
        studentId: 'STU2026001',
        purpose: 'register',
        rpId,
        origin,
    });

    const credId = Buffer.from('test-cred-id-1234');
    const credIdLenBuf = Buffer.alloc(2);
    credIdLenBuf.writeUInt16BE(credId.length, 0);
    const rpHash = crypto.createHash('sha256').update(rpId).digest();
    const authData = Buffer.concat([
        rpHash,
        Buffer.from([0x45]), // UP (0x01) + UV (0x04) + AT (0x40)
        Buffer.from([0, 0, 0, 1]), // counter = 1
        Buffer.alloc(16), // aaguid
        credIdLenBuf,
        credId,
        coseKey,
    ]);

    const attestationObject = Buffer.concat([
        Buffer.from([0xa3]),
        encodeCborText('fmt'), encodeCborText('none'),
        encodeCborText('attStmt'), Buffer.from([0xa0]),
        encodeCborText('authData'), encodeCborBytes(authData),
    ]);

    const regClientData = Buffer.from(JSON.stringify({
        type: 'webauthn.create',
        challenge: regChallenge.challenge,
        origin,
    })).toString('base64url');

    const regChallengeCheck = verifyWebAuthnChallengeToken(regChallenge.challengeToken, 'register', 'STU2026001');
    assert.equal(regChallengeCheck.valid, true);

    const registered = verifyRegistrationResponse({
        clientDataJSONB64: regClientData,
        attestationObjectB64: attestationObject.toString('base64url'),
        expectedChallenge: regChallenge.challenge,
        expectedOrigin: origin,
        expectedRpId: rpId,
    });

    assert.equal(registered.credentialId, credId.toString('base64url'));
    assert.equal(registered.algorithm, -7);

    // Assertion (Attendance check-in)
    const attChallenge = createWebAuthnChallengeToken({
        studentId: 'STU2026001',
        purpose: 'attend',
        rpId,
        origin,
        sessionId: 'sess-bio-1',
    });

    const getClientDataBuf = Buffer.from(JSON.stringify({
        type: 'webauthn.get',
        challenge: attChallenge.challenge,
        origin,
    }));
    const getAuthData = Buffer.concat([
        rpHash,
        Buffer.from([0x05]), // UP + UV
        Buffer.from([0, 0, 0, 2]), // counter = 2 (> 1)
    ]);
    const signedPayload = Buffer.concat([
        getAuthData,
        crypto.createHash('sha256').update(getClientDataBuf).digest(),
    ]);
    const sig = crypto.sign('sha256', signedPayload, privateKey);

    const assertion = verifyAssertionResponse({
        clientDataJSONB64: getClientDataBuf.toString('base64url'),
        authenticatorDataB64: getAuthData.toString('base64url'),
        signatureB64: sig.toString('base64url'),
        expectedChallenge: attChallenge.challenge,
        expectedOrigin: origin,
        expectedRpId: rpId,
        storedPublicKeyPem: registered.publicKeyPem,
        storedCounter: registered.signCount,
    });
    assert.equal(assertion.newCounter, 2);

    // Biometric proof token verifies in Express secure-backend
    const bioProof = createBiometricProofToken({
        studentId: 'STU2026001',
        sessionId: 'sess-bio-1',
        credentialId: registered.credentialId,
    });
    const backendQrPath = path.resolve(process.cwd(), 'secure-backend/utils/qrSecurity.js');
    const backendQr = await import(backendQrPath) as {
        verifyBiometricProofToken: (t: string, s: string, sess: string) => { valid: boolean; credentialId?: string };
    };
    const proofCheck = backendQr.verifyBiometricProofToken(bioProof, 'STU2026001', 'sess-bio-1');
    assert.equal(proofCheck.valid, true);
    assert.equal(proofCheck.credentialId, registered.credentialId);

    // Wrong session or wrong student rejected
    assert.equal(backendQr.verifyBiometricProofToken(bioProof, 'STU2026002', 'sess-bio-1').valid, false);
    assert.equal(backendQr.verifyBiometricProofToken(bioProof, 'STU2026001', 'sess-other').valid, false);
});
