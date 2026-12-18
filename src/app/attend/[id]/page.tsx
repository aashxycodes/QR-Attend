'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ClipboardCheck, CircleCheck, XCircle, AlertTriangle, Home, Check } from '../../components/Icons';

interface SessionInfo {
    id: string;
    title: string;
    description: string;
    status: string;
    expires_at: string | null;
}

export default function AttendPage() {
    const params = useParams();
    const sessionId = params.id as string;
    const [session, setSession] = useState<SessionInfo | null>(null);
    const [studentName, setStudentName] = useState('');
    const [studentId, setStudentId] = useState('');
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [success, setSuccess] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        (async () => {
            try {
                const res = await fetch(`/api/sessions/${sessionId}`);
                if (res.ok) {
                    const data = await res.json();
                    setSession(data.session);
                }
            } catch { } finally {
                setLoading(false);
            }
        })();
    }, [sessionId]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setSubmitting(true);

        try {
            const API_URL = process.env.NEXT_PUBLIC_SECURE_API_URL || 'http://localhost:5000';

            const rawFingerprint = navigator.userAgent + (window.screen ? window.screen.width : '');
            const deviceFingerprint = btoa(rawFingerprint);

            const res = await fetch(`${API_URL}/api/v1/attendance/mark`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    studentName,
                    studentId,
                    sessionId,
                    deviceFingerprint
                }),
            });

            const data = await res.json().catch(() => ({}));

            if (!res.ok) {
                setError(data.message || data.error || 'Failed to mark attendance. Session may be invalid or already submitted.');
                return;
            }

            setSuccess(true);
        } catch (err) {
            console.error(err);
            setError('Network error. Verify your connection and session status.');
        } finally {
            setSubmitting(false);
        }
    };

    if (loading) {
        return (
            <div className="loading-container">
                <div className="spinner"></div>
                <p>Loading session...</p>
            </div>
        );
    }

    if (!session) {
        return (
            <div className="attend-page">
                <div className="attend-card">
                    <div style={{ color: 'var(--accent-danger)', marginBottom: 16 }}>
                        <XCircle size={32} />
                    </div>
                    <h1>Session not found</h1>
                    <p style={{ color: 'var(--text-secondary)', marginTop: 8, fontSize: '0.9rem' }}>
                        This attendance session does not exist or has been removed.
                    </p>
                    <Link href="/" className="btn btn-secondary mt-24">
                        <Home size={15} />
                        Go Home
                    </Link>
                </div>
            </div>
        );
    }

    if (success) {
        return (
            <div className="attend-page">
                <div className="attend-card">
                    <div style={{ color: 'var(--accent-success)', marginBottom: 16 }}>
                        <CircleCheck size={32} />
                    </div>
                    <h1>Attendance recorded</h1>
                    <p style={{ color: 'var(--text-secondary)', marginTop: 6, fontSize: '0.9375rem' }}>
                        {session.title}
                    </p>
                    <div className="attend-receipt">
                        <p style={{ fontSize: '0.9375rem', color: 'var(--text-primary)', fontWeight: 600 }}>
                            {studentName}
                        </p>
                        <p style={{ fontSize: '0.8125rem', color: 'var(--text-muted)', marginTop: 4, fontFamily: 'var(--font-mono)' }}>
                            ID: {studentId} / {new Date().toLocaleString()}
                        </p>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="attend-page">
            <div className="attend-card">
                <div style={{ marginBottom: 28 }}>
                    <Link href="/" className="navbar-brand" style={{ marginBottom: 24, display: 'inline-flex' }}>
                        <span className="brand-icon"><ClipboardCheck size={15} color="#fff" /></span>
                        <span className="brand-name">Attend<span className="brand-accent">X</span></span>
                    </Link>
                    <h1>Mark attendance</h1>
                    <p className="session-title">{session.title}</p>
                    {session.description && (
                        <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', marginTop: 6 }}>
                            {session.description}
                        </p>
                    )}
                </div>

                {session.status !== 'active' && (
                    <div className="alert alert-error">
                        <span className="alert-icon"><AlertTriangle size={16} /></span>
                        This session is closed and no longer accepting check-ins.
                    </div>
                )}

                {session.status === 'active' && (
                    <>
                        {error && (
                            <div className="alert alert-error">
                                <span className="alert-icon"><AlertTriangle size={16} /></span>
                                {error}
                            </div>
                        )}

                        <form onSubmit={handleSubmit}>
                            <div className="input-group">
                                <label htmlFor="student-name">Full name</label>
                                <input
                                    id="student-name"
                                    className="input"
                                    type="text"
                                    placeholder="Enter your full name"
                                    value={studentName}
                                    onChange={(e) => setStudentName(e.target.value)}
                                    required
                                    autoFocus
                                />
                            </div>
                            <div className="input-group">
                                <label htmlFor="student-id">Student ID</label>
                                <input
                                    id="student-id"
                                    className="input"
                                    type="text"
                                    placeholder="Enter your student ID"
                                    value={studentId}
                                    onChange={(e) => setStudentId(e.target.value)}
                                    required
                                />
                            </div>
                            <button
                                type="submit"
                                className="btn btn-primary w-full"
                                style={{ marginTop: 24 }}
                                disabled={submitting}
                            >
                                {submitting ? (
                                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                        <span className="spinner" style={{ width: '16px', height: '16px', borderWidth: '2px' }} />
                                        Submitting...
                                    </span>
                                ) : (
                                    <>
                                        <Check size={16} />
                                        Mark Attendance
                                    </>
                                )}
                            </button>
                        </form>
                    </>
                )}
            </div>
        </div>
    );
}
