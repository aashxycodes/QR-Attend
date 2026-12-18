'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Plus, Users, Calendar, Inbox, ArrowRight } from '@/app/components/Icons';

interface Session {
    id: string;
    title: string;
    subject?: string;
    description: string;
    status: string;
    attendee_count: number;
    created_at: string;
    expires_at: string | null;
}

interface UserInfo {
    userId: string;
    email: string;
    name: string;
}

export default function DashboardPage() {
    const [sessions, setSessions] = useState<Session[]>([]);
    const [user, setUser] = useState<UserInfo | null>(null);
    const [loading, setLoading] = useState(true);
    const [showModal, setShowModal] = useState(false);
    const [newTitle, setNewTitle] = useState('');
    const [newSubject, setNewSubject] = useState('');
    const [newDesc, setNewDesc] = useState('');
    const [newExpiry, setNewExpiry] = useState('60');
    const [creating, setCreating] = useState(false);
    const router = useRouter();

    const fetchData = useCallback(async () => {
        try {
            const [userRes, sessionsRes] = await Promise.all([
                fetch('/api/auth/me'),
                fetch('/api/sessions'),
            ]);

            if (!userRes.ok) {
                router.push('/login');
                return;
            }

            const userData = await userRes.json();
            const sessionsData = await sessionsRes.json();
            setUser(userData.user);
            setSessions(sessionsData.sessions || []);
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
                }),
            });
            if (res.ok) {
                setShowModal(false);
                setNewTitle('');
                setNewSubject('');
                setNewDesc('');
                setNewExpiry('60');
                fetchData();
            }
        } finally {
            setCreating(false);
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
                            {sessions.map((session) => (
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
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {showModal && (
                <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setShowModal(false); }}>
                    <div className="modal">
                        <h2>New Session</h2>
                        <form onSubmit={handleCreateSession}>
                            <div className="input-group">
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
                            <div className="input-group">
                                <label htmlFor="session-subject">Subject</label>
                                <input
                                    id="session-subject"
                                    className="input"
                                    type="text"
                                    placeholder="Data Structures & Algorithms"
                                    value={newSubject}
                                    onChange={(e) => setNewSubject(e.target.value)}
                                />
                            </div>
                            <div className="input-group">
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
                            <div className="input-group">
                                <label htmlFor="session-expiry">Auto-expire after (minutes)</label>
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
        </>
    );
}
