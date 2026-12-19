'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
    Calendar,
    QrCode,
    Plus,
    Edit,
    XCircle,
    RotateCcw,
    Upload,
    AlertTriangle,
    CircleCheck,
} from '@/app/components/Icons';
import { DAYS_OF_WEEK, type DayOfWeek, type ResolvedLecture } from '@/lib/timetable';

interface TimetableResponse {
    currentDay: DayOfWeek;
    weekly: Record<DayOfWeek, { date: string; lectures: ResolvedLecture[] }>;
}

export default function MyTimetablePage() {
    const router = useRouter();
    const [data, setData] = useState<TimetableResponse | null>(null);
    const [selectedDay, setSelectedDay] = useState<DayOfWeek>('Monday');
    const [initializedDay, setInitializedDay] = useState(false);
    const [loading, setLoading] = useState(true);
    const [startingKey, setStartingKey] = useState<string | null>(null);
    const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

    // Date-wise modification modal state
    const [overrideModal, setOverrideModal] = useState<{
        mode: 'extra' | 'reschedule' | 'cancel';
        date: string;
        timetableEntryId?: string | null;
        subject: string;
        subjectCode: string;
        className: string;
        division: string;
        startTime: string;
        endTime: string;
        room: string;
        notes: string;
    } | null>(null);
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
                    subject: overrideModal.subject,
                    subjectCode: overrideModal.subjectCode,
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
            showToast('success', 'Date-wise timetable modification saved.');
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
                    <p className="dashboard-user-meta">
                        Weekly schedule · Today is {data.currentDay} · Viewing {selectedDay} ({dayBucket.date})
                    </p>
                </div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() =>
                            setOverrideModal({
                                mode: 'extra',
                                date: dayBucket.date,
                                subject: '',
                                subjectCode: '',
                                className: '',
                                division: '',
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

            {/* Day Switcher */}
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
                                    : lecture.attendanceStatus === 'expired'
                                        ? 'Session Expired'
                                        : 'Not Started';

                        return (
                            <div key={lecture.occurrenceKey} className="glass-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 16 }}>
                                <div>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
                                        <div>
                                            <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>{lecture.subject}</h3>
                                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                                                {lecture.subjectCode && (
                                                    <span style={{
                                                        fontSize: '0.72rem',
                                                        fontFamily: 'var(--font-mono)',
                                                        padding: '2px 8px',
                                                        borderRadius: 9999,
                                                        background: 'var(--accent-primary-muted)',
                                                        color: 'var(--accent-primary)',
                                                    }}>
                                                        {lecture.subjectCode}
                                                    </span>
                                                )}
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

                                    <div style={{ marginTop: 14, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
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

                                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingTop: 12, borderTop: '1px solid var(--border-secondary)' }}>
                                    {!lecture.isCancelled && (
                                        <button
                                            type="button"
                                            className={`btn btn-sm ${lecture.attendanceStatus === 'closed' ? 'btn-secondary' : 'btn-primary'}`}
                                            onClick={() => handleTakeAttendance(lecture)}
                                            disabled={startingKey === lecture.occurrenceKey}
                                        >
                                            <QrCode size={14} />
                                            {startingKey === lecture.occurrenceKey
                                                ? 'Starting...'
                                                : lecture.attendanceStatus === 'active'
                                                    ? 'Open Live QR'
                                                    : lecture.attendanceStatus === 'closed'
                                                        ? 'View Report'
                                                        : 'Take Attendance'}
                                        </button>
                                    )}

                                    {lecture.timetableEntryId && !lecture.isCancelled && (
                                        <>
                                            <button
                                                type="button"
                                                className="btn btn-secondary btn-sm"
                                                onClick={() =>
                                                    setOverrideModal({
                                                        mode: 'reschedule',
                                                        date: lecture.date,
                                                        timetableEntryId: lecture.timetableEntryId,
                                                        subject: lecture.subject,
                                                        subjectCode: lecture.subjectCode,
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

                                    {lecture.timetableOverrideId && (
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

            {overrideModal && (
                <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setOverrideModal(null); }}>
                    <div className="modal" style={{ maxWidth: 500 }}>
                        <h2>
                            {overrideModal.mode === 'extra'
                                ? 'Add Extra Lecture (Date-Specific)'
                                : overrideModal.mode === 'cancel'
                                    ? 'Cancel Lecture for Date'
                                    : 'Reschedule Lecture for Date'}
                        </h2>
                        <form onSubmit={handleSaveOverride}>
                            <div className="input-group">
                                <label htmlFor="ov-date">Date (overrides only this date)</label>
                                <input
                                    id="ov-date"
                                    type="date"
                                    className="input"
                                    value={overrideModal.date}
                                    onChange={(e) => setOverrideModal({ ...overrideModal, date: e.target.value })}
                                    required
                                />
                            </div>

                            {overrideModal.mode === 'cancel' ? (
                                <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', marginTop: 14 }}>
                                    Cancel <strong>{overrideModal.subject}</strong> ({overrideModal.className} / {overrideModal.division}) on <strong>{overrideModal.date}</strong> only. Your weekly timetable remains unchanged.
                                </p>
                            ) : (
                                <>
                                    <div className="profile-form-row" style={{ marginTop: 14 }}>
                                        <div className="input-group" style={{ marginTop: 0 }}>
                                            <label htmlFor="ov-subj">Subject</label>
                                            <input
                                                id="ov-subj"
                                                className="input"
                                                value={overrideModal.subject}
                                                onChange={(e) => setOverrideModal({ ...overrideModal, subject: e.target.value })}
                                                required
                                            />
                                        </div>
                                        <div className="input-group" style={{ marginTop: 0 }}>
                                            <label htmlFor="ov-code">Subject Code</label>
                                            <input
                                                id="ov-code"
                                                className="input"
                                                value={overrideModal.subjectCode}
                                                onChange={(e) => setOverrideModal({ ...overrideModal, subjectCode: e.target.value })}
                                            />
                                        </div>
                                    </div>
                                    <div className="profile-form-row" style={{ marginTop: 12 }}>
                                        <div className="input-group" style={{ marginTop: 0 }}>
                                            <label htmlFor="ov-class">Class</label>
                                            <input
                                                id="ov-class"
                                                className="input"
                                                value={overrideModal.className}
                                                onChange={(e) => setOverrideModal({ ...overrideModal, className: e.target.value })}
                                                required
                                            />
                                        </div>
                                        <div className="input-group" style={{ marginTop: 0 }}>
                                            <label htmlFor="ov-div">Division</label>
                                            <input
                                                id="ov-div"
                                                className="input"
                                                value={overrideModal.division}
                                                onChange={(e) => setOverrideModal({ ...overrideModal, division: e.target.value })}
                                                required
                                            />
                                        </div>
                                    </div>
                                    <div className="profile-form-row" style={{ marginTop: 12 }}>
                                        <div className="input-group" style={{ marginTop: 0 }}>
                                            <label htmlFor="ov-start">Start Time</label>
                                            <input
                                                id="ov-start"
                                                type="time"
                                                className="input"
                                                value={overrideModal.startTime}
                                                onChange={(e) => setOverrideModal({ ...overrideModal, startTime: e.target.value })}
                                                required
                                            />
                                        </div>
                                        <div className="input-group" style={{ marginTop: 0 }}>
                                            <label htmlFor="ov-end">End Time</label>
                                            <input
                                                id="ov-end"
                                                type="time"
                                                className="input"
                                                value={overrideModal.endTime}
                                                onChange={(e) => setOverrideModal({ ...overrideModal, endTime: e.target.value })}
                                                required
                                            />
                                        </div>
                                    </div>
                                    <div className="input-group">
                                        <label htmlFor="ov-room">Room</label>
                                        <input
                                            id="ov-room"
                                            className="input"
                                            value={overrideModal.room}
                                            onChange={(e) => setOverrideModal({ ...overrideModal, room: e.target.value })}
                                        />
                                    </div>
                                </>
                            )}

                            <div className="input-group">
                                <label htmlFor="ov-notes">Notes (optional)</label>
                                <input
                                    id="ov-notes"
                                    className="input"
                                    placeholder="Reason or room note"
                                    value={overrideModal.notes}
                                    onChange={(e) => setOverrideModal({ ...overrideModal, notes: e.target.value })}
                                />
                            </div>

                            <div className="modal-actions">
                                <button type="button" className="btn btn-secondary" onClick={() => setOverrideModal(null)}>
                                    Cancel
                                </button>
                                <button type="submit" className="btn btn-primary" disabled={savingOverride}>
                                    {savingOverride ? 'Saving...' : 'Save Modification'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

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
