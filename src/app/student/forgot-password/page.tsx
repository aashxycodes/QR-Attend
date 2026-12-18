'use client';

import { useState } from 'react';
import Link from 'next/link';
import { GraduationCap, AlertTriangle, CircleCheck, ArrowRight } from '@/app/components/Icons';

export default function StudentForgotPasswordPage() {
    const [step, setStep] = useState<'request' | 'reset'>('request');
    const [studentId, setStudentId] = useState('');
    const [email, setEmail] = useState('');
    const [resetCode, setResetCode] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');

    const handleRequestCode = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setMessage('');
        setLoading(true);
        try {
            const res = await fetch('/api/student/auth/forgot-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'request', studentId, email }),
            });
            const data = await res.json();
            if (!res.ok) {
                setError(data.error || 'Could not request reset code.');
                return;
            }
            if (data.devResetCode) {
                setResetCode(data.devResetCode);
                setMessage(`${data.message} (Dev code pre-filled: ${data.devResetCode})`);
            } else {
                setMessage(data.message);
            }
            setStep('reset');
        } catch {
            setError('Network error. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    const handleResetPassword = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setMessage('');

        if (newPassword !== confirmPassword) {
            setError('Passwords do not match.');
            return;
        }

        setLoading(true);
        try {
            const res = await fetch('/api/student/auth/forgot-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'reset',
                    studentId,
                    resetCode,
                    newPassword,
                    confirmPassword,
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                setError(data.error || 'Could not reset password.');
                return;
            }
            setMessage(data.message);
        } catch {
            setError('Network error. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="auth-page">
            <div className="auth-card">
                <Link href="/student/login" className="navbar-brand" style={{ marginBottom: 24, display: 'inline-flex' }}>
                    <span className="brand-icon"><GraduationCap size={16} color="#fff" /></span>
                    <span className="brand-name">Attend<span className="brand-accent">X</span></span>
                </Link>

                <h1>Reset Password</h1>
                <p className="auth-subtitle">
                    {step === 'request'
                        ? 'Verify your Student ID and registered email, or switch to enter an admin-issued reset code.'
                        : 'Enter your 8-character reset code and choose a new password.'}
                </p>

                {error && (
                    <div className="alert alert-error">
                        <span className="alert-icon"><AlertTriangle size={16} /></span>
                        {error}
                    </div>
                )}

                {message && (
                    <div className="alert alert-success">
                        <span className="alert-icon"><CircleCheck size={16} /></span>
                        {message}
                    </div>
                )}

                {step === 'request' ? (
                    <form onSubmit={handleRequestCode}>
                        <div className="input-group">
                            <label htmlFor="fp-student-id">Student ID</label>
                            <input
                                id="fp-student-id"
                                className="input"
                                type="text"
                                placeholder="STU2026001"
                                value={studentId}
                                onChange={(e) => setStudentId(e.target.value)}
                                required
                                style={{ fontFamily: 'var(--font-mono)', textTransform: 'uppercase' }}
                            />
                        </div>
                        <div className="input-group">
                            <label htmlFor="fp-email">Registered Email</label>
                            <input
                                id="fp-email"
                                className="input"
                                type="email"
                                placeholder="student@college.edu"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                required
                            />
                        </div>
                        <button type="submit" className="btn btn-primary w-full" disabled={loading} style={{ marginTop: 20 }}>
                            {loading ? 'Sending...' : <>Request Reset Code <ArrowRight size={15} /></>}
                        </button>
                        <button
                            type="button"
                            className="btn btn-secondary w-full"
                            style={{ marginTop: 10 }}
                            onClick={() => { setError(''); setMessage(''); setStep('reset'); }}
                        >
                            I already have an admin reset code
                        </button>
                    </form>
                ) : (
                    <form onSubmit={handleResetPassword}>
                        <div className="input-group">
                            <label htmlFor="fp-reset-id">Student ID</label>
                            <input
                                id="fp-reset-id"
                                className="input"
                                type="text"
                                placeholder="STU2026001"
                                value={studentId}
                                onChange={(e) => setStudentId(e.target.value)}
                                required
                                style={{ fontFamily: 'var(--font-mono)', textTransform: 'uppercase' }}
                            />
                        </div>
                        <div className="input-group">
                            <label htmlFor="fp-code">Reset Code</label>
                            <input
                                id="fp-code"
                                className="input"
                                type="text"
                                placeholder="8-character code"
                                value={resetCode}
                                onChange={(e) => setResetCode(e.target.value.toUpperCase())}
                                required
                                style={{ fontFamily: 'var(--font-mono)' }}
                            />
                        </div>
                        <div className="input-group">
                            <label htmlFor="fp-new-pw">New Password</label>
                            <input
                                id="fp-new-pw"
                                className="input"
                                type="password"
                                placeholder="Minimum 6 characters"
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                required
                                minLength={6}
                            />
                        </div>
                        <div className="input-group">
                            <label htmlFor="fp-confirm-pw">Confirm Password</label>
                            <input
                                id="fp-confirm-pw"
                                className="input"
                                type="password"
                                placeholder="Re-enter password"
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                                required
                                minLength={6}
                            />
                        </div>
                        <button type="submit" className="btn btn-primary w-full" disabled={loading} style={{ marginTop: 20 }}>
                            {loading ? 'Updating...' : 'Reset Password'}
                        </button>
                    </form>
                )}

                <div className="auth-toggle">
                    <Link href="/student/login">Back to Student Sign In</Link>
                </div>
            </div>
        </div>
    );
}
