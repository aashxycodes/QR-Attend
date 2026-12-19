'use client';

import { useState } from 'react';
import { Sun, Moon, Key, CircleCheck, AlertTriangle } from '@/app/components/Icons';
import { useTheme } from '@/app/providers';

export default function TeacherSettingsPage() {
    const { theme, setTheme } = useTheme();
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

    const showToast = (type: 'success' | 'error', message: string) => {
        setToast({ type, message });
        setTimeout(() => setToast(null), 4000);
    };

    const handleChangePassword = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        try {
            const res = await fetch('/api/teacher/auth/change-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
            });
            const data = await res.json();
            if (!res.ok) {
                showToast('error', data.error || 'Could not update password.');
                return;
            }
            setCurrentPassword('');
            setNewPassword('');
            setConfirmPassword('');
            showToast('success', 'Password updated successfully.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div style={{ maxWidth: 760, margin: '0 auto' }} className="profile-page">
            <div className="profile-section">
                <h2>Appearance</h2>
                <div className="account-row">
                    <div>
                        <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>Color Theme</div>
                        <div style={{ color: 'var(--text-muted)', fontSize: '0.84rem' }}>
                            Choose between Dark and Light mode across AttendX.
                        </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                        <button
                            type="button"
                            className={`btn btn-sm ${theme === 'dark' ? 'btn-primary' : 'btn-secondary'}`}
                            onClick={() => setTheme('dark')}
                        >
                            <Moon size={14} /> Dark
                        </button>
                        <button
                            type="button"
                            className={`btn btn-sm ${theme === 'light' ? 'btn-primary' : 'btn-secondary'}`}
                            onClick={() => setTheme('light')}
                        >
                            <Sun size={14} /> Light
                        </button>
                    </div>
                </div>
            </div>

            <div className="profile-section">
                <h2>Change Password</h2>
                <form onSubmit={handleChangePassword}>
                    <div className="input-group">
                        <label htmlFor="ts-curr">Current Password</label>
                        <input
                            id="ts-curr"
                            type="password"
                            className="input"
                            value={currentPassword}
                            onChange={(e) => setCurrentPassword(e.target.value)}
                            required
                        />
                    </div>
                    <div className="profile-form-row" style={{ marginTop: 14 }}>
                        <div className="input-group" style={{ marginTop: 0 }}>
                            <label htmlFor="ts-new">New Password</label>
                            <input
                                id="ts-new"
                                type="password"
                                className="input"
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                minLength={6}
                                required
                            />
                        </div>
                        <div className="input-group" style={{ marginTop: 0 }}>
                            <label htmlFor="ts-conf">Confirm New Password</label>
                            <input
                                id="ts-conf"
                                type="password"
                                className="input"
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                                minLength={6}
                                required
                            />
                        </div>
                    </div>
                    <div className="profile-form-actions">
                        <button type="submit" className="btn btn-primary" disabled={saving}>
                            <Key size={14} /> {saving ? 'Updating...' : 'Update Password'}
                        </button>
                    </div>
                </form>
            </div>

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
