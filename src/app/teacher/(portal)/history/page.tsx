'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
    HistoryIcon,
    Download,
    Users,
    ArrowRight,
    RotateCcw,
} from '@/app/components/Icons';

interface HistoryAttendee {
    id: string;
    student_id: string;
    student_name: string;
    status?: string;
    marked_at: string;
}

interface HistorySession {
    id: string;
    title: string;
    subject: string;
    className: string;
    division: string;
    date: string;
    startTime: string;
    endTime: string;
    room: string;
    status: string;
    createdAt: string;
    presentCount: number;
    absentCount: number;
    totalRegistered: number;
    attendancePercentage: number;
    attendees: HistoryAttendee[];
}

export default function TeacherHistoryPage() {
    const router = useRouter();
    const [sessions, setSessions] = useState<HistorySession[]>([]);
    const [subjects, setSubjects] = useState<string[]>([]);
    const [classes, setClasses] = useState<string[]>([]);
    const [divisions, setDivisions] = useState<string[]>([]);

    const [dateFilter, setDateFilter] = useState('');
    const [subjectFilter, setSubjectFilter] = useState('all');
    const [classFilter, setClassFilter] = useState('all');
    const [divisionFilter, setDivisionFilter] = useState('all');
    const [expandedId, setExpandedId] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);

    const buildQuery = useCallback(() => {
        const params = new URLSearchParams();
        if (dateFilter) params.set('date', dateFilter);
        if (subjectFilter !== 'all') params.set('subject', subjectFilter);
        if (classFilter !== 'all') params.set('className', classFilter);
        if (divisionFilter !== 'all') params.set('division', divisionFilter);
        return params.toString();
    }, [dateFilter, subjectFilter, classFilter, divisionFilter]);

    const fetchHistory = useCallback(async () => {
        setLoading(true);
        try {
            const qs = buildQuery();
            const res = await fetch(`/api/teacher/history${qs ? `?${qs}` : ''}`, { cache: 'no-store' });
            if (res.status === 401) {
                router.push('/teacher/login');
                return;
            }
            const json = await res.json();
            setSessions(json.sessions || []);
            if (json.filters) {
                setSubjects(json.filters.subjects || []);
                setClasses(json.filters.classes || []);
                setDivisions(json.filters.divisions || []);
            }
        } finally {
            setLoading(false);
        }
    }, [buildQuery, router]);

    useEffect(() => {
        fetchHistory();
    }, [fetchHistory]);

    const handleExportCsv = () => {
        const qs = buildQuery();
        const url = `/api/teacher/history?format=csv${qs ? `&${qs}` : ''}`;
        window.location.href = url;
    };

    const handleResetFilters = () => {
        setDateFilter('');
        setSubjectFilter('all');
        setClassFilter('all');
        setDivisionFilter('all');
    };

    return (
        <div style={{ maxWidth: 1120, margin: '0 auto' }}>
            <div className="dashboard-header" style={{ marginBottom: 24 }}>
                <div>
                    <h1>Attendance History</h1>
                    <p className="dashboard-user-meta">
                        Filter past sessions by date, subject, class, or division and export CSV reports
                    </p>
                </div>
                <button type="button" className="btn btn-primary" onClick={handleExportCsv} disabled={sessions.length === 0}>
                    <Download size={16} />
                    Export CSV
                </button>
            </div>

            <div className="glass-card mb-32">
                <div className="grid-4">
                    <div className="input-group" style={{ marginTop: 0 }}>
                        <label htmlFor="hist-date">Date</label>
                        <input
                            id="hist-date"
                            type="date"
                            className="input"
                            value={dateFilter}
                            onChange={(e) => setDateFilter(e.target.value)}
                        />
                    </div>
                    <div className="input-group" style={{ marginTop: 0 }}>
                        <label htmlFor="hist-subject">Subject</label>
                        <select
                            id="hist-subject"
                            className="select"
                            value={subjectFilter}
                            onChange={(e) => setSubjectFilter(e.target.value)}
                        >
                            <option value="all">All Subjects</option>
                            {subjects.map((s) => (
                                <option key={s} value={s}>{s}</option>
                            ))}
                        </select>
                    </div>
                    <div className="input-group" style={{ marginTop: 0 }}>
                        <label htmlFor="hist-class">Class</label>
                        <select
                            id="hist-class"
                            className="select"
                            value={classFilter}
                            onChange={(e) => setClassFilter(e.target.value)}
                        >
                            <option value="all">All Classes</option>
                            {classes.map((c) => (
                                <option key={c} value={c}>{c}</option>
                            ))}
                        </select>
                    </div>
                    <div className="input-group" style={{ marginTop: 0 }}>
                        <label htmlFor="hist-div">Division</label>
                        <select
                            id="hist-div"
                            className="select"
                            value={divisionFilter}
                            onChange={(e) => setDivisionFilter(e.target.value)}
                        >
                            <option value="all">All Divisions</option>
                            {divisions.map((d) => (
                                <option key={d} value={d}>{d}</option>
                            ))}
                        </select>
                    </div>
                </div>
                {(dateFilter || subjectFilter !== 'all' || classFilter !== 'all' || divisionFilter !== 'all') && (
                    <div style={{ marginTop: 14, display: 'flex', justifyContent: 'flex-end' }}>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={handleResetFilters}>
                            <RotateCcw size={13} /> Clear Filters
                        </button>
                    </div>
                )}
            </div>

            {loading ? (
                <div className="loading-container">
                    <div className="spinner" />
                    <p>Loading attendance history...</p>
                </div>
            ) : sessions.length === 0 ? (
                <div className="empty-state">
                    <div className="empty-icon"><HistoryIcon size={36} /></div>
                    <h3>No attendance sessions found</h3>
                    <p>Start an attendance session from Today&apos;s Classes or My Timetable, or clear your filters.</p>
                </div>
            ) : (
                <div className="session-list">
                    {sessions.map((s) => {
                        const isExpanded = expandedId === s.id;
                        const presentList = s.attendees.filter((a) => a.status !== 'absent');
                        const absentList = s.attendees.filter((a) => a.status === 'absent');

                        return (
                            <div key={s.id} className="glass-card" style={{ padding: 20 }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
                                    <div>
                                        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                                            <span style={{ fontWeight: 700, fontSize: '1rem' }}>{s.subject || s.title}</span>
                                            {(s.className || s.division) && (
                                                <span style={{
                                                    fontSize: '0.72rem',
                                                    fontFamily: 'var(--font-mono)',
                                                    padding: '2px 8px',
                                                    borderRadius: 9999,
                                                    background: 'var(--bg-surface)',
                                                    border: '1px solid var(--border-primary)',
                                                }}>
                                                    {s.className} / Div {s.division}
                                                </span>
                                            )}
                                            <span className={`session-status ${s.status}`}>
                                                <span className="status-dot" />
                                                {s.status}
                                            </span>
                                        </div>
                                        <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: 4, fontFamily: 'var(--font-mono)' }}>
                                            {s.date}
                                            {s.startTime && s.endTime ? ` · ${s.startTime}–${s.endTime}` : ''}
                                            {s.room ? ` · ${s.room}` : ''}
                                        </p>
                                    </div>

                                    <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
                                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.82rem' }}>
                                            <span style={{ color: 'var(--accent-success)' }}>{s.presentCount} Present</span>
                                            {' · '}
                                            <span style={{ color: 'var(--accent-danger)' }}>{s.absentCount} Absent</span>
                                            {' · '}
                                            <span style={{ color: 'var(--accent-primary)' }}>{s.attendancePercentage}%</span>
                                        </div>
                                        <button
                                            type="button"
                                            className="btn btn-secondary btn-sm"
                                            onClick={() => setExpandedId(isExpanded ? null : s.id)}
                                        >
                                            <Users size={14} />
                                            {isExpanded ? 'Hide Roster' : 'View Students'}
                                        </button>
                                        <Link href={`/teacher/sessions/${s.id}`} className="btn btn-primary btn-sm">
                                            Open <ArrowRight size={14} />
                                        </Link>
                                    </div>
                                </div>

                                {isExpanded && (
                                    <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid var(--border-secondary)' }}>
                                        <div className="grid-2">
                                            <div>
                                                <h3 style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--accent-success)', marginBottom: 8 }}>
                                                    Present ({presentList.length})
                                                </h3>
                                                {presentList.length === 0 ? (
                                                    <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>No students marked present.</p>
                                                ) : (
                                                    <ul className="attendee-list">
                                                        {presentList.map((a) => (
                                                            <li key={a.id} className="attendee-item">
                                                                <div className="attendee-info">
                                                                    <span className="attendee-name">{a.student_name}</span>
                                                                    <span className="attendee-id">{a.student_id}</span>
                                                                </div>
                                                                <span className="attendee-time">
                                                                    {new Date(a.marked_at).toLocaleTimeString()}
                                                                </span>
                                                            </li>
                                                        ))}
                                                    </ul>
                                                )}
                                            </div>
                                            <div>
                                                <h3 style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--accent-danger)', marginBottom: 8 }}>
                                                    Absent ({absentList.length})
                                                </h3>
                                                {absentList.length === 0 ? (
                                                    <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                                                        {s.status === 'active'
                                                            ? 'Absent records are finalized when you close the session.'
                                                            : 'No absent students recorded.'}
                                                    </p>
                                                ) : (
                                                    <ul className="attendee-list">
                                                        {absentList.map((a) => (
                                                            <li key={a.id} className="attendee-item">
                                                                <div className="attendee-info">
                                                                    <span className="attendee-name">{a.student_name}</span>
                                                                    <span className="attendee-id">{a.student_id}</span>
                                                                </div>
                                                                <span className="status-badge absent">Absent</span>
                                                            </li>
                                                        ))}
                                                    </ul>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
