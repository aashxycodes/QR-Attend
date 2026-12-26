'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import QRCode from 'qrcode';
import {
    ArrowLeft,
    Lock,
    QrCode,
    Users,
    Copy,
    Check,
    Hourglass,
    Download,
    CircleCheck,
    AlertTriangle,
} from '@/app/components/Icons';

interface SessionDetail {
    id: string;
    title: string;
    subject?: string;
    subject_code?: string;
    description: string;
    target_class?: string;
    target_division?: string;
    lecture_date?: string;
    start_time?: string;
    end_time?: string;
    room?: string;
    status: string;
    opened_at?: string | null;
    closed_at?: string | null;
    expires_at: string | null;
    created_at: string;
}

interface Attendee {
    id: string;
    student_name: string;
    student_id: string;
    status?: string;
    verification_method?: string;
    marked_at: string;
}

interface ExpectedStudent {
    id: string;
    student_id: string;
    full_name: string;
    class_name: string;
    division: string;
}

export default function TeacherLectureSessionPage() {
    const params = useParams();
    const router = useRouter();
    const sessionId = params.id as string;

    const [session, setSession] = useState<SessionDetail | null>(null);
    const [attendees, setAttendees] = useState<Attendee[]>([]);
    const [expectedStudents, setExpectedStudents] = useState<ExpectedStudent[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const [qrDataUrl, setQrDataUrl] = useState('');
    const [qrToken, setQrToken] = useState('');
    const [qrCountdown, setQrCountdown] = useState(30);
    const [copied, setCopied] = useState(false);
    const [serverOffsetMs, setServerOffsetMs] = useState(0);
    const [remainingEndLabel, setRemainingEndLabel] = useState('');

    const [showCloseConfirm, setShowCloseConfirm] = useState(false);
    const [closing, setClosing] = useState(false);
    const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

    const showToast = (type: 'success' | 'error', message: string) => {
        setToast({ type, message });
        setTimeout(() => setToast(null), 5000);
    };

    const attendLink = typeof window !== 'undefined' && qrToken
        ? `${window.location.origin}/attend/${sessionId}?t=${encodeURIComponent(qrToken)}`
        : typeof window !== 'undefined'
            ? `${window.location.origin}/attend/${sessionId}`
            : '';

    const fetchSession = useCallback(async () => {
        try {
            const res = await fetch(`/api/sessions/${sessionId}`, { cache: 'no-store' });
            if (res.status === 401) {
                router.push('/teacher/login');
                return;
            }
            if (res.status === 403 || res.status === 404) {
                setError('Session not found or you are not authorized to access it.');
                return;
            }
            const data = await res.json();
            setSession(data.session);
            setAttendees(data.attendees || []);
            setExpectedStudents(data.expectedStudents || []);
            if (data.serverNowIso) {
                setServerOffsetMs(new Date(data.serverNowIso).getTime() - Date.now());
            }
        } catch {
            setError('Failed to load session.');
        } finally {
            setLoading(false);
        }
    }, [sessionId, router]);

    const fetchQrToken = useCallback(async () => {
        try {
            const res = await fetch(`/api/sessions/${sessionId}/qr-token`, { cache: 'no-store' });
            if (!res.ok) {
                setQrToken('');
                setQrDataUrl('');
                return;
            }
            const data = await res.json();
            setQrToken(data.token);
            setQrCountdown(data.rotateIntervalSeconds || 30);
        } catch { /* ignore transient refresh errors */ }
    }, [sessionId]);

    useEffect(() => {
        fetchSession();
    }, [fetchSession]);

    useEffect(() => {
        if (!session || session.status !== 'active') {
            setQrToken('');
            setQrDataUrl('');
            return;
        }
        fetchQrToken();
        const rotateInterval = setInterval(fetchQrToken, 30000);
        return () => clearInterval(rotateInterval);
    }, [session?.status, fetchQrToken]);

    useEffect(() => {
        if (!session || session.status !== 'active') return;
        const tick = setInterval(() => {
            setQrCountdown((prev) => (prev > 1 ? prev - 1 : 1));
        }, 1000);
        return () => clearInterval(tick);
    }, [session?.status]);

    useEffect(() => {
        if (attendLink && qrToken) {
            QRCode.toDataURL(attendLink, {
                width: 240,
                margin: 2,
                color: { dark: '#000000', light: '#ffffff' },
            }).then(setQrDataUrl).catch(console.error);
        }
    }, [attendLink, qrToken]);

    // Real-time SSE stream + fallback polling
    useEffect(() => {
        if (!sessionId || !session) return;

        let es: EventSource | null = null;
        try {
            es = new EventSource(`/api/sessions/${sessionId}/stream`);
            es.onmessage = (event) => {
                try {
                    const payload = JSON.parse(event.data);
                    if (Array.isArray(payload.attendees)) {
                        setAttendees(payload.attendees);
                    }
                    if (payload.status && payload.status !== 'active') {
                        fetchSession();
                    }
                } catch { /* ignore */ }
            };
        } catch { /* ignore */ }

        const poll = setInterval(fetchSession, 5000);
        return () => {
            if (es) es.close();
            clearInterval(poll);
        };
    }, [sessionId, Boolean(session), fetchSession]);

    useEffect(() => {
        if (!session || session.status !== 'active' || !session.expires_at) {
            setRemainingEndLabel('');
            return;
        }
        const expiresAtMs = new Date(session.expires_at).getTime();
        let triggeredCloseFetch = false;

        const updateRemaining = () => {
            const diffSec = Math.max(0, Math.ceil((expiresAtMs - (Date.now() + serverOffsetMs)) / 1000));
            if (diffSec <= 0) {
                setRemainingEndLabel('Closing session...');
                if (!triggeredCloseFetch) {
                    triggeredCloseFetch = true;
                    fetchSession();
                }
                return;
            }
            const mins = Math.floor(diffSec / 60);
            const secs = diffSec % 60;
            setRemainingEndLabel(`${mins}m ${String(secs).padStart(2, '0')}s`);
        };

        updateRemaining();
        const timer = setInterval(updateRemaining, 1000);
        return () => clearInterval(timer);
    }, [session?.status, session?.expires_at, serverOffsetMs, fetchSession]);

    const handleCopy = () => {
        navigator.clipboard.writeText(attendLink);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const handleCloseAttendance = async () => {
        setClosing(true);
        try {
            const res = await fetch(`/api/teacher/sessions/${sessionId}/close`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ confirm: true }),
            });
            const data = await res.json();
            if (!res.ok) {
                showToast('error', data.error || 'Could not close session.');
                return;
            }
            setShowCloseConfirm(false);
            showToast('success', data.message || 'Attendance closed and report finalized.');
            fetchSession();
        } finally {
            setClosing(false);
        }
    };

    const csvCell = (value: string | number): string => {
        const str = String(value ?? '');
        const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
        return `"${safe.replace(/"/g, '""')}"`;
    };

    const handleDownloadReportCsv = () => {
        if (!session) return;
        const lines = ['Student ID,Student Name,Status,Marked At'];
        for (const a of attendees) {
            const st = a.status === 'absent' ? 'absent' : 'present';
            lines.push([csvCell(a.student_id), csvCell(a.student_name), csvCell(st), csvCell(a.marked_at)].join(','));
        }
        const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `attendance-${session.subject || session.title}-${session.lecture_date || 'session'}.csv`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
    };

    if (loading) {
        return (
            <div className="loading-container">
                <div className="spinner" />
                <p>Loading live attendance session...</p>
            </div>
        );
    }

    if (error || !session) {
        return (
            <div style={{ maxWidth: 680, margin: '0 auto' }}>
                <div className="alert alert-error">
                    <span className="alert-icon"><AlertTriangle size={16} /></span>
                    {error || 'Session not found.'}
                </div>
                <Link href="/teacher/timetable" className="btn btn-secondary">
                    <ArrowLeft size={15} /> Back to My Timetable
                </Link>
            </div>
        );
    }

    const attendeeMap = new Map<string, Attendee>();
    for (const a of attendees) {
        attendeeMap.set(a.student_id.trim().toUpperCase(), a);
    }

    const presentAttendees = attendees.filter((a) => a.status !== 'absent');
    const absentAttendees = attendees.filter((a) => a.status === 'absent');
    const unmarkedExpected = expectedStudents.filter(
        (s) => !attendeeMap.has(s.student_id.trim().toUpperCase())
    );

    const totalRegistered = expectedStudents.length > 0
        ? expectedStudents.length
        : presentAttendees.length + absentAttendees.length;
    const totalPresent = presentAttendees.length;
    const totalNotMarked = session.status === 'closed' ? 0 : unmarkedExpected.length;
    const attendancePct = totalRegistered > 0 ? Math.round((totalPresent / totalRegistered) * 1000) / 10 : 0;

    return (
        <div style={{ maxWidth: 1120, margin: '0 auto' }}>
            <div className="detail-header">
                <div>
                    <Link href="/teacher/today" className="detail-back-link">
                        <ArrowLeft size={14} /> Today&apos;s Classes
                    </Link>
                    <h1 style={{ fontSize: '1.5rem', fontWeight: 700, letterSpacing: '-0.02em' }}>{session.title}</h1>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 6, alignItems: 'center' }}>
                        {session.subject && (
                            <span style={{ color: 'var(--accent-primary)', fontFamily: 'var(--font-mono)', fontSize: '0.82rem', fontWeight: 600 }}>
                                {session.subject}{session.subject_code ? ` (${session.subject_code})` : ''}
                            </span>
                        )}
                        {(session.target_class || session.target_division) && (
                            <span style={{
                                fontSize: '0.75rem',
                                fontFamily: 'var(--font-mono)',
                                padding: '2px 8px',
                                borderRadius: 9999,
                                background: 'var(--bg-surface)',
                                border: '1px solid var(--border-primary)',
                            }}>
                                Class {session.target_class} / Div {session.target_division}
                            </span>
                        )}
                        <span className={`session-status ${session.status}`}>
                            <span className="status-dot" />
                            {session.status}
                        </span>
                        {session.status === 'active' && remainingEndLabel && (
                            <span style={{
                                fontSize: '0.75rem',
                                fontFamily: 'var(--font-mono)',
                                padding: '2px 8px',
                                borderRadius: 9999,
                                background: 'var(--accent-primary-muted)',
                                color: 'var(--accent-primary)',
                            }}>
                                Auto-closes in {remainingEndLabel}
                            </span>
                        )}
                    </div>
                    {session.description && (
                        <p style={{ color: 'var(--text-secondary)', marginTop: 6, fontSize: '0.88rem' }}>{session.description}</p>
                    )}
                </div>

                <div className="detail-actions">
                    {session.status === 'closed' && (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={handleDownloadReportCsv}>
                            <Download size={14} /> Export CSV Report
                        </button>
                    )}
                    {session.status !== 'closed' && (
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => setShowCloseConfirm(true)}>
                            <Lock size={14} /> Close Attendance
                        </button>
                    )}
                </div>
            </div>

            {/* Live Attendance Summary Strip */}
            <div className="metric-strip mt-24">
                <div className="metric-cell">
                    <div className="metric-value">{totalRegistered}</div>
                    <div className="metric-label">Total registered students</div>
                </div>
                <div className="metric-cell">
                    <div className="metric-value emerald">{totalPresent}</div>
                    <div className="metric-label">Total present</div>
                </div>
                <div className="metric-cell">
                    <div className="metric-value">
                        {session.status === 'closed' ? absentAttendees.length : totalNotMarked}
                    </div>
                    <div className="metric-label">
                        {session.status === 'closed' ? 'Total absent' : 'Not yet marked'}
                    </div>
                </div>
                <div className="metric-cell">
                    <div className="metric-value emerald">{attendancePct}%</div>
                    <div className="metric-label">Attendance percentage</div>
                </div>
            </div>

            <div className="detail-split">
                {/* Left Pane: Existing Rotating QR Code */}
                <div className="detail-qr-pane">
                    <h2 className="detail-pane-title">
                        <QrCode size={16} color="var(--accent-primary)" /> Live Check-in QR
                    </h2>

                    {session.status !== 'active' ? (
                        <div className="empty-state" style={{ padding: '24px', width: '100%' }}>
                            <h3>Session {session.status}</h3>
                            <p>Scans are closed. All recorded attendance has been preserved in the final report.</p>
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

                            {qrToken && (
                                <div style={{
                                    width: '100%',
                                    marginTop: 16,
                                    paddingTop: 12,
                                    paddingBottom: 12,
                                    borderTop: '1px solid var(--border-secondary)',
                                    borderBottom: '1px solid var(--border-secondary)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: 12,
                                    fontFamily: 'var(--font-mono)',
                                    fontSize: '0.78rem',
                                    color: 'var(--text-muted)',
                                }}>
                                    <span>Auto-rotating every 30s</span>
                                    <span style={{ color: 'var(--accent-primary)', fontWeight: 600 }}>
                                        Next refresh in {qrCountdown}s
                                    </span>
                                </div>
                            )}

                            <p style={{ color: 'var(--text-muted)', fontSize: '0.8125rem', marginTop: 14 }}>
                                Students scan this QR code from their Student Portal scanner.
                            </p>
                            <div className="share-link">
                                <input type="text" readOnly value={attendLink} aria-label="Live attendance link" />
                                <button type="button" className="btn btn-sm btn-secondary" onClick={handleCopy} disabled={!qrToken}>
                                    {copied ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy</>}
                                </button>
                            </div>
                        </>
                    )}
                </div>

                {/* Right Pane: Live Attendance Monitoring & Final Report */}
                <div className="detail-attendees-pane">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                        <h2 className="detail-pane-title" style={{ marginBottom: 0 }}>
                            <Users size={16} color="var(--accent-primary)" />
                            {session.status === 'closed'
                                ? `Final Attendance Report (${attendees.length})`
                                : `Live Check-ins (${presentAttendees.length})`}
                        </h2>
                        {session.status === 'active' && (
                            <div className="live-indicator">
                                <span className="live-dot" />
                                Live
                            </div>
                        )}
                    </div>

                    {attendees.length === 0 ? (
                        <div className="empty-state" style={{ padding: '32px 16px' }}>
                            <div className="empty-icon"><Hourglass size={28} /></div>
                            <h3>No check-ins yet</h3>
                            <p>Verified student scans will appear here automatically in real time.</p>
                        </div>
                    ) : (
                        <ul className="attendee-list">
                            {attendees.map((a) => {
                                const st = a.status === 'absent' ? 'absent' : 'present';
                                return (
                                    <li key={a.id} className="attendee-item">
                                        <div className="attendee-info">
                                            <span className="attendee-name">{a.student_name}</span>
                                            <span className="attendee-id">{a.student_id}</span>
                                        </div>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                                            {a.verification_method && (
                                                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                                                    {a.verification_method}
                                                </span>
                                            )}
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

                    {session.status !== 'closed' && unmarkedExpected.length > 0 && (
                        <div style={{ marginTop: 22, paddingTop: 18, borderTop: '1px solid var(--border-secondary)' }}>
                            <h3 style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 10 }}>
                                Not Yet Marked ({unmarkedExpected.length})
                            </h3>
                            <ul className="attendee-list">
                                {unmarkedExpected.map((stu) => (
                                    <li key={stu.id} className="attendee-item">
                                        <div className="attendee-info">
                                            <span className="attendee-name">{stu.full_name}</span>
                                            <span className="attendee-id">{stu.student_id}</span>
                                        </div>
                                        <span style={{ fontSize: '0.75rem', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
                                            Pending
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                </div>
            </div>

            {showCloseConfirm && (
                <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget && !closing) setShowCloseConfirm(false); }}>
                    <div className="modal" style={{ maxWidth: 460 }}>
                        <h2>Close Attendance Session?</h2>
                        <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                            Closing this session will stop accepting new QR scans, preserve all <strong>{totalPresent}</strong> recorded present check-in(s), mark remaining unmarked students of this class as absent, and generate the final attendance report.
                        </p>
                        <div className="modal-actions">
                            <button type="button" className="btn btn-secondary" onClick={() => setShowCloseConfirm(false)} disabled={closing}>
                                Keep Open
                            </button>
                            <button type="button" className="btn btn-danger" onClick={handleCloseAttendance} disabled={closing}>
                                <Lock size={14} />
                                {closing ? 'Closing...' : 'Confirm & Close Attendance'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {toast && (
                <div className={`toast ${toast.type === 'success' ? 'toast-success' : 'toast-error'}`}>
                    <span className="toast-icon">
                        {toast.type === 'success' ? <CircleCheck size={16} /> : <AlertTriangle size={16} />}
                    </span>
                    {toast.message}
                </div>
            )}
        </div>
    );
}
