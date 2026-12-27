'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
    Calendar,
    Plus,
    Edit,
    XCircle,
    RotateCcw,
    Upload,
    AlertTriangle,
    CircleCheck,
    BookOpen,
} from '@/app/components/Icons';
import { useTeacherPortal } from '../layout';
import LectureActionButton from '../../components/LectureActionButton';
import LectureOverrideModal, { type OverrideModalState } from '../../components/LectureOverrideModal';
import { DAYS_OF_WEEK, type DayOfWeek, type ResolvedLecture } from '@/lib/timetable';

interface TimetableResponse {
    assignedSubject?: { id: string; subjectName: string; subjectCode: string } | null;
    serverNowIso?: string;
    institutionTimezone?: string;
    registryOptions?: { classes: string[]; divisions: string[] };
    currentDay: DayOfWeek;
    weekly: Record<DayOfWeek, { date: string; lectures: ResolvedLecture[] }>;
}

export default function MyTimetablePage() {
    const router = useRouter();
    const { teacher } = useTeacherPortal();
    const [data, setData] = useState<TimetableResponse | null>(null);
    const [selectedDay, setSelectedDay] = useState<DayOfWeek>('Monday');
    const [initializedDay, setInitializedDay] = useState(false);
    const [loading, setLoading] = useState(true);
    const [startingKey, setStartingKey] = useState<string | null>(null);
    const [serverOffsetMs, setServerOffsetMs] = useState(0);
    const [tickNow, setTickNow] = useState(() => new Date());
    const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

    const [overrideModal, setOverrideModal] = useState<OverrideModalState | null>(null);
    const [savingOverride, setSavingOverride] = useState(false);

    const showToast = (type: 'success' | 'error', message: string) => {
        setToast({ type, message });
        setTimeout(() => setToast(null), 5000);
    };

    const fetchTimetable = useCallback(async () => {
        try {
            const res = await fetch('/api/teacher/timetable', { cache: 'no-store' });
            if (res.status === 401) {
                router.push('/teacher/login');
                return;
            }
            const json: TimetableResponse = await res.json();
            setData(json);
            if (json.serverNowIso) {
                setServerOffsetMs(new Date(json.serverNowIso).getTime() - Date.now());
            }
            if (!initializedDay && json.currentDay) {
                setSelectedDay(json.currentDay);
                setInitializedDay(true);
            }
        } finally {
            setLoading(false);
        }
    }, [router, initializedDay]);

    useEffect(() => {
        fetchTimetable();
    }, [fetchTimetable]);

    useEffect(() => {
        const timer = setInterval(() => {
            setTickNow(new Date(Date.now() + serverOffsetMs));
        }, 15000);
        setTickNow(new Date(Date.now() + serverOffsetMs));
        return () => clearInterval(timer);
    }, [serverOffsetMs]);

    const handleTakeAttendance = async (lecture: ResolvedLecture) => {
        if (lecture.sessionId) {
            router.push(`/teacher/sessions/${lecture.sessionId}`);
            return;
        }
        setStartingKey(lecture.occurrenceKey);
        try {
            const res = await fetch('/api/teacher/sessions/start', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    date: lecture.date,
                    timetableEntryId: lecture.timetableEntryId,
                    timetableOverrideId: lecture.timetableOverrideId,
                }),
            });
            const json = await res.json();
            if (!res.ok) {
                showToast('error', json.error || 'Could not start attendance session.');
                fetchTimetable();
                return;
            }
            router.push(`/teacher/sessions/${json.session.id}`);
        } finally {
            setStartingKey(null);
        }
    };

    const handleSaveOverride = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!overrideModal) return;
        setSavingOverride(true);
        try {
            const res = await fetch('/api/teacher/timetable/overrides', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: overrideModal.mode,
                    overrideDate: overrideModal.date,
                    timetableEntryId: overrideModal.timetableEntryId,
                    className: overrideModal.className,
                    division: overrideModal.division,
                    startTime: overrideModal.startTime,
                    endTime: overrideModal.endTime,
                    room: overrideModal.room,
                    notes: overrideModal.notes,
                }),
            });
            const json = await res.json();
            if (!res.ok) {
                showToast('error', json.error || 'Failed to save modification.');
                return;
            }
            showToast('success', 'Date-wise lecture saved.');
            setOverrideModal(null);
            fetchTimetable();
        } finally {
            setSavingOverride(false);
        }
    };

    const handleRevertOverride = async (overrideId: string) => {
        const res = await fetch(`/api/teacher/timetable/overrides/${overrideId}`, { method: 'DELETE' });
        if (res.ok) {
            showToast('success', 'Reverted date modification.');
            fetchTimetable();
        } else {
            showToast('error', 'Could not revert modification.');
        }
    };

    if (loading || !data) {
        return (
            <div className="loading-container">
                <div className="spinner" />
                <p>Loading weekly timetable...</p>
            </div>
        );
    }

    const effectiveAssigned = data.assignedSubject ?? teacher?.assignedSubject ?? null;
    const classOptions = data.registryOptions?.classes || [];
    const divisionOptions = data.registryOptions?.divisions || [];
    const dayBucket = data.weekly[selectedDay] || { date: '', lectures: [] };
    const totalWeeklyLectures = DAYS_OF_WEEK.reduce(
        (sum, day) => sum + (data.weekly[day]?.lectures.length || 0),
        0
    );

    return (
        <div style={{ maxWidth: 1120, margin: '0 auto' }}>
            <div className="dashboard-header" style={{ marginBottom: 24 }}>
                <div>
                    <h1>My Timetable</h1>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 4 }}>
                        <p className="dashboard-user-meta" style={{ margin: 0 }}>
                            Weekly schedule · Today is {data.currentDay} · Viewing {selectedDay} ({dayBucket.date})
                        </p>
                        {effectiveAssigned && (
                            <span style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 5,
                                fontSize: '0.76rem',
                                fontWeight: 600,
                                padding: '2px 9px',
                                borderRadius: 9999,
                                background: 'var(--accent-primary-muted)',
                                color: 'var(--accent-primary)',
                            }}>
                                <BookOpen size={12} />
                                {effectiveAssigned.subjectName} ({effectiveAssigned.subjectCode})
                            </span>
                        )}
                    </div>
                </div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={!effectiveAssigned}
                        onClick={() =>
                            setOverrideModal({
                                mode: 'extra',
                                date: dayBucket.date,
                                subject: effectiveAssigned?.subjectName || '',
                                subjectCode: effectiveAssigned?.subjectCode || '',
                                className: classOptions[0] || '',
                                division: divisionOptions[0] || '',
                                startTime: '09:00',
                                endTime: '10:00',
                                room: '',
                                notes: '',
                            })
                        }
                    >
                        <Plus size={16} />
                        Add Extra Lecture
                    </button>
                    <Link href="/teacher/upload-timetable" className="btn btn-primary">
                        <Upload size={16} />
                        Upload CSV
                    </Link>
                </div>
            </div>

            <div className="glass-card mb-32" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: 14 }}>
                {DAYS_OF_WEEK.map((day) => {
                    const isToday = day === data.currentDay;
                    const isSelected = day === selectedDay;
                    const count = data.weekly[day]?.lectures.length || 0;
                    return (
                        <button
                            key={day}
                            type="button"
                            onClick={() => setSelectedDay(day)}
                            className={`btn btn-sm ${isSelected ? 'btn-primary' : 'btn-secondary'}`}
                            style={{
                                position: 'relative',
                                borderColor: isToday && !isSelected ? 'var(--accent-primary)' : undefined,
                            }}
                        >
                            <span>{day}</span>
                            <span style={{
                                fontFamily: 'var(--font-mono)',
                                fontSize: '0.72rem',
                                opacity: 0.85,
                            }}>
                                ({count})
                            </span>
                            {isToday && (
                                <span style={{
                                    fontSize: '0.65rem',
                                    fontFamily: 'var(--font-mono)',
                                    padding: '1px 5px',
                                    borderRadius: 9999,
                                    background: isSelected ? 'rgba(255,255,255,0.2)' : 'var(--accent-primary-muted)',
                                    color: isSelected ? '#fff' : 'var(--accent-primary)',
                                }}>
                                    Today
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>

            {totalWeeklyLectures === 0 && dayBucket.lectures.length === 0 ? (
                <div className="empty-state">
                    <div className="empty-icon"><Calendar size={36} /></div>
                    <h3>No timetable imported yet</h3>
                    <p>Upload your CSV timetable to populate Monday through Sunday automatically.</p>
                    <Link href="/teacher/upload-timetable" className="btn btn-primary mt-16">
                        <Upload size={15} />
                        Upload Timetable CSV
                    </Link>
                </div>
            ) : dayBucket.lectures.length === 0 ? (
                <div className="empty-state">
                    <div className="empty-icon"><Calendar size={34} /></div>
                    <h3>No lectures on {selectedDay}</h3>
                    <p>You can add an extra lecture for {dayBucket.date} or switch to another day above.</p>
                </div>
            ) : (
                <div className="grid-2">
                    {dayBucket.lectures.map((lecture) => {
                        const statusText = lecture.lectureStatus.replace('_', ' ');
                        const attLabel =
                            lecture.attendanceStatus === 'active'
                                ? `Session Active (${lecture.attendeeCount})`
                                : lecture.attendanceStatus === 'closed'
                                    ? `Completed (${lecture.attendeeCount})`
                                    : lecture.attendanceWindow === 'ended'
                                        ? 'Not Opened (Ended)'
                                        : 'Not Started';

                        return (
                            <div key={lecture.occurrenceKey} className="glass-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 16 }}>
                                <div>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
                                        <div>
                                            <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>
                                                {lecture.subject}
                                                {lecture.subjectCode ? ` (${lecture.subjectCode})` : ''}
                                            </h3>
                                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                                                <span style={{
                                                    fontSize: '0.72rem',
                                                    fontFamily: 'var(--font-mono)',
                                                    padding: '2px 8px',
                                                    borderRadius: 9999,
                                                    background: 'var(--bg-surface)',
                                                    border: '1px solid var(--border-primary)',
                                                }}>
                                                    Class {lecture.className} · Div {lecture.division}
                                                </span>
                                                {lecture.isExtra && <span className="status-badge active">Extra</span>}
                                                {lecture.isRescheduled && <span className="status-badge expired">Rescheduled</span>}
                                            </div>
                                        </div>

                                        <span className={`status-badge ${
                                            lecture.isCancelled
                                                ? 'closed'
                                                : lecture.lectureStatus === 'in_progress'
                                                    ? 'active'
                                                    : lecture.lectureStatus === 'completed'
                                                        ? 'present'
                                                        : 'expired'
                                        }`}>
                                            {statusText}
                                        </span>
                                    </div>

                                    <div style={{ marginTop: 14, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8, fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                                        <div>
                                            <span style={{ color: 'var(--text-muted)' }}>Time: </span>
                                            <strong style={{ fontFamily: 'var(--font-mono)' }}>{lecture.startTime} – {lecture.endTime}</strong>
                                        </div>
                                        <div>
                                            <span style={{ color: 'var(--text-muted)' }}>Room: </span>
                                            <strong>{lecture.room || '—'}</strong>
                                        </div>
                                        <div style={{ gridColumn: '1 / -1' }}>
                                            <span style={{ color: 'var(--text-muted)' }}>Attendance: </span>
                                            <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-primary)' }}>{attLabel}</strong>
                                        </div>
                                    </div>
                                </div>

                                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingTop: 12, borderTop: '1px solid var(--border-secondary)', alignItems: 'flex-start' }}>
                                    <LectureActionButton
                                        lecture={lecture}
                                        now={tickNow}
                                        timeZone={data.institutionTimezone}
                                        startingKey={startingKey}
                                        hasAssignedSubject={Boolean(effectiveAssigned)}
                                        onAction={handleTakeAttendance}
                                    />

                                    {lecture.timetableEntryId && !lecture.isCancelled && !lecture.sessionId && (
                                        <>
                                            <button
                                                type="button"
                                                className="btn btn-secondary btn-sm"
                                                onClick={() =>
                                                    setOverrideModal({
                                                        mode: 'reschedule',
                                                        date: lecture.date,
                                                        timetableEntryId: lecture.timetableEntryId,
                                                        subject: effectiveAssigned?.subjectName || lecture.subject,
                                                        subjectCode: effectiveAssigned?.subjectCode || lecture.subjectCode,
                                                        className: lecture.className,
                                                        division: lecture.division,
                                                        startTime: lecture.startTime,
                                                        endTime: lecture.endTime,
                                                        room: lecture.room,
                                                        notes: lecture.notes,
                                                    })
                                                }
                                            >
                                                <Edit size={13} />
                                                Reschedule
                                            </button>
                                            <button
                                                type="button"
                                                className="btn btn-danger btn-sm"
                                                onClick={() =>
                                                    setOverrideModal({
                                                        mode: 'cancel',
                                                        date: lecture.date,
                                                        timetableEntryId: lecture.timetableEntryId,
                                                        subject: lecture.subject,
                                                        subjectCode: lecture.subjectCode,
                                                        className: lecture.className,
                                                        division: lecture.division,
                                                        startTime: lecture.startTime,
                                                        endTime: lecture.endTime,
                                                        room: lecture.room,
                                                        notes: '',
                                                    })
                                                }
                                            >
                                                <XCircle size={13} />
                                                Cancel
                                            </button>
                                        </>
                                    )}

                                    {lecture.timetableOverrideId && !lecture.sessionId && (
                                        <button
                                            type="button"
                                            className="btn btn-secondary btn-sm"
                                            onClick={() => handleRevertOverride(lecture.timetableOverrideId!)}
                                        >
                                            <RotateCcw size={13} />
                                            Revert Change
                                        </button>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            <LectureOverrideModal
                modal={overrideModal}
                assignedSubject={effectiveAssigned}
                classOptions={classOptions}
                divisionOptions={divisionOptions}
                showDateInput={true}
                saving={savingOverride}
                onChange={setOverrideModal}
                onClose={() => setOverrideModal(null)}
                onSubmit={handleSaveOverride}
            />

            {toast && (
                <div className={`toast ${toast.type === 'success' ? 'toast-success' : 'toast-error'}`}>
                    <span className="toast-icon">
                        {toast.type === 'success' ? <CircleCheck size={16} /> : <AlertTriangle size={16} />}
                    </span>
                    {toast.message}
                </div>
            )}
        </div>
    );
}
