'use client';

import { Suspense, useState, useEffect } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ClipboardCheck, CircleCheck, XCircle, AlertTriangle, Home, Check } from '../../components/Icons';

interface SessionInfo {
    id: string;
    title: string;
    description: string;
    status: string;
    expires_at: string | null;
}

function getOrCreateDeviceId(): string {
    if (typeof window === 'undefined') return '';
    const storageKey = 'attendx_device_id';
    try {
        let existing = window.localStorage.getItem(storageKey);
        if (!existing || existing.length < 8) {
            existing = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
                ? crypto.randomUUID()
                : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
            window.localStorage.setItem(storageKey, existing);
        }
        return existing;
    } catch {
        return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    }
}

function AttendContent() {
    const params = useParams();
    const searchParams = useSearchParams();
    const sessionId = params.id as string;
    const qrToken = searchParams.get('t') || '';

    const [session, setSession] = useState<SessionInfo | null>(null);
    const [studentName, setStudentName] = useState('');
    const [studentId, setStudentId] = useState('');
    const [pin, setPin] = useState('');
    const [deviceId, setDeviceId] = useState('');
    const [challengeToken, setChallengeToken] = useState('');
    const [qrGateError, setQrGateError] = useState('');
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [success, setSuccess] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        let cancelled = false;

        (async () => {
            try {
                const res = await fetch(`/api/sessions/${sessionId}`);
                if (!res.ok) {
                    if (!cancelled) setLoading(false);
                    return;
                }
                const data = await res.json();
                if (cancelled) return;
                setSession(data.session);

                if (data.session?.status === 'active') {
                    if (!qrToken) {
                        setQrGateError('A live QR scan is required. Scan the QR code displayed by your instructor.');
                        setLoading(false);
                        return;
                    }

                    const devId = getOrCreateDeviceId();
                    setDeviceId(devId);

                    const API_URL = process.env.NEXT_PUBLIC_SECURE_API_URL || 'http://localhost:5000';
                    const challengeRes = await fetch(`${API_URL}/api/v1/attendance/challenge`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            sessionId,
                            qrToken,
                            deviceId: devId,
                        }),
                    });

                    const challengeData = await challengeRes.json().catch(() => ({}));
                    if (!cancelled) {
                        if (!challengeRes.ok || !challengeData.challengeToken) {
                            setQrGateError(challengeData.message || challengeData.error || 'QR code expired. Scan the live QR code on screen.');
                        } else {
                            setChallengeToken(challengeData.challengeToken);
                        }
                    }
                }
            } catch {
                if (!cancelled) {
                    setQrGateError('Could not verify QR session. Check your connection and re-scan.');
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [sessionId, qrToken]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setSubmitting(true);

        try {
            const API_URL = process.env.NEXT_PUBLIC_SECURE_API_URL || 'http://localhost:5000';

            const res = await fetch(`${API_URL}/api/v1/attendance/mark`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    studentName,
                    studentId,
                    sessionId,
                    pin: pin.trim(),
                    deviceId,
                    challengeToken,
                }),
            });

            const data = await res.json().catch(() => ({}));

            if (!res.ok) {
                setError(data.message || data.error || 'Failed to mark attendance.');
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
                <p>Verifying session...</p>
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

                {session.status === 'active' && qrGateError && (
                    <div className="alert alert-error">
                        <span className="alert-icon"><AlertTriangle size={16} /></span>
                        {qrGateError}
                    </div>
                )}

                {session.status === 'active' && !qrGateError && challengeToken && (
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
                            <div className="input-group">
                                <label htmlFor="classroom-pin">Classroom PIN</label>
                                <input
                                    id="classroom-pin"
                                    className="input"
                                    type="text"
                                    inputMode="numeric"
                                    pattern="\d{4}"
                                    maxLength={4}
                                    placeholder="4-digit PIN on screen"
                                    value={pin}
                                    onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                                    required
                                    style={{ fontFamily: 'var(--font-mono)', letterSpacing: '0.2em' }}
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

export default function AttendPage() {
    return (
        <Suspense
            fallback={
                <div className="loading-container">
                    <div className="spinner"></div>
                    <p>Loading session...</p>
                </div>
            }
        >
            <AttendContent />
        </Suspense>
    );
}
