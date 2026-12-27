'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Copy, Save, RotateCcw, CircleCheck, XCircle } from '@/app/components/Icons';


// kk

interface UserProfile {
    id: string;
    name: string;
    email: string;
    role: string;
    phone?: string;
    institution?: string;
    created_at: string;
}

interface ProfileStats {
    totalSessions: number;
    totalAttendees: number;
    activeSessions: number;
}

interface EmailDiagnostics {
    configured: boolean;
    hasApiKey: boolean;
    hasValidSender: boolean;
    senderEmail: string;
    senderName: string;
    tableReady: boolean;
}

export default function ProfilePage() {
    const [user, setUser] = useState<UserProfile | null>(null);
    const [stats, setStats] = useState<ProfileStats>({ totalSessions: 0, totalAttendees: 0, activeSessions: 0 });
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

    const [editName, setEditName] = useState('');
    const [editEmail, setEditEmail] = useState('');
    const [editPhone, setEditPhone] = useState('');
    const [editInstitution, setEditInstitution] = useState('');
    const [emailDiag, setEmailDiag] = useState<EmailDiagnostics | null>(null);
    const [testToEmail, setTestToEmail] = useState('');
    const [testingEmail, setTestingEmail] = useState(false);
    const [testEmailStatus, setTestEmailStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

    const router = useRouter();

    const showToast = (type: 'success' | 'error', message: string) => {
        setToast({ type, message });
        setTimeout(() => setToast(null), 4000);
    };

    const fetchProfile = useCallback(async () => {
        try {
            const [profileRes, analyticsRes, emailDiagRes] = await Promise.all([
                fetch('/api/auth/profile'),
                fetch('/api/analytics'),
                fetch('/api/admin/email-test', { cache: 'no-store' }),
            ]);

            if (!profileRes.ok) {
                router.push('/login');
                return;
            }

            const profileData = await profileRes.json();
            setUser(profileData.user);
            setEditName(profileData.user.name || '');
            setEditEmail(profileData.user.email || '');
            setTestToEmail((prev) => prev || profileData.user.email || '');
            setEditPhone(profileData.user.phone || '');
            setEditInstitution(profileData.user.institution || '');

            if (emailDiagRes.ok) {
                setEmailDiag(await emailDiagRes.json());
            }

            if (analyticsRes.ok) {
                const analyticsData = await analyticsRes.json();
                setStats({
                    totalSessions: analyticsData.overview?.totalSessions || 0,
                    totalAttendees: analyticsData.overview?.totalAttendees || 0,
                    activeSessions: analyticsData.overview?.activeSessions || 0,
                });
            }
        } catch {
            router.push('/login');
        } finally {
            setLoading(false);
        }
    }, [router]);

    useEffect(() => {
        fetchProfile();
    }, [fetchProfile]);

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);

        try {
            const res = await fetch('/api/auth/profile', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: editName,
                    email: editEmail,
                    phone: editPhone,
                    institution: editInstitution,
                }),
            });

            const data = await res.json();

            if (!res.ok) {
                showToast('error', data.error || 'Failed to update profile');
                return;
            }

            setUser(data.user);
            showToast('success', 'Profile updated.');
        } catch {
            showToast('error', 'Network error. Please try again.');
        } finally {
            setSaving(false);
        }
    };

    const handleReset = () => {
        if (user) {
            setEditName(user.name || '');
            setEditEmail(user.email || '');
            setEditPhone(user.phone || '');
            setEditInstitution(user.institution || '');
        }
    };

    const handleLogout = async () => {
        await fetch('/api/auth/logout', { method: 'POST' });
        router.push('/');
    };

    const handleSendTestEmail = async (e: React.FormEvent) => {
        e.preventDefault();
        setTestEmailStatus(null);
        setTestingEmail(true);
        try {
            const res = await fetch('/api/admin/email-test', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ toEmail: testToEmail }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setTestEmailStatus({ type: 'error', text: data.error || 'Test email failed.' });
                return;
            }
            setTestEmailStatus({ type: 'success', text: data.message || 'Test email sent.' });
        } catch {
            setTestEmailStatus({ type: 'error', text: 'Network error sending test email.' });
        } finally {
            setTestingEmail(false);
        }
    };

    if (loading) {
        return (
            <div className="loading-container">
                <div className="spinner"></div>
                <p>Loading profile...</p>
            </div>
        );
    }

    if (!user) return null;

    const initials = user.name
        ? user.name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)
        : '??';

    const memberSince = new Date(user.created_at).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
    });

    return (
        <>
            <div className="page-container">
                <div className="container" style={{ maxWidth: '800px' }}>
                    <div className="profile-page">
                        {/* Profile Header */}
                        <div className="profile-header">
                            <div className="profile-avatar">
                                {initials}
                            </div>
                            <div className="profile-info">
                                <h1>{user.name}</h1>
                                <p className="profile-email">{user.email}</p>
                                <span className="profile-role">
                                    {user.role || 'Teacher'}
                                </span>
                            </div>
                        </div>

                        {/* Activity Strip */}
                        <div>
                            <div className="metric-strip metric-strip-3">
                                <div className="metric-cell">
                                    <div className="metric-value">{stats.totalSessions}</div>
                                    <div className="metric-label">Sessions created</div>
                                </div>
                                <div className="metric-cell">
                                    <div className="metric-value">{stats.totalAttendees}</div>
                                    <div className="metric-label">Total check-ins</div>
                                </div>
                                <div className="metric-cell">
                                    <div className="metric-value">{stats.activeSessions}</div>
                                    <div className="metric-label">Active sessions</div>
                                </div>
                            </div>
                        </div>

                        {/* Details Form */}
                        <div className="profile-section">
                            <h2>Profile details</h2>
                            <form onSubmit={handleSave} className="profile-form">
                                <div className="profile-form-row">
                                    <div className="input-group">
                                        <label htmlFor="profile-name">Full name</label>
                                        <input
                                            id="profile-name"
                                            className="input"
                                            type="text"
                                            placeholder="Your full name"
                                            value={editName}
                                            onChange={(e) => setEditName(e.target.value)}
                                            required
                                        />
                                    </div>
                                    <div className="input-group">
                                        <label htmlFor="profile-email">Email</label>
                                        <input
                                            id="profile-email"
                                            className="input"
                                            type="email"
                                            placeholder="you@example.com"
                                            value={editEmail}
                                            onChange={(e) => setEditEmail(e.target.value)}
                                            required
                                        />
                                    </div>
                                </div>
                                <div className="profile-form-row">
                                    <div className="input-group">
                                        <label htmlFor="profile-phone">Phone</label>
                                        <input
                                            id="profile-phone"
                                            className="input"
                                            type="tel"
                                            placeholder="+1 555 010 2030"
                                            value={editPhone}
                                            onChange={(e) => setEditPhone(e.target.value)}
                                        />
                                    </div>
                                    <div className="input-group">
                                        <label htmlFor="profile-institution">Institution</label>
                                        <input
                                            id="profile-institution"
                                            className="input"
                                            type="text"
                                            placeholder="University or school"
                                            value={editInstitution}
                                            onChange={(e) => setEditInstitution(e.target.value)}
                                        />
                                    </div>
                                </div>

                                <div className="profile-form-row">
                                    <div className="input-group">
                                        <label>Role</label>
                                        <input
                                            className="input"
                                            type="text"
                                            value={user.role || 'teacher'}
                                            disabled
                                        />
                                    </div>
                                    <div className="input-group">
                                        <label>Member since</label>
                                        <input
                                            className="input"
                                            type="text"
                                            value={memberSince}
                                            disabled
                                        />
                                    </div>
                                </div>

                                <div className="profile-form-actions">
                                    <button type="button" className="btn btn-secondary" onClick={handleReset}>
                                        <span className="btn-icon"><RotateCcw size={14} /></span>
                                        Reset
                                    </button>
                                    <button type="submit" className="btn btn-primary" disabled={saving}>
                                        {saving ? (
                                            <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                <span className="spinner" style={{ width: '16px', height: '16px', borderWidth: '2px' }} />
                                                Saving...
                                            </span>
                                        ) : (
                                            <>
                                                <span className="btn-icon"><Save size={14} /></span>
                                                Save Changes
                                            </>
                                        )}
                                    </button>
                                </div>
                            </form>
                        </div>

                        {/* Email Notifications Diagnostics */}
                        <div className="profile-section">
                            <h2>Absence Email Diagnostics (Brevo)</h2>
                            {emailDiag && (
                                <div style={{ display: 'grid', gap: 8, marginBottom: 14, fontSize: '0.86rem' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--border-secondary)' }}>
                                        <span>BREVO_API_KEY</span>
                                        <strong style={{ color: emailDiag.hasApiKey ? 'var(--accent-success)' : 'var(--accent-danger)' }}>
                                            {emailDiag.hasApiKey ? 'Configured' : 'Missing in server env'}
                                        </strong>
                                    </div>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--border-secondary)' }}>
                                        <span>BREVO_SENDER_EMAIL</span>
                                        <strong style={{ color: emailDiag.hasValidSender ? 'var(--accent-success)' : 'var(--accent-danger)' }}>
                                            {emailDiag.hasValidSender ? emailDiag.senderEmail : 'Missing or invalid'}
                                        </strong>
                                    </div>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--border-secondary)' }}>
                                        <span>Supabase absence_notifications table</span>
                                        <strong style={{ color: emailDiag.tableReady ? 'var(--accent-success)' : 'var(--accent-warning)' }}>
                                            {emailDiag.tableReady ? 'Ready' : 'Not found (run Section 8 SQL)'}
                                        </strong>
                                    </div>
                                </div>
                            )}

                            <form onSubmit={handleSendTestEmail} className="profile-form">
                                <div className="input-group" style={{ marginTop: 0 }}>
                                    <label htmlFor="test-email-to">Send a live test email via Brevo</label>
                                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                                        <input
                                            id="test-email-to"
                                            className="input"
                                            type="email"
                                            placeholder="recipient@example.com"
                                            value={testToEmail}
                                            onChange={(e) => setTestToEmail(e.target.value)}
                                            style={{ flex: 1, minWidth: 220 }}
                                            required
                                        />
                                        <button type="submit" className="btn btn-primary" disabled={testingEmail}>
                                            {testingEmail ? 'Sending...' : 'Send Test Email'}
                                        </button>
                                    </div>
                                </div>
                            </form>

                            {testEmailStatus && (
                                <div className={`alert ${testEmailStatus.type === 'success' ? 'alert-success' : 'alert-error'} mt-16`} style={{ marginBottom: 0 }}>
                                    {testEmailStatus.text}
                                </div>
                            )}
                        </div>

                        {/* Account */}
                        <div className="profile-section">
                            <h2>Account</h2>
                            <div>
                                <div className="account-row">
                                    <div>
                                        <p style={{ fontWeight: 500, fontSize: '0.9rem' }}>User ID</p>
                                        <p style={{
                                            color: 'var(--text-muted)',
                                            fontSize: '0.8125rem',
                                            fontFamily: 'var(--font-mono)',
                                            marginTop: '2px',
                                        }}>
                                            {user.id}
                                        </p>
                                    </div>
                                    <button
                                        className="btn btn-secondary btn-sm"
                                        onClick={() => {
                                            navigator.clipboard.writeText(user.id);
                                            showToast('success', 'User ID copied.');
                                        }}
                                    >
                                        <Copy size={14} />
                                        Copy
                                    </button>
                                </div>

                                <div className="account-row">
                                    <div>
                                        <p style={{ fontWeight: 500, fontSize: '0.9rem' }}>Sign out</p>
                                        <p style={{ color: 'var(--text-muted)', fontSize: '0.8125rem', marginTop: '2px' }}>
                                            End your current session on this browser
                                        </p>
                                    </div>
                                    <button className="btn btn-danger btn-sm" onClick={handleLogout}>
                                        Logout
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Toast */}
            {toast && (
                <div className={`toast toast-${toast.type}`}>
                    <span className="toast-icon">
                        {toast.type === 'success' ? <CircleCheck size={16} /> : <XCircle size={16} />}
                    </span>
                    {toast.message}
                </div>
            )}
        </>
    );
}
