'use client';

import { QrCode, Lock, Clock } from '@/app/components/Icons';
import {
    evaluateLectureAttendanceWindow,
    type ResolvedLecture,
} from '@/lib/timetable';

interface LectureActionButtonProps {
    lecture: ResolvedLecture;
    now: Date;
    timeZone?: string;
    startingKey: string | null;
    hasAssignedSubject: boolean;
    onAction: (lecture: ResolvedLecture) => void;
    compact?: boolean;
}

export default function LectureActionButton({
    lecture,
    now,
    timeZone,
    startingKey,
    hasAssignedSubject,
    onAction,
    compact = false,
}: LectureActionButtonProps) {
    if (lecture.isCancelled) return null;

    const liveWindow = evaluateLectureAttendanceWindow({
        dateStr: lecture.date,
        startTime: lecture.startTime,
        endTime: lecture.endTime,
        isCancelled: lecture.isCancelled,
        now,
        timeZone,
    });

    const isStarting = startingKey === lecture.occurrenceKey;
    const isOpenedActive = Boolean(lecture.sessionId) && lecture.attendanceStatus === 'active' && liveWindow === 'active_window';
    const isOpenedClosed = Boolean(lecture.sessionId) && (lecture.attendanceStatus === 'closed' || liveWindow === 'ended');

    if (isOpenedClosed) {
        return (
            <button
                type="button"
                className="btn btn-sm btn-secondary"
                onClick={() => onAction(lecture)}
            >
                <QrCode size={14} />
                View Report
            </button>
        );
    }

    if (liveWindow === 'before_start') {
        return (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: compact ? 'flex-end' : 'flex-start', gap: 4 }}>
                <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    disabled
                    title={`Attendance will be available when the scheduled lecture begins (${lecture.startTime}).`}
                >
                    <Clock size={14} />
                    Take Attendance
                </button>
                <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                    Attendance will be available when the scheduled lecture begins ({lecture.startTime}).
                </span>
            </div>
        );
    }

    if (liveWindow === 'ended') {
        return (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: compact ? 'flex-end' : 'flex-start', gap: 4 }}>
                <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    disabled
                    title="Lecture ended without opening attendance. No records were created."
                >
                    <Lock size={14} />
                    Not Opened (Ended)
                </button>
                <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                    Lecture ended · No attendance records created
                </span>
            </div>
        );
    }

    if (!hasAssignedSubject) {
        return (
            <button
                type="button"
                className="btn btn-sm btn-secondary"
                disabled
                title="Administrator must assign a subject to your account before opening attendance."
            >
                <Lock size={14} />
                Subject Unassigned
            </button>
        );
    }

    return (
        <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => onAction(lecture)}
            disabled={isStarting}
        >
            <QrCode size={14} />
            {isStarting
                ? 'Starting...'
                : isOpenedActive
                    ? 'Open Live QR'
                    : 'Take Attendance'}
        </button>
    );
}
