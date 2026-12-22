'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Plus, Users, Calendar, Inbox, ArrowRight, Trash2, AlertTriangle, BookOpen } from '@/app/components/Icons';

interface Session {
    id: string;
    title: string;
    subject?: string;
    description: string;
    target_class?: string;
    target_division?: string;
    target_department?: string;
    target_course?: string;
    status: string;
    attendee_count: number;
    created_at: string;
    expires_at: string | null;
}

interface FilterOptions {
    classes: string[];
    divisions: string[];
    departments: string[];
    courses: string[];
}

interface UserInfo {
    userId: string;
    email: string;
    name: string;
}

function formatTargetScope(s: Session): string {
    const parts = [
        s.target_course,
        s.target_department,
        s.target_class,
        s.target_division ? `Div ${s.target_division}` : '',
    ].filter(Boolean);
    return parts.length > 0 ? parts.join(' / ') : '';
}

export default function DashboardPage() {
    const [sessions, setSessions] = useState<Session[]>([]);
    const [filterOptions, setFilterOptions] = useState<FilterOptions>({
        classes: [],
        divisions: [],
        departments: [],
        courses: [],
    });
    const [user, setUser] = useState<UserInfo | null>(null);
    const [loading, setLoading] = useState(true);
    const [showModal, setShowModal] = useState(false);
    const [showClearAllModal, setShowClearAllModal] = useState(false);
    const [clearingAll, setClearingAll] = useState(false);
    const [clearError, setClearError] = useState('');

    const [newTitle, setNewTitle] = useState('');
    const [newSubject, setNewSubject] = useState('');
    const [newDesc, setNewDesc] = useState('');
    const [newExpiry, setNewExpiry] = useState('60');
    const [targetClass, setTargetClass] = useState('');
    const [targetDivision, setTargetDivision] = useState('');
    const [targetDepartment, setTargetDepartment] = useState('');
    const [targetCourse, setTargetCourse] = useState('');
    const [creating, setCreating] = useState(false);
    const router = useRouter();

    const fetchData = useCallback(async () => {
        try {
            const sessionsRes = await fetch('/api/sessions');

            if (!sessionsRes.ok) {
                router.push('/login');
                return;
            }

            const sessionsData = await sessionsRes.json();
            if (sessionsData.user) setUser(sessionsData.user);
            setSessions(sessionsData.sessions || []);
            if (sessionsData.filterOptions) {
                setFilterOptions(sessionsData.filterOptions);
            }
        } catch {
            router.push('/login');
        } finally {
            setLoading(false);
        }
    }, [router]);

    useEffect(() => { fetchData(); }, [fetchData]);

    const handleCreateSession = async (e: React.FormEvent) => {
        e.preventDefault();
        setCreating(true);
        try {
            const res = await fetch('/api/sessions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    title: newTitle,
                    subject: newSubject,
                    description: newDesc,
                    expiresInMinutes: parseInt(newExpiry) || null,
                    targetClass,
                    targetDivision,
                    targetDepartment,
                    targetCourse,
                }),
            });
            if (res.ok) {
                setShowModal(false);
                setNewTitle('');
                setNewSubject('');
                setNewDesc('');
                setNewExpiry('60');
                setTargetClass('');
                setTargetDivision('');
                setTargetDepartment('');
                setTargetCourse('');
                fetchData();
            }
        } finally {
            setCreating(false);
        }
    };

    const handleClearAllSessions = async () => {
        setClearError('');
        setClearingAll(true);
        try {
            const res = await fetch('/api/sessions', { method: 'DELETE' });
            const data = await res.json();
            if (!res.ok) {
                setClearError(data.error || 'Failed to clear sessions.');
                return;
            }
            setShowClearAllModal(false);
            setSessions([]);
            fetchData();
        } catch {
            setClearError('Failed to clear sessions.');
        } finally {
            setClearingAll(false);
        }
    };

    if (loading) {
        return (
            <div className="loading-container" style={{ minHeight: '100vh' }}>
                <div className="spinner"></div>
                <p>Loading dashboard...</p>
            </div>
        );
    }

    const activeSessions = sessions.filter(s => s.status === 'active');
    const totalAttendees = sessions.reduce((sum, s) => sum + s.attendee_count, 0);

    return (
        <>
            <div className="page-container">
                <div className="container">
                    <div className="dashboard-header">
                        <div>
                            <h1>Admin Sessions</h1>
                            {user?.name && <p className="dashboard-user-meta">{user.name}</p>}
                        </div>
                        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                            <Link href="/dashboard/students" className="btn btn-secondary">
                                <Users size={16} />
                                Student Registry
                            </Link>
                            <Link href="/dashboard/subjects" className="btn btn-secondary">
                                <BookOpen size={16} />
                                Subjects
                            </Link>
                            <Link href="/dashboard/teachers" className="btn btn-secondary">
                                <BookOpen size={16} />
                                Teachers
                            </Link>
                            <button className="btn btn-primary" onClick={() => setShowModal(true)}>
                                <span className="btn-icon"><Plus size={16} /></span>
                                New Session
                            </button>
                        </div>
                    </div>

                    <div className="metric-strip mb-32">
                        <div className="metric-cell">
                            <div className="metric-value">{sessions.length}</div>
                            <div className="metric-label">Total sessions</div>
                        </div>
                        <div className="metric-cell">
                            <div className="metric-value emerald">{activeSessions.length}</div>
                            <div className="metric-label">Active</div>
                        </div>
                        <div className="metric-cell">
                            <div className="metric-value">{totalAttendees}</div>
                            <div className="metric-label">Check-ins</div>
                        </div>
                        <div className="metric-cell">
                            <div className="metric-value">{sessions.length > 0 ? Math.round(totalAttendees / sessions.length) : 0}</div>
                            <div className="metric-label">Avg per session</div>
                        </div>
                    </div>

                    <div className="section-header-row">
                        <h2 className="section-title">Recent Sessions</h2>
                        {sessions.length > 0 && (
                            <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() => {
                                    setClearError('');
                                    setShowClearAllModal(true);
                                }}
                            >
                                <Trash2 size={14} />
                                Clear All
                            </button>
                        )}
                    </div>

                    {sessions.length === 0 ? (
                        <div className="empty-state">
                            <div className="empty-icon">
                                <Inbox size={36} />
                            </div>
                            <h3>No sessions</h3>
                            <p>Create an attendance session to generate a rotating QR code.</p>
                            <button className="btn btn-primary mt-16" onClick={() => setShowModal(true)}>
                                <span className="btn-icon"><Plus size={16} /></span>
                                New Session
                            </button>
                        </div>
                    ) : (
                        <div className="session-list">
                            {sessions.map((session) => {
                                const scopeLabel = formatTargetScope(session);
                                return (
                                    <Link href={`/dashboard/sessions/${session.id}`} key={session.id} className="session-row">
                                        <div className="session-row-main">
                                            <div className="session-row-title-line">
                                                <span className="session-row-title">{session.title}</span>
                                                {session.subject && (
                                                    <span style={{
                                                        fontSize: '0.72rem',
                                                        fontFamily: 'var(--font-mono)',
                                                        padding: '2px 8px',
                                                        borderRadius: 9999,
                                                        background: 'var(--accent-primary-muted)',
                                                        color: 'var(--accent-primary)',
                                                    }}>
                                                        {session.subject}
                                                    </span>
                                                )}
                                                {scopeLabel && (
                                                    <span style={{
                                                        fontSize: '0.72rem',
                                                        fontFamily: 'var(--font-mono)',
                                                        padding: '2px 8px',
                                                        borderRadius: 9999,
                                                        background: 'var(--bg-surface)',
                                                        color: 'var(--text-secondary)',
                                                        border: '1px solid var(--border-primary)',
                                                    }}>
                                                        {scopeLabel}
                                                    </span>
                                                )}
                                                <span className={`session-status ${session.status}`}>
                                                    <span className="status-dot" />
                                                    {session.status}
                                                </span>
                                            </div>
                                            {session.description && (
                                                <p className="session-row-desc">{session.description}</p>
                                            )}
                                        </div>
                                        <div className="session-row-meta">
                                            <span>
                                                <Users size={14} />
                                                {session.attendee_count}
                                            </span>
                                            <span>
                                                <Calendar size={14} />
                                                {new Date(session.created_at).toLocaleDateString()}
                                            </span>
                                        </div>
                                    </Link>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>

            {showModal && (
                <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setShowModal(false); }}>
                    <div className="modal" style={{ maxWidth: 540 }}>
                        <h2>New Session</h2>
                        <form onSubmit={handleCreateSession}>
                            <div className="profile-form-row">
                                <div className="input-group" style={{ marginTop: 0 }}>
                                    <label htmlFor="session-title">Session Title</label>
                                    <input
                                        id="session-title"
                                        className="input"
                                        type="text"
                                        placeholder="CS101 Lecture 5"
                                        value={newTitle}
                                        onChange={(e) => setNewTitle(e.target.value)}
                                        required
                                    />
                                </div>
                                <div className="input-group" style={{ marginTop: 0 }}>
                                    <label htmlFor="session-subject">Subject</label>
                                    <input
                                        id="session-subject"
                                        className="input"
                                        type="text"
                                        placeholder="Data Structures"
                                        value={newSubject}
                                        onChange={(e) => setNewSubject(e.target.value)}
                                    />
                                </div>
                            </div>

                            <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--border-secondary)' }}>
                                <p style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 10 }}>
                                    Target Class / Cohort (leave blank for all students)
                                </p>
                                <div className="profile-form-row">
                                    <div className="input-group" style={{ marginTop: 0 }}>
                                        <label htmlFor="target-class">Class</label>
                                        <input
                                            id="target-class"
                                            list="registry-classes"
                                            className="input"
                                            placeholder="All classes"
                                            value={targetClass}
                                            onChange={(e) => setTargetClass(e.target.value)}
                                        />
                                        <datalist id="registry-classes">
                                            {filterOptions.classes.map((c) => <option key={c} value={c} />)}
                                        </datalist>
                                    </div>
                                    <div className="input-group" style={{ marginTop: 0 }}>
                                        <label htmlFor="target-division">Division</label>
                                        <input
                                            id="target-division"
                                            list="registry-divisions"
                                            className="input"
                                            placeholder="All divisions"
                                            value={targetDivision}
                                            onChange={(e) => setTargetDivision(e.target.value)}
                                        />
                                        <datalist id="registry-divisions">
                                            {filterOptions.divisions.map((d) => <option key={d} value={d} />)}
                                        </datalist>
                                    </div>
                                </div>
                                <div className="profile-form-row" style={{ marginTop: 12 }}>
                                    <div className="input-group" style={{ marginTop: 0 }}>
                                        <label htmlFor="target-department">Department</label>
                                        <input
                                            id="target-department"
                                            list="registry-departments"
                                            className="input"
                                            placeholder="All departments"
                                            value={targetDepartment}
                                            onChange={(e) => setTargetDepartment(e.target.value)}
                                        />
                                        <datalist id="registry-departments">
                                            {filterOptions.departments.map((d) => <option key={d} value={d} />)}
                                        </datalist>
                                    </div>
                                    <div className="input-group" style={{ marginTop: 0 }}>
                                        <label htmlFor="target-course">Course</label>
                                        <input
                                            id="target-course"
                                            list="registry-courses"
                                            className="input"
                                            placeholder="All courses"
                                            value={targetCourse}
                                            onChange={(e) => setTargetCourse(e.target.value)}
                                        />
                                        <datalist id="registry-courses">
                                            {filterOptions.courses.map((c) => <option key={c} value={c} />)}
                                        </datalist>
                                    </div>
                                </div>
                            </div>

                            <div className="profile-form-row" style={{ marginTop: 14 }}>
                                <div className="input-group" style={{ marginTop: 0 }}>
                                    <label htmlFor="session-desc">Description (optional)</label>
                                    <input
                                        id="session-desc"
                                        className="input"
                                        type="text"
                                        placeholder="Room or topic"
                                        value={newDesc}
                                        onChange={(e) => setNewDesc(e.target.value)}
                                    />
                                </div>
                                <div className="input-group" style={{ marginTop: 0 }}>
                                    <label htmlFor="session-expiry">Auto-expire (minutes)</label>
                                    <input
                                        id="session-expiry"
                                        className="input"
                                        type="number"
                                        placeholder="60"
                                        value={newExpiry}
                                        onChange={(e) => setNewExpiry(e.target.value)}
                                        min="1"
                                    />
                                </div>
                            </div>
                            <div className="modal-actions">
                                <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>
                                    Cancel
                                </button>
                                <button type="submit" className="btn btn-primary" disabled={creating}>
                                    {creating ? 'Creating...' : (
                                        <>
                                            Create Session
                                            <span className="btn-icon"><ArrowRight size={15} /></span>
                                        </>
                                    )}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {showClearAllModal && (
                <div
                    className="modal-overlay"
                    onClick={(e) => {
                        if (e.target === e.currentTarget && !clearingAll) setShowClearAllModal(false);
                    }}
                >
                    <div className="modal" style={{ maxWidth: 440 }}>
                        <h2>Clear All Sessions</h2>
                        <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                            Are you sure you want to permanently delete all <strong>{sessions.length}</strong> session{sessions.length === 1 ? '' : 's'} and their attendance records? This action cannot be undone.
                        </p>
                        {clearError && (
                            <div className="alert alert-error" style={{ marginTop: 16, marginBottom: 0 }}>
                                <span className="alert-icon"><AlertTriangle size={16} /></span>
                                {clearError}
                            </div>
                        )}
                        <div className="modal-actions">
                            <button
                                type="button"
                                className="btn btn-secondary"
                                onClick={() => setShowClearAllModal(false)}
                                disabled={clearingAll}
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                className="btn btn-danger"
                                onClick={handleClearAllSessions}
                                disabled={clearingAll}
                            >
                                <Trash2 size={14} />
                                {clearingAll ? 'Clearing...' : 'Clear All'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
