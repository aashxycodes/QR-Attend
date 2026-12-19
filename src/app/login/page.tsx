'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { GoogleLogin } from '@react-oauth/google';
import { ClipboardCheck, Eye, EyeOff, ArrowRight, AlertTriangle } from '../components/Icons';

export default function LoginPage() {
    const [isRegister, setIsRegister] = useState(false);
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [setupKey, setSetupKey] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const router = useRouter();

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setLoading(true);

        try {
            const endpoint = isRegister ? '/api/auth/register' : '/api/auth/login';
            const body = isRegister ? { name, email, password, setupKey } : { email, password };

            const res = await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });

            const data = await res.json();

            if (!res.ok) {
                setError(data.error || 'Something went wrong');
                return;
            }

            if (data.user?.role === 'teacher') {
                router.push('/teacher/dashboard');
            } else {
                router.push('/dashboard');
            }
        } catch {
            setError('Network error. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    const handleGoogleSuccess = async (credentialResponse: { credential?: string }) => {
        setError('');
        setLoading(true);
        try {
            const res = await fetch('/api/auth/google', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ credential: credentialResponse.credential }),
            });

            const data = await res.json();

            if (!res.ok) {
                setError(data.error || 'Google login failed');
                return;
            }

            if (data.user?.role === 'teacher') {
                router.push('/teacher/dashboard');
            } else {
                router.push('/dashboard');
            }
        } catch {
            setError('Network error during Google login.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="auth-page">
            <div className="auth-card">
                <Link href="/" className="navbar-brand" style={{ marginBottom: 32, display: 'inline-flex' }}>
                    <span className="brand-icon"><ClipboardCheck size={15} color="#fff" /></span>
                    <span className="brand-name">Attend<span className="brand-accent">X</span></span>
                </Link>

                <h1>{isRegister ? 'Create admin account' : 'Sign in'}</h1>
                <p className="auth-subtitle">
                    {isRegister ? 'Bootstrap the first administrator or use an Admin Setup Key' : 'Access your sessions and roster'}
                </p>

                {error && (
                    <div className="alert alert-error">
                        <span className="alert-icon"><AlertTriangle size={16} /></span>
                        {error}
                    </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '8px' }}>
                    <GoogleLogin
                        onSuccess={handleGoogleSuccess}
                        onError={() => setError('Google login failed')}
                        theme="outline"
                        size="large"
                        width="100%"
                        text={isRegister ? 'signup_with' : 'signin_with'}
                    />
                </div>

                <div className="auth-divider">
                    <span>or</span>
                </div>

                <form onSubmit={handleSubmit}>
                    {isRegister && (
                        <>
                            <div className="input-group">
                                <label htmlFor="name">Full name</label>
                                <input
                                    id="name"
                                    className="input"
                                    type="text"
                                    placeholder="Alex Morgan"
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    required
                                />
                            </div>
                            <div className="input-group">
                                <label htmlFor="setup-key">Admin Setup Key (if required)</label>
                                <input
                                    id="setup-key"
                                    className="input"
                                    type="password"
                                    placeholder="Only required after first admin exists"
                                    value={setupKey}
                                    onChange={(e) => setSetupKey(e.target.value)}
                                />
                            </div>
                        </>
                    )}
                    <div className="input-group">
                        <label htmlFor="email">Email</label>
                        <input
                            id="email"
                            className="input"
                            type="email"
                            placeholder="you@example.com"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            required
                        />
                    </div>
                    <div className="input-group">
                        <label htmlFor="password">Password</label>
                        <div style={{ position: 'relative' }}>
                            <input
                                id="password"
                                className="input"
                                type={showPassword ? 'text' : 'password'}
                                placeholder="Minimum 6 characters"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                required
                                minLength={6}
                                style={{ paddingRight: '44px' }}
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword(!showPassword)}
                                style={{
                                    position: 'absolute',
                                    right: '10px',
                                    top: '50%',
                                    transform: 'translateY(-50%)',
                                    background: 'none',
                                    border: 'none',
                                    color: 'var(--text-muted)',
                                    cursor: 'pointer',
                                    padding: '4px',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                }}
                                aria-label={showPassword ? 'Hide password' : 'Show password'}
                            >
                                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                            </button>
                        </div>
                    </div>
                    <button type="submit" className="btn btn-primary w-full" disabled={loading} style={{ marginTop: '20px' }}>
                        {loading ? (
                            <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <span className="spinner" style={{ width: '16px', height: '16px', borderWidth: '2px' }} />
                                Please wait...
                            </span>
                        ) : (
                            <>
                                {isRegister ? 'Create account' : 'Sign in'}
                                <span className="btn-icon"><ArrowRight size={15} /></span>
                            </>
                        )}
                    </button>
                </form>

                <div className="auth-toggle">
                    {isRegister ? 'Already registered?' : 'No account yet?'}{' '}
                    <button
                        type="button"
                        onClick={() => { setIsRegister(!isRegister); setError(''); }}
                        style={{
                            background: 'none',
                            border: 'none',
                            color: 'var(--accent-primary)',
                            cursor: 'pointer',
                            fontFamily: 'var(--font-primary)',
                            fontWeight: 500,
                            fontSize: '0.875rem',
                        }}
                    >
                        {isRegister ? 'Sign in' : 'Create account'}
                    </button>
                    <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <Link href="/teacher/login" style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                            Teacher? Go to Teacher Portal
                        </Link>
                        <Link href="/student/login" style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                            Student? Go to Student Portal
                        </Link>
                    </div>
                </div>
            </div>
        </div>
    );
}
