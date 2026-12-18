'use client';

import { Suspense, useState, useEffect } from 'react';
import { useParams, useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { ClipboardCheck, CircleCheck, XCircle, AlertTriangle, Home, ArrowRight } from '../../components/Icons';

interface SessionInfo {
    id: string;
    title: string;
    subject?: string;
    description: string;
    status: string;
}

function getOrCreateDeviceId(): string {
    if (typeof window === 'undefined') return '';
    const key = 'attendx_device_id';
    try {
        let existing = window.localStorage.getItem(key);
        if (!existing || existing.length < 8) {
            existing = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
                ? crypto.randomUUID()
                : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
            window.localStorage.setItem(key, existing);
        }
        return existing;
    } catch {
        return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    }
}

function AttendContent() {
    const params = useParams();
    const searchParams = useSearchParams();
    const router = useRouter();
    const sessionId = params.id as string;
    const qrToken = searchParams.get('t') || '';

    const [session, setSession] = useState<SessionInfo | null>(null);
    const [studentInfo, setStudentInfo] = useState<{ studentId: string; fullName: string } | null>(null);
    const [loading, setLoading] = useState(true);
    const [success, setSuccess] = useState(false);
    const [error, setError] = useState('');
    const [requiresLogin, setRequiresLogin] = useState(false);

    useEffect(() => {
        let cancelled = false;

        (async () => {
            try {
                const [sessionRes, authRes] = await Promise.all([
                    fetch(`/api/sessions/${sessionId}`),
                    fetch('/api/student/auth/me', { cache: 'no-store' }),
                ]);

                if (sessionRes.ok && !cancelled) {
                    const sData = await sessionRes.json();
                    setSession(sData.session);
                }

                if (!authRes.ok) {
                    if (!cancelled) {
                        setRequiresLogin(true);
                        setLoading(false);
                    }
                    return;
                }

                const authJson = await authRes.json();
                if (!authJson.student || !authJson.backendAuthToken) {
                    if (!cancelled) {
                        setRequiresLogin(true);
                        setLoading(false);
                    }
                    return;
                }

                if (!cancelled) setStudentInfo(authJson.student);

                if (!qrToken) {
                    if (!cancelled) {
                        setError('A live QR scan is required. Open Scan QR Attendance in your student portal.');
                        setLoading(false);
                    }
                    return;
                }

                const API_URL = process.env.NEXT_PUBLIC_SECURE_API_URL || 'http://localhost:5000';
                const markRes = await fetch(`${API_URL}/api/v1/attendance/mark`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${authJson.backendAuthToken}`,
                    },
                    body: JSON.stringify({
                        sessionId,
                        qrToken,
                        deviceId: getOrCreateDeviceId(),
                    }),
                });

                const markData = await markRes.json().catch(() => ({}));
                if (!cancelled) {
                    if (!markRes.ok) {
                        setError(markData.message || markData.error || 'Could not verify attendance.');
                    } else {
                        setSuccess(true);
                    }
                }
            } catch {
                if (!cancelled) {
                    setError('Network error while verifying QR code.');
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();

        return () => { cancelled = true; };
    }, [sessionId, qrToken]);

    if (loading) {
        return (
            <div className="loading-container">
                <div className="spinner"></div>
                <p>Verifying student session and QR code...</p>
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

    if (requiresLogin) {
        const currentTarget = `/attend/${sessionId}${qrToken ? `?t=${encodeURIComponent(qrToken)}` : ''}`;
        return (
            <div className="attend-page">
                <div className="attend-card">
                    <Link href="/" className="navbar-brand" style={{ marginBottom: 24, display: 'inline-flex' }}>
                        <span className="brand-icon"><ClipboardCheck size={15} color="#fff" /></span>
                        <span className="brand-name">Attend<span className="brand-accent">X</span></span>
                    </Link>
                    <h1>Student Login Required</h1>
                    <p className="session-title">{session.title}</p>
                    <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: 10 }}>
                        Sign in to your verified student account so attendance is recorded exclusively under your authenticated Student ID.
                    </p>
                    <button
                        type="button"
                        className="btn btn-primary w-full mt-24"
                        onClick={() => router.push(`/student/login?redirect=${encodeURIComponent(currentTarget)}`)}
                    >
                        Sign In to Mark Attendance
                        <ArrowRight size={15} />
                    </button>
                </div>
            </div>
        );
    }

    if (success && studentInfo) {
        return (
            <div className="attend-page">
                <div className="attend-card">
                    <div style={{ color: 'var(--accent-success)', marginBottom: 16 }}>
                        <CircleCheck size={34} />
                    </div>
                    <h1>Marked Present</h1>
                    <p className="session-title">{session.title}</p>
                    <div className="attend-receipt">
                        <p style={{ fontSize: '0.95rem', fontWeight: 600 }}>{studentInfo.fullName}</p>
                        <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: 4, fontFamily: 'var(--font-mono)' }}>
                            {studentInfo.studentId} / {new Date().toLocaleString()}
                        </p>
                    </div>
                    <Link href="/student/dashboard" className="btn btn-primary w-full mt-24">
                        Go to Student Dashboard
                        <ArrowRight size={15} />
                    </Link>
                </div>
            </div>
        );
    }

    return (
        <div className="attend-page">
            <div className="attend-card">
                <Link href="/student/dashboard" className="navbar-brand" style={{ marginBottom: 24, display: 'inline-flex' }}>
                    <span className="brand-icon"><ClipboardCheck size={15} color="#fff" /></span>
                    <span className="brand-name">Attend<span className="brand-accent">X</span></span>
                </Link>
                <h1>Check-in Status</h1>
                <p className="session-title">{session.title}</p>
                {error && (
                    <div className="alert alert-error mt-16">
                        <span className="alert-icon"><AlertTriangle size={16} /></span>
                        {error}
                    </div>
                )}
                <Link href="/student/scan" className="btn btn-primary w-full mt-16">
                    Open QR Scanner
                </Link>
            </div>
        </div>
    );
}

export default function AttendPage() {
    return (
        <Suspense fallback={<div className="loading-container"><div className="spinner" /><p>Loading session...</p></div>}>
            <AttendContent />
        </Suspense>
    );
}
