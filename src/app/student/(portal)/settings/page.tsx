'use client';

import { useState } from 'react';
import { Sun, Moon, Key, CircleCheck, AlertTriangle, Sparkles } from '@/app/components/Icons';
import { useTheme } from '@/app/providers';
import { useStudentPortal } from '../layout';
import FaceBiometricModal from '@/app/components/FaceBiometricModal';

export default function StudentSettingsPage() {
    const { theme, setTheme } = useTheme();
    const { student, refreshStudent } = useStudentPortal();
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [saving, setSaving] = useState(false);
    const [showFaceEnroll, setShowFaceEnroll] = useState(false);
    const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

    const showToast = (type: 'success' | 'error', message: string) => {
        setToast({ type, message });
        setTimeout(() => setToast(null), 4000);
    };

    const handleChangePassword = async (e: React.FormEvent) => {
        e.preventDefault();
        if (newPassword !== confirmPassword) {
            showToast('error', 'New passwords do not match.');
            return;
        }
        setSaving(true);
        try {
            const res = await fetch('/api/student/auth/change-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
            });
            const data = await res.json();
            if (!res.ok) {
                showToast('error', data.error || 'Failed to update password.');
                return;
            }
            setCurrentPassword('');
            setNewPassword('');
            setConfirmPassword('');
            showToast('success', 'Password updated.');
        } catch {
            showToast('error', 'Network error.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div style={{ maxWidth: 720, margin: '0 auto' }}>
            <div className="dashboard-header">
                <h1>Settings</h1>
            </div>

            <div className="profile-page">
                <div className="profile-section">
                    <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Sparkles size={16} color="var(--accent-primary)" /> Face ID Biometric (Deep Learning)
                    </h2>
                    <div className="account-row">
                        <div>
                            <p style={{ fontWeight: 500 }}>
                                {student?.hasFaceId ? 'Face ID enrolled & locked' : 'Not enrolled yet'}
                            </p>
                            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: 2 }}>
                                {student?.hasFaceId
                                    ? 'Live 128-D neural facial verification is required on every QR attendance scan. Contact your administrator to reset your Face ID.'
                                    : 'Enroll your face once using deep-learning facial recognition so only you can mark attendance with your Student ID.'}
                            </p>
                        </div>
                        {student?.hasFaceId ? (
                            <span className="status-badge present">Enrolled</span>
                        ) : (
                            <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => setShowFaceEnroll(true)}
                            >
                                <Sparkles size={14} />
                                Enroll Face ID
                            </button>
                        )}
                    </div>
                </div>

                <div className="profile-section">
                    <h2>Appearance</h2>
                    <div className="account-row">
                        <div>
                            <p style={{ fontWeight: 500 }}>Color Theme</p>
                            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: 2 }}>
                                Switch between dark and light mode
                            </p>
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
                    <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Key size={16} color="var(--accent-primary)" /> Change Password
                    </h2>
                    <form onSubmit={handleChangePassword}>
                        <div className="input-group">
                            <label htmlFor="cur-pw">Current Password</label>
                            <input
                                id="cur-pw"
                                type="password"
                                className="input"
                                value={currentPassword}
                                onChange={(e) => setCurrentPassword(e.target.value)}
                                required
                            />
                        </div>
                        <div className="profile-form-row" style={{ marginTop: 16 }}>
                            <div className="input-group" style={{ marginTop: 0 }}>
                                <label htmlFor="new-pw">New Password</label>
                                <input
                                    id="new-pw"
                                    type="password"
                                    className="input"
                                    value={newPassword}
                                    onChange={(e) => setNewPassword(e.target.value)}
                                    required
                                    minLength={6}
                                />
                            </div>
                            <div className="input-group" style={{ marginTop: 0 }}>
                                <label htmlFor="cnf-pw">Confirm New Password</label>
                                <input
                                    id="cnf-pw"
                                    type="password"
                                    className="input"
                                    value={confirmPassword}
                                    onChange={(e) => setConfirmPassword(e.target.value)}
                                    required
                                    minLength={6}
                                />
                            </div>
                        </div>
                        <div className="profile-form-actions">
                            <button type="submit" className="btn btn-primary" disabled={saving}>
                                {saving ? 'Updating...' : 'Update Password'}
                            </button>
                        </div>
                    </form>
                </div>
            </div>

            <FaceBiometricModal
                isOpen={showFaceEnroll}
                mode="register"
                studentName={student?.fullName}
                studentId={student?.studentId}
                onClose={() => setShowFaceEnroll(false)}
                onSuccess={async (res) => {
                    setShowFaceEnroll(false);
                    await refreshStudent();
                    showToast('success', res.message || 'Face ID enrolled successfully!');
                }}
            />

            {toast && (
                <div className={`toast toast-${toast.type}`}>
                    <span className="toast-icon">
                        {toast.type === 'success' ? <CircleCheck size={16} /> : <AlertTriangle size={16} />}
                    </span>
                    {toast.message}
                </div>
            )}
        </div>
    );
}
