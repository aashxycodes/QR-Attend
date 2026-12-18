'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { GraduationCap, Eye, EyeOff, ArrowRight, AlertTriangle, Sun, Moon } from '@/app/components/Icons';
import { useTheme } from '@/app/providers';

function StudentLoginContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const redirectTo = searchParams.get('redirect') || '/student/dashboard';
    const { theme, toggleTheme } = useTheme();

    const [studentId, setStudentId] = useState('');
    const [password, setPassword] = useState('');
    const [rememberMe, setRememberMe] = useState(true);
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setLoading(true);

        try {
            const res = await fetch('/api/student/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ studentId, password, rememberMe }),
            });

            const data = await res.json();
            if (!res.ok) {
                setError(data.error || 'Sign in failed.');
                return;
            }

            router.push(redirectTo);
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
                    <button
                        type="button"
                        onClick={toggleTheme}
                        className="btn btn-ghost btn-sm"
                        aria-label="Toggle theme"
                    >
                        {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
                    </button>
                </div>

                <h1>Student Sign In</h1>
                <p className="auth-subtitle">Sign in with your registered Student ID and password</p>

                {error && (
                    <div className="alert alert-error">
                        <span className="alert-icon"><AlertTriangle size={16} /></span>
                        {error}
                    </div>
                )}

                <form onSubmit={handleSubmit}>
                    <div className="input-group">
                        <label htmlFor="student-id">Student ID</label>
                        <input
                            id="student-id"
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
                        <label htmlFor="student-password">Password</label>
                        <div style={{ position: 'relative' }}>
                            <input
                                id="student-password"
                                className="input"
                                type={showPassword ? 'text' : 'password'}
                                placeholder="Enter your password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                required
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

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 14, fontSize: '0.825rem' }}>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: 'var(--text-secondary)', cursor: 'pointer' }}>
                            <input
                                type="checkbox"
                                checked={rememberMe}
                                onChange={(e) => setRememberMe(e.target.checked)}
                                style={{ accentColor: 'var(--accent-primary-solid)' }}
                            />
                            Remember session
                        </label>
                        <Link href="/student/forgot-password">Forgot password?</Link>
                    </div>

                    <button type="submit" className="btn btn-primary w-full" disabled={loading} style={{ marginTop: 22 }}>
                        {loading ? (
                            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} />
                                Signing in...
                            </span>
                        ) : (
                            <>
                                Sign In
                                <span className="btn-icon"><ArrowRight size={15} /></span>
                            </>
                        )}
                    </button>
                </form>

                <div className="auth-toggle">
                    First time here? <Link href="/student/register">Activate Student Account</Link>
                    <div style={{ marginTop: 10 }}>
                        <Link href="/login" style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                            Administrator / Faculty Sign In
                        </Link>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default function StudentLoginPage() {
    return (
        <Suspense fallback={<div className="loading-container"><div className="spinner" /><p>Loading...</p></div>}>
            <StudentLoginContent />
        </Suspense>
    );
}
