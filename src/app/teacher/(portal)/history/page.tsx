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
    BookOpen,
} from '@/app/components/Icons';
import { useTeacherPortal } from '../layout';

interface HistoryAttendee {
    id: string;
    student_id: string;
    student_name: string;
    status?: string;
    verification_method?: string;
    marked_at: string;
}

interface HistorySession {
    id: string;
    title: string;
    subject: string;
    subjectCode: string;
    className: string;
    division: string;
    date: string;
    startTime: string;
    endTime: string;
    room: string;
    status: string;
    openedAt: string | null;
    closedAt: string | null;
    createdAt: string;
    presentCount: number;
    absentCount: number;
    totalRegistered: number;
    attendancePercentage: number;
    attendees: HistoryAttendee[];
}

interface StudentAttendanceStat {
    studentId: string;
    fullName: string;
    className: string;
    division: string;
    presentCount: number;
    absentCount: number;
    validSessionsCount: number;
    attendancePercentage: number;
}

export default function TeacherHistoryPage() {
    const router = useRouter();
    const { teacher } = useTeacherPortal();

    const [studentStats, setStudentStats] = useState<StudentAttendanceStat[]>([]);
    const [sessions, setSessions] = useState<HistorySession[]>([]);
    const [classes, setClasses] = useState<string[]>([]);
    const [divisions, setDivisions] = useState<string[]>([]);
    const [assignedSubject, setAssignedSubject] = useState<{
        id: string;
        subjectName: string;
        subjectCode: string;
    } | null>(null);

    const [classFilter, setClassFilter] = useState('all');
    const [divisionFilter, setDivisionFilter] = useState('all');
    const [dateFilter, setDateFilter] = useState('');
    const [expandedId, setExpandedId] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);

    const buildQuery = useCallback(() => {
        const params = new URLSearchParams();
        if (classFilter !== 'all') params.set('className', classFilter);
        if (divisionFilter !== 'all') params.set('division', divisionFilter);
        if (dateFilter) params.set('date', dateFilter);
        return params.toString();
    }, [classFilter, divisionFilter, dateFilter]);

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
            setStudentStats(json.studentStats || []);
            setSessions(json.sessions || []);
            if (json.assignedSubject !== undefined) {
                setAssignedSubject(json.assignedSubject);
            }
            if (json.filters) {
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
        setClassFilter('all');
        setDivisionFilter('all');
        setDateFilter('');
    };

    const effectiveAssigned = assignedSubject ?? teacher?.assignedSubject ?? null;
    const hasFilters = classFilter !== 'all' || divisionFilter !== 'all' || Boolean(dateFilter);

    return (
        <div style={{ maxWidth: 1120, margin: '0 auto' }}>
            <div className="dashboard-header" style={{ marginBottom: 24 }}>
                <div>
                    <h1>Attendance History</h1>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 4 }}>
                        <p className="dashboard-user-meta" style={{ margin: 0 }}>
                            Class &amp; Division attendance percentages calculated from finalized sessions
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
                <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleExportCsv}
                    disabled={studentStats.length === 0 && sessions.length === 0}
                >
                    <Download size={16} />
                    Export CSV
                </button>
            </div>

            {/* Required Filters: Class, Division, Date only (no Subject filter) */}
            <div className="glass-card mb-32">
                <div className="grid-3">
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
                </div>
                {hasFilters && (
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
            ) : (
                <>
                    {/* Student Attendance Summary Table */}
                    <div className="section-header-row" style={{ marginTop: 0 }}>
                        <h2 className="section-title">Student Attendance Summary ({studentStats.length})</h2>
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                            Only opened &amp; finalized sessions count toward percentages
                        </span>
                    </div>

                    {studentStats.length === 0 ? (
                        <div className="empty-state mb-32">
                            <div className="empty-icon"><Users size={34} /></div>
                            <h3>No students found for this filter</h3>
                            <p>Select another Class or Division, or clear filters to inspect all cohorts.</p>
                        </div>
                    ) : (
                        <div className="data-table-wrap mb-32">
                            <table className="data-table">
                                <thead>
                                    <tr>
                                        <th>Student ID</th>
                                        <th>Student Name</th>
                                        <th>Class</th>
                                        <th>Division</th>
                                        <th>Present / Valid</th>
                                        <th>Attendance Percentage</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {studentStats.map((stu) => {
                                        const hasSessions = stu.validSessionsCount > 0;
                                        const isLow = hasSessions && stu.attendancePercentage < 75;
                                        return (
                                            <tr key={stu.studentId}>
                                                <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: 'var(--accent-primary)' }}>
                                                    {stu.studentId}
                                                </td>
                                                <td style={{ fontWeight: 500 }}>{stu.fullName}</td>
                                                <td>{stu.className}</td>
                                                <td style={{ fontFamily: 'var(--font-mono)' }}>{stu.division}</td>
                                                <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.84rem' }}>
                                                    {stu.presentCount} / {stu.validSessionsCount}
                                                </td>
                                                <td style={{ minWidth: 165 }}>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                                                        <span style={{
                                                            fontFamily: 'var(--font-mono)',
                                                            fontWeight: 700,
                                                            color: !hasSessions
                                                                ? 'var(--text-muted)'
                                                                : isLow
                                                                    ? 'var(--accent-danger)'
                                                                    : 'var(--accent-primary)',
                                                        }}>
                                                            {hasSessions ? `${stu.attendancePercentage}%` : '0%'}
                                                        </span>
                                                    </div>
                                                    <div className="progress-track" style={{ marginTop: 5, height: 6 }}>
                                                        <div
                                                            className={`progress-fill ${isLow ? 'danger' : ''}`}
                                                            style={{ width: `${Math.min(100, stu.attendancePercentage)}%` }}
                                                        />
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {/* Individual Lecture Sessions Inspection */}
                    <div className="section-header-row">
                        <h2 className="section-title">Lecture Attendance Sessions ({sessions.length})</h2>
                    </div>

                    {sessions.length === 0 ? (
                        <div className="empty-state">
                            <div className="empty-icon"><HistoryIcon size={36} /></div>
                            <h3>No attendance sessions found</h3>
                            <p>Unopened lectures do not create attendance records. Open attendance during a scheduled lecture to record check-ins.</p>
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
                                                    <span style={{ fontWeight: 700, fontSize: '1rem' }}>
                                                        {s.subject || s.title}
                                                        {s.subjectCode ? ` (${s.subjectCode})` : ''}
                                                    </span>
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
                                                    {s.room ? ` · Room ${s.room}` : ''}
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
                                                    {isExpanded ? 'Hide Students' : 'View Students'}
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
                                                                            <span className="attendee-id">
                                                                                {a.student_id}
                                                                                {a.verification_method ? ` · ${a.verification_method}` : ''}
                                                                            </span>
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
                                                                    ? 'Absent records are finalized when the session closes.'
                                                                    : 'No absent students recorded.'}
                                                            </p>
                                                        ) : (
                                                            <ul className="attendee-list">
                                                                {absentList.map((a) => (
                                                                    <li key={a.id} className="attendee-item">
                                                                        <div className="attendee-info">
                                                                            <span className="attendee-name">{a.student_name}</span>
                                                                            <span className="attendee-id">
                                                                                {a.student_id}
                                                                                {a.verification_method ? ` · ${a.verification_method}` : ''}
                                                                            </span>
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
                </>
            )}
        </div>
    );
}
