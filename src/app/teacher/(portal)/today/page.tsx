'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
    Clock,
    Plus,
    Edit,
    XCircle,
    RotateCcw,
    AlertTriangle,
    CircleCheck,
    BookOpen,
} from '@/app/components/Icons';
import { useTeacherPortal } from '../layout';
import LectureActionButton from '../../components/LectureActionButton';
import LectureOverrideModal, { type OverrideModalState } from '../../components/LectureOverrideModal';
import { formatLocalDateYYYYMMDD, type ResolvedLecture } from '@/lib/timetable';

export default function TodaysClassesPage() {
    const router = useRouter();
    const { teacher } = useTeacherPortal();

    const [selectedDate, setSelectedDate] = useState(() => formatLocalDateYYYYMMDD(new Date()));
    const [selectedDay, setSelectedDay] = useState('');
    const [lectures, setLectures] = useState<ResolvedLecture[]>([]);
    const [assignedSubject, setAssignedSubject] = useState<{
        id: string;
        subjectName: string;
        subjectCode: string;
    } | null>(null);
    const [classOptions, setClassOptions] = useState<string[]>([]);
    const [divisionOptions, setDivisionOptions] = useState<string[]>([]);
    const [institutionTimezone, setInstitutionTimezone] = useState<string | undefined>(undefined);
    const [serverOffsetMs, setServerOffsetMs] = useState(0);
    const [tickNow, setTickNow] = useState(() => new Date());

    const [loading, setLoading] = useState(true);
    const [startingKey, setStartingKey] = useState<string | null>(null);
    const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

    const [overrideModal, setOverrideModal] = useState<OverrideModalState | null>(null);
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
            setAssignedSubject(json.assignedSubject || null);
            setClassOptions(json.registryOptions?.classes || []);
            setDivisionOptions(json.registryOptions?.divisions || []);
            if (json.institutionTimezone) setInstitutionTimezone(json.institutionTimezone);
            if (json.serverNowIso) {
                setServerOffsetMs(new Date(json.serverNowIso).getTime() - Date.now());
            }
        } finally {
            setLoading(false);
        }
    }, [router]);

    useEffect(() => {
        fetchDateSchedule(selectedDate);
    }, [selectedDate, fetchDateSchedule]);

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
                fetchDateSchedule(selectedDate);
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
                showToast('error', json.error || 'Could not save modification.');
                return;
            }
            showToast('success', `Saved lecture for ${overrideModal.date}.`);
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

    const effectiveAssigned = assignedSubject ?? teacher?.assignedSubject ?? null;

    return (
        <div style={{ maxWidth: 1120, margin: '0 auto' }}>
            <div className="dashboard-header" style={{ marginBottom: 24 }}>
                <div>
                    <h1>Today&apos;s Classes</h1>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 4 }}>
                        <p className="dashboard-user-meta" style={{ margin: 0 }}>
                            {selectedDate} {selectedDay ? `(${selectedDay})` : ''} · Time-enforced QR attendance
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
                        onClick={() => setSelectedDate(formatLocalDateYYYYMMDD(new Date(), institutionTimezone))}
                    >
                        Today
                    </button>
                    <button
                        type="button"
                        className="btn btn-primary"
                        disabled={!effectiveAssigned}
                        onClick={() =>
                            setOverrideModal({
                                mode: 'extra',
                                date: selectedDate,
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
                </div>
            </div>

            {!effectiveAssigned && !loading && (
                <div className="alert alert-error mb-32">
                    <span className="alert-icon"><AlertTriangle size={16} /></span>
                    No subject is assigned to your account. Ask your administrator to assign a subject before creating lectures or opening attendance.
                </div>
            )}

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
                                    <span className="session-row-title">
                                        {lecture.subject}
                                        {lecture.subjectCode ? ` (${lecture.subjectCode})` : ''}
                                    </span>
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
                                    {lecture.room ? ` · Room ${lecture.room}` : ''}
                                    {lecture.notes ? ` · ${lecture.notes}` : ''}
                                </p>
                            </div>

                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                                <LectureActionButton
                                    lecture={lecture}
                                    now={tickNow}
                                    timeZone={institutionTimezone}
                                    startingKey={startingKey}
                                    hasAssignedSubject={Boolean(effectiveAssigned)}
                                    onAction={handleTakeAttendance}
                                    compact
                                />

                                {lecture.timetableEntryId && !lecture.isCancelled && !lecture.sessionId && (
                                    <>
                                        <button
                                            type="button"
                                            className="btn btn-secondary btn-sm"
                                            onClick={() =>
                                                setOverrideModal({
                                                    mode: 'reschedule',
                                                    date: selectedDate,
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
                                                    date: selectedDate,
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
                                        Revert
                                    </button>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            )}

            <LectureOverrideModal
                modal={overrideModal}
                assignedSubject={effectiveAssigned}
                classOptions={classOptions}
                divisionOptions={divisionOptions}
                showDateInput={false}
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
