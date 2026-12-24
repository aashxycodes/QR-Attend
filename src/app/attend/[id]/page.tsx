'use client';

import { Suspense, useState, useEffect, useCallback } from 'react';
import { useParams, useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
    ClipboardCheck,
    CircleCheck,
    XCircle,
    AlertTriangle,
    Home,
    ArrowRight,
    Sparkles,
} from '../../components/Icons';
import FaceBiometricModal from '@/app/components/FaceBiometricModal';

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
    const [studentInfo, setStudentInfo] = useState<{
        studentId: string;
        fullName: string;
        hasFaceId?: boolean;
    } | null>(null);
    const [qrGrantToken, setQrGrantToken] = useState('');
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [faceModalMode, setFaceModalMode] = useState<'register' | 'verify' | null>(null);
    const [matchConfidence, setMatchConfidence] = useState<number | null>(null);
    const [success, setSuccess] = useState(false);
    const [error, setError] = useState('');
    const [enrolledJustNow, setEnrolledJustNow] = useState(false);
    const [requiresLogin, setRequiresLogin] = useState(false);

    const loadState = useCallback(async (justEnrolled = false) => {
        try {
            const [sessionRes, authRes] = await Promise.all([
                fetch(`/api/sessions/${sessionId}`),
                fetch('/api/student/auth/me', { cache: 'no-store' }),
            ]);

            if (sessionRes.ok) {
                const sData = await sessionRes.json();
                setSession(sData.session);
            }

            if (!authRes.ok) {
                setRequiresLogin(true);
                return;
            }

            const authJson = await authRes.json();
            if (!authJson.student) {
                setRequiresLogin(true);
                return;
            }

            setStudentInfo(authJson.student);

            if (!qrToken) {
                setError('A live QR scan is required. Open Scan QR Attendance in your student portal.');
                return;
            }

            if (authJson.student.hasFaceId) {
                const checkRes = await fetch('/api/student/attendance/qr-check', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        sessionId,
                        qrToken,
                        deviceId: getOrCreateDeviceId(),
                    }),
                });
                const checkJson = await checkRes.json().catch(() => ({}));
                if (checkRes.status === 401) {
                    setRequiresLogin(true);
                    return;
                }
                if (!checkRes.ok || !checkJson.qrGrantToken) {
                    if (justEnrolled) {
                        setQrGrantToken('');
                        setEnrolledJustNow(true);
                        setError('');
                        return;
                    }
                    setError(
                        checkJson.message ||
                        checkJson.error ||
                        `Could not verify QR code (HTTP ${checkRes.status}).`
                    );
                    return;
                }
                setEnrolledJustNow(false);
                setQrGrantToken(checkJson.qrGrantToken);
            }
        } catch {
            setError('Network error while loading attendance session.');
        } finally {
            setLoading(false);
        }
    }, [sessionId, qrToken]);

    useEffect(() => {
        loadState();
    }, [loadState]);

    const handleMarkWithFaceProof = async (biometricProofToken: string, confidence?: number) => {
        if (!qrToken && !qrGrantToken) return;
        setError('');
        setSubmitting(true);
        try {
            const markRes = await fetch('/api/student/attendance/mark', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    sessionId,
                    qrToken,
                    qrGrantToken,
                    deviceId: getOrCreateDeviceId(),
                    biometricProofToken,
                }),
            });

            const markData = await markRes.json().catch(() => ({}));
            if (!markRes.ok) {
                setError(
                    markData.message ||
                    markData.error ||
                    `Could not verify attendance (HTTP ${markRes.status}).`
                );
                return;
            }
            setMatchConfidence(confidence ?? null);
            setSuccess(true);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Network error while verifying attendance.');
        } finally {
            setSubmitting(false);
        }
    };

    if (loading) {
        return (
            <div className="loading-container">
                <div className="spinner"></div>
                <p>Loading student session...</p>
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
                            {matchConfidence !== null ? ` · Face Match ${matchConfidence}%` : ''}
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
                <h1>Facial Biometric Check-in</h1>
                <p className="session-title">{session.title}</p>
                {studentInfo && (
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem', fontFamily: 'var(--font-mono)', marginTop: 6 }}>
                        {studentInfo.fullName} ({studentInfo.studentId})
                    </p>
                )}

                {enrolledJustNow && !qrGrantToken && (
                    <div className="alert alert-success mt-16">
                        <span className="alert-icon"><CircleCheck size={16} /></span>
                        Face ID enrolled! Because the previous QR link expired while enrolling, tap Open QR Scanner below to scan the live QR on screen.
                    </div>
                )}

                {error && (
                    <div className="alert alert-error mt-16">
                        <span className="alert-icon"><AlertTriangle size={16} /></span>
                        {error}
                    </div>
                )}

                {studentInfo && !studentInfo.hasFaceId ? (
                    <div style={{ marginTop: 18 }}>
                        <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', marginBottom: 14 }}>
                            Enroll your Face ID once using deep-learning facial recognition before marking attendance.
                        </p>
                        <button
                            type="button"
                            className="btn btn-primary w-full"
                            onClick={() => setFaceModalMode('register')}
                        >
                            <Sparkles size={16} />
                            Enroll Face ID
                        </button>
                    </div>
                ) : qrGrantToken ? (
                    <button
                        type="button"
                        className="btn btn-primary w-full mt-24"
                        onClick={() => setFaceModalMode('verify')}
                        disabled={submitting}
                    >
                        <Sparkles size={16} />
                        {submitting ? 'Marking Attendance...' : 'Verify Face ID & Mark Present'}
                    </button>
                ) : (
                    <Link href="/student/scan" className="btn btn-primary w-full mt-16">
                        Open QR Scanner
                    </Link>
                )}
            </div>

            <FaceBiometricModal
                isOpen={faceModalMode !== null}
                mode={faceModalMode || 'verify'}
                sessionId={sessionId}
                studentName={studentInfo?.fullName}
                studentId={studentInfo?.studentId}
                onClose={() => setFaceModalMode(null)}
                onSuccess={async (res) => {
                    const currentMode = faceModalMode;
                    setFaceModalMode(null);
                    if (currentMode === 'register') {
                        await loadState(true);
                    } else if (res.biometricProofToken) {
                        await handleMarkWithFaceProof(res.biometricProofToken, res.confidence);
                    }
                }}
            />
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
