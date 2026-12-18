'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import {
    LayoutDashboard,
    BarChart3,
    User,
    LogOut,
    ClipboardCheck,
} from './Icons';

interface UserInfo {
    userId?: string;
    email?: string;
    name?: string;
    role?: string;
}

interface NavbarProps {
    variant?: 'dashboard' | 'landing' | 'auto';
}

export default function Navbar({ variant = 'auto' }: NavbarProps) {
    const router = useRouter();
    const pathname = usePathname();
    const [user, setUser] = useState<UserInfo | null>(null);
    const [loggingOut, setLoggingOut] = useState(false);
    const [mobileOpen, setMobileOpen] = useState(false);
    const [scrolled, setScrolled] = useState(false);

    useEffect(() => {
        const handleScroll = () => setScrolled(window.scrollY > 10);
        window.addEventListener('scroll', handleScroll, { passive: true });
        handleScroll();
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    useEffect(() => {
        setMobileOpen(false);
    }, [pathname]);

    const fetchUser = useCallback(async () => {
        try {
            const res = await fetch('/api/auth/me');
            if (res.ok) {
                const data = await res.json();
                setUser(data.user);
            }
        } catch {
            // Ignore if not logged in
        }
    }, []);

    useEffect(() => {
        fetchUser();
    }, [fetchUser]);

    const isLandingGuest = (variant === 'landing' || (variant === 'auto' && pathname === '/')) && !user;

    function getActiveKey(path: string): string | null {
        if (isLandingGuest) return null;
        if (path === '/dashboard/analytics') return 'analytics';
        if (path === '/dashboard/profile') return 'profile';
        if (path.startsWith('/dashboard')) return 'dashboard';
        return null;
    }

    const handleLogout = async () => {
        setLoggingOut(true);
        try {
            await fetch('/api/auth/logout', { method: 'POST' });
            setUser(null);
            router.push('/');
        } catch (err) {
            console.error('Logout error:', err);
        } finally {
            setLoggingOut(false);
        }
    };

    const initials = user?.name
        ? user.name.split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2)
        : 'U';

    const activeKey = getActiveKey(pathname);

    return (
        <nav
            className={`navbar ${scrolled ? 'navbar-scrolled' : ''}`}
            aria-label="Main Navigation"
        >
            <div className="nav-content-wrapper">
                {/* Brand */}
                <Link href={user ? '/dashboard' : '/'} className="navbar-brand" id="nav-brand">
                    <span className="brand-icon"><ClipboardCheck size={15} color="#fff" /></span>
                    <span className="brand-name">
                        Attend<span className="brand-accent">X</span>
                    </span>
                </Link>

                {/* Desktop Navigation */}
                {isLandingGuest ? (
                    <div className="navbar-links-wrapper">
                        <a href="#workflow" className="nav-item-btn">Workflow</a>
                        <a href="#features" className="nav-item-btn">Capabilities</a>
                        <div className="nav-divider" />
                        <Link href="/login" className="nav-item-btn">Sign In</Link>
                        <Link href="/login" className="btn btn-primary btn-sm">
                            Get Started
                        </Link>
                    </div>
                ) : (
                    <div className="navbar-links-wrapper">
                        <Link
                            href="/dashboard"
                            className={`nav-item-btn ${activeKey === 'dashboard' ? 'is-active' : ''}`}
                            id="nav-btn-dashboard"
                        >
                            <span className="nav-item-icon"><LayoutDashboard size={15} /></span>
                            <span className="nav-item-label">Sessions</span>
                        </Link>

                        <Link
                            href="/dashboard/analytics"
                            className={`nav-item-btn ${activeKey === 'analytics' ? 'is-active' : ''}`}
                            id="nav-btn-analytics"
                        >
                            <span className="nav-item-icon"><BarChart3 size={15} /></span>
                            <span className="nav-item-label">Analytics</span>
                        </Link>

                        <Link
                            href="/dashboard/profile"
                            className={`nav-item-btn ${activeKey === 'profile' ? 'is-active' : ''}`}
                            id="nav-btn-profile"
                        >
                            {user ? (
                                <span className="nav-avatar-mini">{initials}</span>
                            ) : (
                                <span className="nav-item-icon"><User size={15} /></span>
                            )}
                            <span className="nav-item-label">Profile</span>
                        </Link>

                        <div className="nav-divider" />

                        <button
                            onClick={handleLogout}
                            disabled={loggingOut}
                            className="nav-item-btn nav-logout-btn"
                            id="nav-btn-logout"
                            title="Sign out"
                        >
                            {loggingOut ? (
                                <span className="nav-spinner" />
                            ) : (
                                <span className="nav-item-icon"><LogOut size={15} /></span>
                            )}
                            <span className="nav-item-label">
                                {loggingOut ? 'Signing out...' : 'Logout'}
                            </span>
                        </button>
                    </div>
                )}

                {/* Mobile toggle */}
                <button
                    className={`nav-mobile-toggle ${mobileOpen ? 'is-active' : ''}`}
                    onClick={() => setMobileOpen(!mobileOpen)}
                    aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
                    id="nav-mobile-toggle-btn"
                >
                    <span className="hamburger-line top" />
                    <span className="hamburger-line middle" />
                    <span className="hamburger-line bottom" />
                </button>
            </div>

            {/* Mobile drawer */}
            <div className={`nav-mobile-drawer ${mobileOpen ? 'is-open' : ''}`}>
                {isLandingGuest ? (
                    <div className="mobile-nav-links">
                        <a href="#workflow" onClick={() => setMobileOpen(false)} className="mobile-nav-item">
                            <span className="mobile-title">Workflow</span>
                        </a>
                        <a href="#features" onClick={() => setMobileOpen(false)} className="mobile-nav-item">
                            <span className="mobile-title">Capabilities</span>
                        </a>
                        <div className="mobile-divider" />
                        <Link href="/login" onClick={() => setMobileOpen(false)} className="mobile-nav-item">
                            <span className="mobile-title">Sign In</span>
                        </Link>
                        <Link
                            href="/login"
                            onClick={() => setMobileOpen(false)}
                            className="btn btn-primary"
                            style={{ textAlign: 'center', marginTop: 8 }}
                        >
                            Get Started
                        </Link>
                    </div>
                ) : (
                    <>
                        {user && (
                            <div className="mobile-user-card">
                                <div className="mobile-avatar">{initials}</div>
                                <div className="mobile-user-details">
                                    <span className="mobile-user-name">{user.name || 'User'}</span>
                                    <span className="mobile-user-email">{user.email}</span>
                                </div>
                                <span className="mobile-role-badge">{user.role || 'Teacher'}</span>
                            </div>
                        )}

                        <div className="mobile-nav-links">
                            <Link
                                href="/dashboard"
                                onClick={() => setMobileOpen(false)}
                                className={`mobile-nav-item ${activeKey === 'dashboard' ? 'is-active' : ''}`}
                                id="mobile-nav-dashboard"
                            >
                                <span className="mobile-icon-box"><LayoutDashboard size={16} /></span>
                                <span className="mobile-title">Sessions</span>
                            </Link>

                            <Link
                                href="/dashboard/analytics"
                                onClick={() => setMobileOpen(false)}
                                className={`mobile-nav-item ${activeKey === 'analytics' ? 'is-active' : ''}`}
                                id="mobile-nav-analytics"
                            >
                                <span className="mobile-icon-box"><BarChart3 size={16} /></span>
                                <span className="mobile-title">Analytics</span>
                            </Link>

                            <Link
                                href="/dashboard/profile"
                                onClick={() => setMobileOpen(false)}
                                className={`mobile-nav-item ${activeKey === 'profile' ? 'is-active' : ''}`}
                                id="mobile-nav-profile"
                            >
                                <span className="mobile-icon-box"><User size={16} /></span>
                                <span className="mobile-title">Profile</span>
                            </Link>

                            <div className="mobile-divider" />

                            <button
                                onClick={() => { setMobileOpen(false); handleLogout(); }}
                                disabled={loggingOut}
                                className="mobile-nav-item mobile-logout-btn"
                                id="mobile-nav-logout"
                            >
                                <span className="mobile-icon-box" style={{ color: 'var(--accent-danger)' }}>
                                    {loggingOut ? <span className="nav-spinner" /> : <LogOut size={16} />}
                                </span>
                                <span className="mobile-title">
                                    {loggingOut ? 'Signing out...' : 'Logout'}
                                </span>
                            </button>
                        </div>
                    </>
                )}
            </div>
        </nav>
    );
}
