'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import QRCode from 'qrcode';
import { ArrowLeft, Lock, Unlock, Trash2, QrCode, Users, Copy, Check, Hourglass } from '@/app/components/Icons';

interface Session {
    id: string;
    title: string;
    description: string;
    status: string;
    expires_at: string | null;
    created_at: string;
}

interface Attendee {
    id: string;
    student_name: string;
    student_id: string;
    marked_at: string;
}

export default function SessionDetailPage() {
    const params = useParams();
    const sessionId = params.id as string;
    const [session, setSession] = useState<Session | null>(null);
    const [attendees, setAttendees] = useState<Attendee[]>([]);
    const [loading, setLoading] = useState(true);
    const [qrDataUrl, setQrDataUrl] = useState('');
    const [qrToken, setQrToken] = useState('');
    const [projectorPin, setProjectorPin] = useState('');
    const [pinCountdown, setPinCountdown] = useState(0);
    const [copied, setCopied] = useState(false);
    const router = useRouter();

    const attendLink = typeof window !== 'undefined' && qrToken
        ? `${window.location.origin}/attend/${sessionId}?t=${encodeURIComponent(qrToken)}`
        : typeof window !== 'undefined'
            ? `${window.location.origin}/attend/${sessionId}`
            : '';

    const fetchSession = useCallback(async () => {
        try {
            const res = await fetch(`/api/sessions/${sessionId}`);
            if (!res.ok) { router.push('/dashboard'); return; }
            const data = await res.json();
            setSession(data.session);
            setAttendees(data.attendees || []);
        } catch {
            router.push('/dashboard');
        } finally {
            setLoading(false);
        }
    }, [sessionId, router]);

    const fetchQrToken = useCallback(async () => {
        try {
            const res = await fetch(`/api/sessions/${sessionId}/qr-token`, { cache: 'no-store' });
            if (!res.ok) {
                setQrToken('');
                setProjectorPin('');
                setQrDataUrl('');
                return;
            }
            const data = await res.json();
            setQrToken(data.token);
            setProjectorPin(data.pin);
            setPinCountdown(data.pinRemainingSeconds || 20);
        } catch { /* ignore transient refresh errors */ }
    }, [sessionId]);

    useEffect(() => {
        fetchSession();
    }, [fetchSession]);

    // Rotate QR token & projector PIN every 10 seconds while session is active
    useEffect(() => {
        if (!session || session.status !== 'active') {
            setQrToken('');
            setProjectorPin('');
            setQrDataUrl('');
            return;
        }

        fetchQrToken();
        const rotateInterval = setInterval(fetchQrToken, 10000);
        return () => clearInterval(rotateInterval);
    }, [session?.status, fetchQrToken]);

    // Local 1s countdown for PIN display and immediate refresh when PIN flips
    useEffect(() => {
        if (!session || session.status !== 'active') return;
        const tick = setInterval(() => {
            setPinCountdown((prev) => {
                if (prev <= 1) {
                    fetchQrToken();
                    return 20;
                }
                return prev - 1;
            });
        }, 1000);
        return () => clearInterval(tick);
    }, [session?.status, fetchQrToken]);

    useEffect(() => {
        if (attendLink && qrToken) {
            QRCode.toDataURL(attendLink, {
                width: 240,
                margin: 2,
                color: { dark: '#000000', light: '#ffffff' },
            }).then(setQrDataUrl).catch(console.error);
        }
    }, [attendLink, qrToken]);

    useEffect(() => {
        if (!sessionId) return;

        const interval = setInterval(async () => {
            try {
                const res = await fetch(`/api/sessions/${sessionId}`);
                if (res.ok) {
                    const data = await res.json();
                    setAttendees(data.attendees || []);
                    if (data.session) setSession(data.session);
                }
            } catch { /* ignore polling errors */ }
        }, 5000);

        return () => clearInterval(interval);
    }, [sessionId]);

    const handleCloseSession = async () => {
        await fetch(`/api/sessions/${sessionId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'closed' }),
        });
        fetchSession();
    };

    const handleReopenSession = async () => {
        await fetch(`/api/sessions/${sessionId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'active' }),
        });
        fetchSession();
    };

    const handleDelete = async () => {
        if (!confirm('Are you sure you want to delete this session?')) return;
        await fetch(`/api/sessions/${sessionId}`, { method: 'DELETE' });
        router.push('/dashboard');
    };

    const handleCopy = () => {
        navigator.clipboard.writeText(attendLink);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    if (loading) {
        return (
            <div className="loading-container">
                <div className="spinner"></div>
                <p>Loading session...</p>
            </div>
        );
    }

    if (!session) return null;

    return (
        <div className="page-container">
            <div className="container">
                {/* Header */}
                <div className="detail-header">
                    <div>
                        <Link href="/dashboard" className="detail-back-link">
                            <ArrowLeft size={14} /> Sessions
                        </Link>
                        <h1 style={{ fontSize: '1.5rem', fontWeight: 600, letterSpacing: '-0.02em' }}>{session.title}</h1>
                        {session.description && (
                            <p style={{ color: 'var(--text-secondary)', marginTop: 4, fontSize: '0.9rem' }}>{session.description}</p>
                        )}
                        <div style={{ display: 'flex', gap: 16, marginTop: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                            <span className={`session-status ${session.status}`}>
                                <span className="status-dot" />
                                {session.status}
                            </span>
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem', fontFamily: 'var(--font-mono)' }}>
                                Created {new Date(session.created_at).toLocaleString()}
                            </span>
                            {session.expires_at && (
                                <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem', fontFamily: 'var(--font-mono)' }}>
                                    {session.status === 'expired' ? 'Expired' : 'Expires'} {new Date(session.expires_at).toLocaleString()}
                                </span>
                            )}
                        </div>
                    </div>
                    <div className="detail-actions">
                        {session.status === 'active' ? (
                            <button className="btn btn-secondary btn-sm" onClick={handleCloseSession}>
                                <Lock size={14} /> Close
                            </button>
                        ) : (
                            <button className="btn btn-secondary btn-sm" onClick={handleReopenSession}>
                                <Unlock size={14} /> Reopen
                            </button>
                        )}
                        <button className="btn btn-danger btn-sm" onClick={handleDelete}>
                            <Trash2 size={14} /> Delete
                        </button>
                    </div>
                </div>

                {/* Hairline-separated Two-Column Workspace */}
                <div className="detail-split">
                    <div className="detail-qr-pane">
                        <h2 className="detail-pane-title">
                            <QrCode size={16} color="var(--text-muted)" /> Live Check-in QR
                        </h2>

                        {session.status !== 'active' ? (
                            <div className="empty-state" style={{ padding: '28px 0', textAlign: 'left', width: '100%' }}>
                                <h3>Check-in disabled</h3>
                                <p>Reopen this session to generate a rotating QR code and PIN.</p>
                            </div>
                        ) : (
                            <>
                                {qrDataUrl ? (
                                    <div className="qr-container">
                                        <img src={qrDataUrl} alt="Rotating session QR code" style={{ width: 240, height: 240, display: 'block' }} />
                                    </div>
                                ) : (
                                    <div style={{ width: 264, height: 264, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid var(--border-secondary)', borderRadius: 'var(--radius-md)' }}>
                                        <div className="spinner" />
                                    </div>
                                )}

                                {projectorPin && (
                                    <div style={{
                                        width: '100%',
                                        marginTop: 18,
                                        paddingTop: 16,
                                        paddingBottom: 16,
                                        borderTop: '1px solid var(--border-secondary)',
                                        borderBottom: '1px solid var(--border-secondary)',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        gap: 12,
                                    }}>
                                        <div>
                                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', textTransform: 'uppercase' }}>
                                                Classroom PIN
                                            </div>
                                            <div style={{
                                                fontSize: '1.75rem',
                                                fontWeight: 700,
                                                fontFamily: 'var(--font-mono)',
                                                letterSpacing: '0.2em',
                                                color: 'var(--text-primary)',
                                                marginTop: 2,
                                            }}>
                                                {projectorPin}
                                            </div>
                                        </div>
                                        <div style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                            Rotates in {pinCountdown}s
                                        </div>
                                    </div>
                                )}

                                <p style={{ color: 'var(--text-muted)', fontSize: '0.8125rem', marginTop: 14 }}>
                                    QR code and PIN rotate automatically. Students must enter the PIN shown above.
                                </p>
                                <div className="share-link">
                                    <input type="text" readOnly value={attendLink} aria-label="Live attendance link" />
                                    <button className="btn btn-sm btn-secondary" onClick={handleCopy} disabled={!qrToken}>
                                        {copied ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy</>}
                                    </button>
                                </div>
                            </>
                        )}
                    </div>

                    <div className="detail-attendees-pane">
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                            <h2 className="detail-pane-title" style={{ marginBottom: 0 }}>
                                <Users size={16} color="var(--text-muted)" /> Attendees ({attendees.length})
                            </h2>
                            {session.status === 'active' && (
                                <div className="live-indicator">
                                    <span className="live-dot"></span>
                                    Live
                                </div>
                            )}
                        </div>

                        {attendees.length === 0 ? (
                            <div className="empty-state" style={{ padding: '40px 16px' }}>
                                <div className="empty-icon">
                                    <Hourglass size={28} />
                                </div>
                                <h3>No check-ins yet</h3>
                                <p>Incoming submissions appear here automatically.</p>
                            </div>
                        ) : (
                            <ul className="attendee-list">
                                {attendees.map((a) => (
                                    <li key={a.id} className="attendee-item">
                                        <div className="attendee-info">
                                            <span className="attendee-name">{a.student_name}</span>
                                            <span className="attendee-id">ID: {a.student_id}</span>
                                        </div>
                                        <span className="attendee-time">
                                            {new Date(a.marked_at).toLocaleTimeString()}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
