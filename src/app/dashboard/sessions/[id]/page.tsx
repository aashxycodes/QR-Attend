'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import QRCode from 'qrcode';
import { ArrowLeft, Lock, Unlock, Trash2, QrCode, Users, Copy, Check, Hourglass } from '@/app/components/Icons';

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
    expires_at: string | null;
    created_at: string;
}

interface Attendee {
    id: string;
    student_name: string;
    student_id: string;
    status?: string;
    marked_at: string;
}

interface ExpectedStudent {
    id: string;
    student_id: string;
    full_name: string;
    class_name: string;
    division: string;
}

export default function SessionDetailPage() {
    const params = useParams();
    const sessionId = params.id as string;
    const [session, setSession] = useState<Session | null>(null);
    const [attendees, setAttendees] = useState<Attendee[]>([]);
    const [expectedStudents, setExpectedStudents] = useState<ExpectedStudent[]>([]);
    const [loading, setLoading] = useState(true);
    const [qrDataUrl, setQrDataUrl] = useState('');
    const [qrToken, setQrToken] = useState('');
    const [projectorPin, setProjectorPin] = useState('');
    const [pinCountdown, setPinCountdown] = useState(0);
    const [copied, setCopied] = useState(false);

    const [manualStudentId, setManualStudentId] = useState('');
    const [manualStatus, setManualStatus] = useState<'present' | 'absent'>('present');
    const [manualSubmitting, setManualSubmitting] = useState(false);
    const [manualMsg, setManualMsg] = useState('');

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
            setExpectedStudents(data.expectedStudents || []);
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
                    if (data.expectedStudents) setExpectedStudents(data.expectedStudents);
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

    const handleAdminMarkStudent = async (studentId: string, status: 'present' | 'absent') => {
        setManualMsg('');
        setManualSubmitting(true);
        try {
            const res = await fetch(`/api/sessions/${sessionId}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ studentId, status }),
            });
            const data = await res.json();
            if (!res.ok) {
                setManualMsg(data.error || 'Could not update attendance.');
                return;
            }
            setManualMsg(`Marked ${studentId.toUpperCase()} as ${status}.`);
            fetchSession();
        } finally {
            setManualSubmitting(false);
        }
    };

    const handleMarkRemainingAbsent = async () => {
        setManualMsg('');
        setManualSubmitting(true);
        try {
            const res = await fetch(`/api/sessions/${sessionId}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'mark_remaining_absent', closeSession: true }),
            });
            const data = await res.json();
            setManualMsg(data.message || 'Updated remaining students.');
            fetchSession();
        } finally {
            setManualSubmitting(false);
        }
    };

    if (loading) {
        return (
            <div className="loading-container" style={{ minHeight: '100vh' }}>
                <div className="spinner"></div>
                <p>Loading session...</p>
            </div>
        );
    }

    if (!session) return null;

    const scopeParts = [
        session.target_course,
        session.target_department,
        session.target_class,
        session.target_division ? `Div ${session.target_division}` : '',
    ].filter(Boolean);
    const scopeLabel = scopeParts.length > 0 ? scopeParts.join(' / ') : 'Open to all students';

    const attendeeStatusMap = new Map<string, Attendee>();
    for (const a of attendees) {
        attendeeStatusMap.set(a.student_id.trim().toUpperCase(), a);
    }
    const unmarkedExpected = expectedStudents.filter(
        (s) => !attendeeStatusMap.has(s.student_id.trim().toUpperCase())
    );

    return (
        <div className="page-container">
            <div className="container">
                <div className="detail-header">
                    <div>
                        <Link href="/dashboard" className="detail-back-link">
                            <ArrowLeft size={14} /> Sessions
                        </Link>
                        <h1 style={{ fontSize: '1.5rem', fontWeight: 700, letterSpacing: '-0.02em' }}>{session.title}</h1>
                        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 6, alignItems: 'center' }}>
                            {session.subject && (
                                <span style={{ color: 'var(--accent-primary)', fontFamily: 'var(--font-mono)', fontSize: '0.82rem' }}>
                                    Subject: {session.subject}
                                </span>
                            )}
                            <span style={{
                                fontSize: '0.75rem',
                                fontFamily: 'var(--font-mono)',
                                padding: '2px 8px',
                                borderRadius: 9999,
                                background: 'var(--bg-surface)',
                                border: '1px solid var(--border-primary)',
                                color: 'var(--text-secondary)',
                            }}>
                                Scope: {scopeLabel}
                            </span>
                        </div>
                        {session.description && (
                            <p style={{ color: 'var(--text-secondary)', marginTop: 6, fontSize: '0.9rem' }}>{session.description}</p>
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
                        {expectedStudents.length > 0 && unmarkedExpected.length > 0 && (
                            <button
                                className="btn btn-secondary btn-sm"
                                onClick={handleMarkRemainingAbsent}
                                disabled={manualSubmitting}
                            >
                                Close &amp; Mark {unmarkedExpected.length} Absent
                            </button>
                        )}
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

                <div className="detail-split">
                    <div className="detail-qr-pane">
                        <h2 className="detail-pane-title">
                            <QrCode size={16} color="var(--accent-primary)" /> Live Check-in QR
                        </h2>

                        {session.status !== 'active' ? (
                            <div className="empty-state" style={{ padding: '24px', width: '100%' }}>
                                <h3>Check-in disabled</h3>
                                <p>Reopen this session to generate a rotating QR code.</p>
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
                                        paddingTop: 14,
                                        paddingBottom: 14,
                                        borderTop: '1px solid var(--border-secondary)',
                                        borderBottom: '1px solid var(--border-secondary)',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        gap: 12,
                                    }}>
                                        <div>
                                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', textTransform: 'uppercase' }}>
                                                Classroom PIN
                                            </div>
                                            <div style={{
                                                fontSize: '1.6rem',
                                                fontWeight: 700,
                                                fontFamily: 'var(--font-mono)',
                                                letterSpacing: '0.2em',
                                                color: 'var(--accent-primary)',
                                            }}>
                                                {projectorPin}
                                            </div>
                                        </div>
                                        <div style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                            Rotates in {pinCountdown}s
                                        </div>
                                    </div>
                                )}

                                <p style={{ color: 'var(--text-muted)', fontSize: '0.8125rem', marginTop: 14 }}>
                                    Students scan this QR code from the Student Portal scanner.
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
                                <Users size={16} color="var(--accent-primary)" /> Attendees ({attendees.length})
                            </h2>
                            {session.status === 'active' && (
                                <div className="live-indicator">
                                    <span className="live-dot"></span>
                                    Live
                                </div>
                            )}
                        </div>

                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                handleAdminMarkStudent(manualStudentId, manualStatus).then(() => setManualStudentId(''));
                            }}
                            style={{
                                display: 'flex',
                                gap: 8,
                                marginBottom: 16,
                                flexWrap: 'wrap',
                                paddingBottom: 16,
                                borderBottom: '1px solid var(--border-secondary)',
                            }}
                        >
                            <input
                                type="text"
                                className="input"
                                placeholder="Student ID (e.g., STU2026001)"
                                value={manualStudentId}
                                onChange={(e) => setManualStudentId(e.target.value)}
                                required
                                style={{ flex: 1, minWidth: 160, fontFamily: 'var(--font-mono)', textTransform: 'uppercase' }}
                            />
                            <select
                                className="select"
                                value={manualStatus}
                                onChange={(e) => setManualStatus(e.target.value as 'present' | 'absent')}
                                style={{ width: 120 }}
                            >
                                <option value="present">Present</option>
                                <option value="absent">Absent</option>
                            </select>
                            <button type="submit" className="btn btn-secondary btn-sm" disabled={manualSubmitting}>
                                {manualSubmitting ? 'Saving...' : 'Mark'}
                            </button>
                        </form>
                        {manualMsg && (
                            <p style={{ fontSize: '0.8rem', color: 'var(--accent-primary)', marginBottom: 12 }}>{manualMsg}</p>
                        )}

                        {attendees.length === 0 ? (
                            <div className="empty-state" style={{ padding: '32px 16px' }}>
                                <div className="empty-icon">
                                    <Hourglass size={28} />
                                </div>
                                <h3>No check-ins yet</h3>
                                <p>Incoming verified student scans appear here automatically.</p>
                            </div>
                        ) : (
                            <ul className="attendee-list">
                                {attendees.map((a) => {
                                    const st = a.status === 'absent' ? 'absent' : 'present';
                                    return (
                                        <li key={a.id} className="attendee-item">
                                            <div className="attendee-info">
                                                <span className="attendee-name">{a.student_name}</span>
                                                <span className="attendee-id">ID: {a.student_id}</span>
                                            </div>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                                <span className={`status-badge ${st}`}>{st}</span>
                                                <span className="attendee-time">
                                                    {new Date(a.marked_at).toLocaleTimeString()}
                                                </span>
                                            </div>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}

                        {/* Class-Scoped Expected Roster (Pending / Unmarked) */}
                        {unmarkedExpected.length > 0 && (
                            <div style={{ marginTop: 24, paddingTop: 18, borderTop: '1px solid var(--border-secondary)' }}>
                                <h3 style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 10 }}>
                                    Not Yet Checked In — {scopeLabel} ({unmarkedExpected.length})
                                </h3>
                                <ul className="attendee-list">
                                    {unmarkedExpected.map((stu) => (
                                        <li key={stu.id} className="attendee-item">
                                            <div className="attendee-info">
                                                <span className="attendee-name">{stu.full_name}</span>
                                                <span className="attendee-id">{stu.student_id}</span>
                                            </div>
                                            <div style={{ display: 'flex', gap: 6 }}>
                                                <button
                                                    type="button"
                                                    className="btn btn-secondary btn-sm"
                                                    onClick={() => handleAdminMarkStudent(stu.student_id, 'present')}
                                                    disabled={manualSubmitting}
                                                >
                                                    Present
                                                </button>
                                                <button
                                                    type="button"
                                                    className="btn btn-danger btn-sm"
                                                    onClick={() => handleAdminMarkStudent(stu.student_id, 'absent')}
                                                    disabled={manualSubmitting}
                                                >
                                                    Absent
                                                </button>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
