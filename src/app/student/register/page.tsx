'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { GraduationCap, Eye, EyeOff, ArrowRight, AlertTriangle, Sun, Moon } from '@/app/components/Icons';
import { useTheme } from '@/app/providers';

export default function StudentRegisterPage() {
    const router = useRouter();
    const { theme, toggleTheme } = useTheme();

    const [studentId, setStudentId] = useState('');
    const [fullName, setFullName] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');

        if (password.length < 6) {
            setError('Password must be at least 6 characters.');
            return;
        }
        if (password !== confirmPassword) {
            setError('Passwords do not match.');
            return;
        }

        setLoading(true);
        try {
            const res = await fetch('/api/student/auth/register', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    studentId,
                    fullName,
                    password,
                    confirmPassword,
                }),
            });

            const data = await res.json();
            if (!res.ok) {
                setError(data.error || 'Registration failed.');
                return;
            }

            router.push('/student/dashboard');
        } catch {
            setError('Network error. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="auth-page">
            <div className="auth-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28 }}>
                    <Link href="/" className="navbar-brand">
                        <span className="brand-icon"><GraduationCap size={16} color="#fff" /></span>
                        <span className="brand-name">Attend<span className="brand-accent">X</span></span>
                    </Link>
                    <button type="button" onClick={toggleTheme} className="btn btn-ghost btn-sm" aria-label="Toggle theme">
                        {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
                    </button>
                </div>

                <h1>Activate Student Account</h1>
                <p className="auth-subtitle">
                    Your Student ID and Full Name must match the administrator registry.
                </p>

                {error && (
                    <div className="alert alert-error">
                        <span className="alert-icon"><AlertTriangle size={16} /></span>
                        {error}
                    </div>
                )}

                <form onSubmit={handleSubmit}>
                    <div className="input-group">
                        <label htmlFor="reg-student-id">Student ID</label>
                        <input
                            id="reg-student-id"
                            className="input"
                            type="text"
                            placeholder="e.g., STU2026001"
                            value={studentId}
                            onChange={(e) => setStudentId(e.target.value)}
                            required
                            autoFocus
                            style={{ fontFamily: 'var(--font-mono)', textTransform: 'uppercase' }}
                        />
                    </div>

                    <div className="input-group">
                        <label htmlFor="reg-full-name">Registered Full Name</label>
                        <input
                            id="reg-full-name"
                            className="input"
                            type="text"
                            placeholder="Exact name in college records"
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            required
                        />
                    </div>

                    <div className="input-group">
                        <label htmlFor="reg-password">Password</label>
                        <div style={{ position: 'relative' }}>
                            <input
                                id="reg-password"
                                className="input"
                                type={showPassword ? 'text' : 'password'}
                                placeholder="Minimum 6 characters"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                required
                                minLength={6}
                                style={{ paddingRight: '42px' }}
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword(!showPassword)}
                                style={{
                                    position: 'absolute',
                                    right: 10,
                                    top: '50%',
                                    transform: 'translateY(-50%)',
                                    background: 'none',
                                    border: 'none',
                                    color: 'var(--text-muted)',
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    padding: 4,
                                }}
                                aria-label={showPassword ? 'Hide password' : 'Show password'}
                            >
                                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                            </button>
                        </div>
                    </div>

                    <div className="input-group">
                        <label htmlFor="reg-confirm-password">Confirm Password</label>
                        <input
                            id="reg-confirm-password"
                            className="input"
                            type={showPassword ? 'text' : 'password'}
                            placeholder="Re-enter password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            required
                            minLength={6}
                        />
                    </div>

                    <button type="submit" className="btn btn-primary w-full" disabled={loading} style={{ marginTop: 22 }}>
                        {loading ? (
                            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} />
                                Verifying...
                            </span>
                        ) : (
                            <>
                                Verify & Create Account
                                <span className="btn-icon"><ArrowRight size={15} /></span>
                            </>
                        )}
                    </button>
                </form>

                <div className="auth-toggle">
                    Already activated? <Link href="/student/login">Sign In</Link>
                </div>
            </div>
        </div>
    );
}
