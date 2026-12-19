'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
    Clock,
    QrCode,
    Plus,
    Edit,
    XCircle,
    RotateCcw,
    AlertTriangle,
    CircleCheck,
} from '@/app/components/Icons';
import { formatLocalDateYYYYMMDD, type ResolvedLecture } from '@/lib/timetable';

export default function TodaysClassesPage() {
    const router = useRouter();
    const [selectedDate, setSelectedDate] = useState(() => formatLocalDateYYYYMMDD(new Date()));
    const [selectedDay, setSelectedDay] = useState('');
    const [lectures, setLectures] = useState<ResolvedLecture[]>([]);
    const [loading, setLoading] = useState(true);
    const [startingKey, setStartingKey] = useState<string | null>(null);
    const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

    const [overrideModal, setOverrideModal] = useState<{
        mode: 'extra' | 'reschedule' | 'cancel';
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

    const fetchDateSchedule = useCallback(async (dateStr: string) => {
        setLoading(true);
        try {
            const res = await fetch(`/api/teacher/timetable?date=${encodeURIComponent(dateStr)}`, {
                cache: 'no-store',
            });
            if (res.status === 401) {
                router.push('/teacher/login');
                return;
            }
            const json = await res.json();
            setLectures(json.todayLectures || []);
            setSelectedDay(json.selectedDay || '');
        } finally {
            setLoading(false);
        }
    }, [router]);

    useEffect(() => {
        fetchDateSchedule(selectedDate);
    }, [selectedDate, fetchDateSchedule]);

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
                    overrideDate: selectedDate,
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
                showToast('error', json.error || 'Could not save modification.');
                return;
            }
            showToast('success', `Saved modification for ${selectedDate}.`);
            setOverrideModal(null);
            fetchDateSchedule(selectedDate);
        } finally {
            setSavingOverride(false);
        }
    };

    const handleRevertOverride = async (overrideId: string) => {
        const res = await fetch(`/api/teacher/timetable/overrides/${overrideId}`, { method: 'DELETE' });
        if (res.ok) {
            showToast('success', 'Date modification reverted.');
            fetchDateSchedule(selectedDate);
        } else {
            showToast('error', 'Failed to revert modification.');
        }
    };

    return (
        <div style={{ maxWidth: 1120, margin: '0 auto' }}>
            <div className="dashboard-header" style={{ marginBottom: 24 }}>
                <div>
                    <h1>Today&apos;s Classes</h1>
                    <p className="dashboard-user-meta">
                        {selectedDate} {selectedDay ? `(${selectedDay})` : ''} · Launch QR attendance or modify a single date
                    </p>
                </div>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                    <input
                        type="date"
                        className="input"
                        style={{ width: 170 }}
                        value={selectedDate}
                        onChange={(e) => setSelectedDate(e.target.value)}
                    />
                    <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setSelectedDate(formatLocalDateYYYYMMDD(new Date()))}
                    >
                        Today
                    </button>
                    <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() =>
                            setOverrideModal({
                                mode: 'extra',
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
                </div>
            </div>

            {loading ? (
                <div className="loading-container">
                    <div className="spinner" />
                    <p>Loading classes for {selectedDate}...</p>
                </div>
            ) : lectures.length === 0 ? (
                <div className="empty-state">
                    <div className="empty-icon"><Clock size={36} /></div>
                    <h3>No classes scheduled for {selectedDate}</h3>
                    <p>Add an extra lecture for this date or select another date above.</p>
                </div>
            ) : (
                <div className="session-list">
                    {lectures.map((lecture) => (
                        <div key={lecture.occurrenceKey} className="session-row">
                            <div className="session-row-main">
                                <div className="session-row-title-line">
                                    <span className="session-row-title">{lecture.subject}</span>
                                    <span style={{
                                        fontSize: '0.72rem',
                                        fontFamily: 'var(--font-mono)',
                                        padding: '2px 8px',
                                        borderRadius: 9999,
                                        background: 'var(--bg-surface)',
                                        border: '1px solid var(--border-primary)',
                                    }}>
                                        {lecture.className} / Div {lecture.division}
                                    </span>
                                    <span className={`status-badge ${
                                        lecture.isCancelled
                                            ? 'closed'
                                            : lecture.lectureStatus === 'in_progress'
                                                ? 'active'
                                                : lecture.lectureStatus === 'completed'
                                                    ? 'present'
                                                    : 'expired'
                                    }`}>
                                        {lecture.lectureStatus.replace('_', ' ')}
                                    </span>
                                    {lecture.isExtra && <span className="status-badge active">Extra</span>}
                                    {lecture.isRescheduled && <span className="status-badge expired">Rescheduled</span>}
                                </div>
                                <p className="session-row-desc">
                                    {lecture.startTime} – {lecture.endTime}
                                    {lecture.room ? ` · ${lecture.room}` : ''}
                                    {lecture.notes ? ` · ${lecture.notes}` : ''}
                                </p>
                            </div>

                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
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
                                        Revert
                                    </button>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {overrideModal && (
                <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setOverrideModal(null); }}>
                    <div className="modal" style={{ maxWidth: 500 }}>
                        <h2>
                            {overrideModal.mode === 'extra'
                                ? `Add Extra Lecture (${selectedDate})`
                                : overrideModal.mode === 'cancel'
                                    ? `Cancel Lecture (${selectedDate})`
                                    : `Reschedule Lecture (${selectedDate})`}
                        </h2>
                        <form onSubmit={handleSaveOverride}>
                            {overrideModal.mode === 'cancel' ? (
                                <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                                    Cancel <strong>{overrideModal.subject}</strong> on <strong>{selectedDate}</strong> only. Your weekly schedule and past attendance records remain intact.
                                </p>
                            ) : (
                                <>
                                    <div className="profile-form-row">
                                        <div className="input-group" style={{ marginTop: 0 }}>
                                            <label htmlFor="td-subj">Subject</label>
                                            <input
                                                id="td-subj"
                                                className="input"
                                                value={overrideModal.subject}
                                                onChange={(e) => setOverrideModal({ ...overrideModal, subject: e.target.value })}
                                                required
                                            />
                                        </div>
                                        <div className="input-group" style={{ marginTop: 0 }}>
                                            <label htmlFor="td-code">Subject Code</label>
                                            <input
                                                id="td-code"
                                                className="input"
                                                value={overrideModal.subjectCode}
                                                onChange={(e) => setOverrideModal({ ...overrideModal, subjectCode: e.target.value })}
                                            />
                                        </div>
                                    </div>
                                    <div className="profile-form-row" style={{ marginTop: 12 }}>
                                        <div className="input-group" style={{ marginTop: 0 }}>
                                            <label htmlFor="td-class">Class</label>
                                            <input
                                                id="td-class"
                                                className="input"
                                                value={overrideModal.className}
                                                onChange={(e) => setOverrideModal({ ...overrideModal, className: e.target.value })}
                                                required
                                            />
                                        </div>
                                        <div className="input-group" style={{ marginTop: 0 }}>
                                            <label htmlFor="td-div">Division</label>
                                            <input
                                                id="td-div"
                                                className="input"
                                                value={overrideModal.division}
                                                onChange={(e) => setOverrideModal({ ...overrideModal, division: e.target.value })}
                                                required
                                            />
                                        </div>
                                    </div>
                                    <div className="profile-form-row" style={{ marginTop: 12 }}>
                                        <div className="input-group" style={{ marginTop: 0 }}>
                                            <label htmlFor="td-start">Start Time</label>
                                            <input
                                                id="td-start"
                                                type="time"
                                                className="input"
                                                value={overrideModal.startTime}
                                                onChange={(e) => setOverrideModal({ ...overrideModal, startTime: e.target.value })}
                                                required
                                            />
                                        </div>
                                        <div className="input-group" style={{ marginTop: 0 }}>
                                            <label htmlFor="td-end">End Time</label>
                                            <input
                                                id="td-end"
                                                type="time"
                                                className="input"
                                                value={overrideModal.endTime}
                                                onChange={(e) => setOverrideModal({ ...overrideModal, endTime: e.target.value })}
                                                required
                                            />
                                        </div>
                                    </div>
                                    <div className="input-group">
                                        <label htmlFor="td-room">Room</label>
                                        <input
                                            id="td-room"
                                            className="input"
                                            value={overrideModal.room}
                                            onChange={(e) => setOverrideModal({ ...overrideModal, room: e.target.value })}
                                        />
                                    </div>
                                </>
                            )}

                            <div className="input-group">
                                <label htmlFor="td-notes">Notes (optional)</label>
                                <input
                                    id="td-notes"
                                    className="input"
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
