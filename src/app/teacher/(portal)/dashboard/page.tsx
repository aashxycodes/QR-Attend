'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
    Upload,
    Calendar,
    Clock,
    ArrowRight,
    AlertTriangle,
    BookOpen,
} from '@/app/components/Icons';
import { useTeacherPortal } from '../layout';
import LectureActionButton from '../../components/LectureActionButton';
import type { ResolvedLecture } from '@/lib/timetable';

interface TimetableSummaryResponse {
    assignedSubject?: { id: string; subjectName: string; subjectCode: string } | null;
    serverNowIso?: string;
    institutionTimezone?: string;
    entries: Array<{ id: string }>;
    currentDay: string;
    selectedDate: string;
    todayLectures: ResolvedLecture[];
}

interface HistorySummaryResponse {
    sessions: Array<{
        id: string;
        status: string;
        presentCount: number;
    }>;
}

export default function TeacherDashboardPage() {
    const router = useRouter();
    const { teacher } = useTeacherPortal();
    const [timetableData, setTimetableData] = useState<TimetableSummaryResponse | null>(null);
    const [historyData, setHistoryData] = useState<HistorySummaryResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [startingKey, setStartingKey] = useState<string | null>(null);
    const [error, setError] = useState('');
    const [serverOffsetMs, setServerOffsetMs] = useState(0);
    const [tickNow, setTickNow] = useState(() => new Date());

    const loadDashboard = useCallback(async () => {
        try {
            const [ttRes, histRes] = await Promise.all([
                fetch('/api/teacher/timetable', { cache: 'no-store' }),
                fetch('/api/teacher/history', { cache: 'no-store' }),
            ]);
            if (ttRes.ok) {
                const ttJson: TimetableSummaryResponse = await ttRes.json();
                setTimetableData(ttJson);
                if (ttJson.serverNowIso) {
                    setServerOffsetMs(new Date(ttJson.serverNowIso).getTime() - Date.now());
                }
            }
            if (histRes.ok) {
                setHistoryData(await histRes.json());
            }
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadDashboard();
    }, [loadDashboard]);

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
        setError('');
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
            const data = await res.json();
            if (!res.ok) {
                setError(data.error || 'Could not start attendance session.');
                loadDashboard();
                return;
            }
            router.push(`/teacher/sessions/${data.session.id}`);
        } finally {
            setStartingKey(null);
        }
    };

    if (!teacher) return null;

    const initials = teacher.fullName
        .split(' ')
        .map((w) => w[0])
        .join('')
        .toUpperCase()
        .slice(0, 2);

    const assignedSubject = timetableData?.assignedSubject ?? teacher.assignedSubject ?? null;
    const todayLectures = timetableData?.todayLectures || [];
    const activeSessions = (historyData?.sessions || []).filter((s) => s.status === 'active');
    const totalSessions = historyData?.sessions.length || 0;
    const weeklyEntries = timetableData?.entries.length || 0;

    return (
        <div style={{ maxWidth: 1120, margin: '0 auto' }}>
            <div className="glass-card mb-32" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 20, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                    <div className="profile-avatar">
                        {teacher.profilePicture ? (
                            <img src={teacher.profilePicture} alt={teacher.fullName} />
                        ) : (
                            initials
                        )}
                    </div>
                    <div>
                        <h1 style={{ fontSize: '1.45rem', fontWeight: 700, letterSpacing: '-0.02em' }}>
                            {teacher.fullName}
                        </h1>
                        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 4, fontSize: '0.85rem', color: 'var(--text-muted)', alignItems: 'center' }}>
                            <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-primary)', fontWeight: 600 }}>
                                {teacher.teacherId}
                            </span>
                            {assignedSubject ? (
                                <span style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 5,
                                    fontSize: '0.78rem',
                                    fontWeight: 600,
                                    padding: '2px 9px',
                                    borderRadius: 9999,
                                    background: 'var(--accent-primary-muted)',
                                    color: 'var(--accent-primary)',
                                }}>
                                    <BookOpen size={13} />
                                    {assignedSubject.subjectName} ({assignedSubject.subjectCode})
                                </span>
                            ) : (
                                <span className="status-badge expired">No Subject Assigned</span>
                            )}
                            {teacher.department && <span>{teacher.department}</span>}
                            {teacher.institution && <span>{teacher.institution}</span>}
                        </div>
                    </div>
                </div>

                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <Link href="/teacher/upload-timetable" className="btn btn-secondary">
                        <Upload size={16} />
                        Upload Timetable
                    </Link>
                    <Link href="/teacher/today" className="btn btn-primary">
                        <Clock size={16} />
                        Today&apos;s Classes
                    </Link>
                </div>
            </div>

            {error && (
                <div className="alert alert-error">
                    <span className="alert-icon"><AlertTriangle size={16} /></span>
                    {error}
                </div>
            )}

            {loading ? (
                <div className="metric-strip mb-32">
                    {[1, 2, 3, 4].map((i) => (
                        <div key={i} className="metric-cell">
                            <div className="skeleton" style={{ height: 32, width: '55%' }} />
                            <div className="skeleton" style={{ height: 14, width: '75%', marginTop: 6 }} />
                        </div>
                    ))}
                </div>
            ) : (
                <div className="metric-strip mb-32">
                    <div className="metric-cell">
                        <div className="metric-value">{weeklyEntries}</div>
                        <div className="metric-label">Weekly lectures</div>
                    </div>
                    <div className="metric-cell">
                        <div className="metric-value emerald">{todayLectures.filter((l) => !l.isCancelled).length}</div>
                        <div className="metric-label">Scheduled today ({timetableData?.currentDay || ''})</div>
                    </div>
                    <div className="metric-cell">
                        <div className="metric-value emerald">{activeSessions.length}</div>
                        <div className="metric-label">Active QR sessions</div>
                    </div>
                    <div className="metric-cell">
                        <div className="metric-value">{totalSessions}</div>
                        <div className="metric-label">Total sessions run</div>
                    </div>
                </div>
            )}

            <div className="section-header-row" style={{ marginTop: 0 }}>
                <h2 className="section-title">
                    Today&apos;s Schedule {timetableData?.currentDay ? `— ${timetableData.currentDay}` : ''}
                </h2>
                <Link href="/teacher/timetable" style={{ fontSize: '0.85rem', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    Full Weekly Timetable <ArrowRight size={14} />
                </Link>
            </div>

            {todayLectures.length === 0 ? (
                <div className="empty-state">
                    <div className="empty-icon"><Calendar size={36} /></div>
                    <h3>{weeklyEntries === 0 ? 'No timetable uploaded yet' : 'No lectures scheduled today'}</h3>
                    <p>
                        {weeklyEntries === 0
                            ? 'Upload your CSV timetable to generate your weekly schedule and take QR attendance.'
                            : 'Check My Timetable for other days or add an extra lecture for today.'}
                    </p>
                    <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 16, flexWrap: 'wrap' }}>
                        <Link href="/teacher/upload-timetable" className="btn btn-primary">
                            <Upload size={15} />
                            Upload Timetable CSV
                        </Link>
                        <Link href="/teacher/today" className="btn btn-secondary">
                            Manage Today&apos;s Classes
                        </Link>
                    </div>
                </div>
            ) : (
                <div className="session-list">
                    {todayLectures.map((lecture) => {
                        const statusLabel = lecture.lectureStatus.replace('_', ' ');
                        return (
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
                                            color: 'var(--text-secondary)',
                                        }}>
                                            {lecture.className} / Div {lecture.division}
                                        </span>
                                        <span className={`status-badge ${
                                            lecture.isCancelled
                                                ? 'closed'
                                                : lecture.attendanceStatus === 'active' || lecture.lectureStatus === 'in_progress'
                                                    ? 'active'
                                                    : lecture.lectureStatus === 'completed'
                                                        ? 'present'
                                                        : 'expired'
                                        }`}>
                                            {statusLabel}
                                        </span>
                                    </div>
                                    <p className="session-row-desc">
                                        {lecture.startTime} – {lecture.endTime}
                                        {lecture.room ? ` · Room ${lecture.room}` : ''}
                                        {lecture.isExtra ? ' · Extra lecture' : ''}
                                        {lecture.isRescheduled ? ' · Rescheduled for today' : ''}
                                    </p>
                                </div>

                                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexShrink: 0 }}>
                                    <LectureActionButton
                                        lecture={lecture}
                                        now={tickNow}
                                        timeZone={timetableData?.institutionTimezone}
                                        startingKey={startingKey}
                                        hasAssignedSubject={Boolean(assignedSubject)}
                                        onAction={handleTakeAttendance}
                                        compact
                                    />
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
