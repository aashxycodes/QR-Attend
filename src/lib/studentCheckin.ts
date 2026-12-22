import crypto from 'crypto';
import {
    doesStudentMatchSession,
    finalizeSessionIfEnded,
    findExistingSessionAttendanceConflict,
    getRegisteredStudentById,
    getSessionById,
    getStudentAccountById,
    type RegisteredStudent,
    type Session,
    type StudentAccount,
} from '@/lib/db';
import { institutionDateTimeToUtcDate } from '@/lib/timetable';
import { validateFaceDescriptor } from '@/lib/faceAuth';

export type EligibilityResult =
    | {
        ok: true;
        registeredStudent: RegisteredStudent;
        activeSession: Session;
        studentAccount: StudentAccount | undefined;
        hasRegisteredFace: boolean;
    }
    | {
        ok: false;
        status: number;
        message: string;
    };

/**
 * Validates that an authenticated student is registered, the session is active,
 * the current server time falls within the lecture window, the student matches
 * session class/division targets, Face ID is enrolled if required, and neither
 * the student nor device has already recorded attendance.
 */
export async function validateStudentSessionEligibility(params: {
    studentId: string;
    sessionId: string;
    deviceHash?: string;
}): Promise<EligibilityResult> {
    const [registeredStudent, rawSession, studentAccount] = await Promise.all([
        getRegisteredStudentById(params.studentId),
        getSessionById(params.sessionId),
        getStudentAccountById(params.studentId),
    ]);

    if (!registeredStudent) {
        return {
            ok: false,
            status: 403,
            message: 'Your Student ID is not active in the central student registry.',
        };
    }

    if (!rawSession) {
        return {
            ok: false,
            status: 404,
            message: 'Invalid Session ID. This session does not exist.',
        };
    }

    const now = new Date();
    const activeSession = await finalizeSessionIfEnded(
        rawSession,
        () => crypto.randomUUID(),
        now
    );

    if (activeSession.status !== 'active') {
        return {
            ok: false,
            status: 403,
            message: 'This session is closed and no longer accepting attendance.',
        };
    }

    if (activeSession.lecture_date && activeSession.start_time) {
        const startUtc = institutionDateTimeToUtcDate(
            activeSession.lecture_date,
            activeSession.start_time
        );
        if (startUtc && now.getTime() < startUtc.getTime()) {
            return {
                ok: false,
                status: 403,
                message: `Attendance will be available when the lecture begins (${activeSession.start_time}).`,
            };
        }
    }

    if (activeSession.expires_at && now >= new Date(activeSession.expires_at)) {
        return {
            ok: false,
            status: 403,
            message: 'Session expired. Attendance is closed.',
        };
    }

    if (!doesStudentMatchSession(registeredStudent, activeSession)) {
        const scopeParts = [
            activeSession.target_course,
            activeSession.target_department,
            activeSession.target_class,
            activeSession.target_division ? `Div ${activeSession.target_division}` : '',
        ].filter(Boolean);
        return {
            ok: false,
            status: 403,
            message: `This session is restricted to ${scopeParts.join(' / ')}.`,
        };
    }

    const hasRegisteredFace = Boolean(validateFaceDescriptor(studentAccount?.face_descriptor));
    const requireFace = process.env.REQUIRE_FACE_BIOMETRIC !== 'false' || hasRegisteredFace;

    if (requireFace && !hasRegisteredFace) {
        return {
            ok: false,
            status: 403,
            message: `Face ID is not enrolled for ${registeredStudent.student_id}. Register your Face ID first.`,
        };
    }

    const conflict = await findExistingSessionAttendanceConflict(
        params.sessionId,
        params.studentId,
        params.deviceHash
    );
    if (conflict === 'device') {
        return {
            ok: false,
            status: 409,
            message: 'Attendance has already been marked from this device for this session.',
        };
    }
    if (conflict === 'student') {
        return {
            ok: false,
            status: 409,
            message: 'You have already marked attendance for this session.',
        };
    }

    return {
        ok: true,
        registeredStudent,
        activeSession,
        studentAccount,
        hasRegisteredFace,
    };
}
