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
    Users,
    GraduationCap,
    BookOpen,
    Sun,
    Moon,
} from './Icons';
import { useTheme } from '../providers';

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
    const { theme, toggleTheme } = useTheme();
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
        if (path === '/dashboard/students') return 'students';
        if (path === '/dashboard/teachers') return 'teachers';
        if (path === '/dashboard/subjects') return 'subjects';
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
                <Link href={user ? '/dashboard' : '/'} className="navbar-brand" id="nav-brand">
                    <span className="brand-icon"><ClipboardCheck size={15} color="#fff" /></span>
                    <span className="brand-name">
                        Attend<span className="brand-accent">X</span>
                    </span>
                </Link>

                {isLandingGuest ? (
                    <div className="navbar-links-wrapper">
                        <a href="#workflow" className="nav-item-btn">Workflow</a>
                        <a href="#features" className="nav-item-btn">Capabilities</a>
                        <div className="nav-divider" />
                        <button
                            type="button"
                            onClick={toggleTheme}
                            className="nav-item-btn"
                            aria-label="Toggle color theme"
                            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                        >
                            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
                        </button>
                        <Link href="/student/login" className="nav-item-btn">
                            <GraduationCap size={15} />
                            Student Portal
                        </Link>
                        <Link href="/teacher/login" className="nav-item-btn">
                            <BookOpen size={15} />
                            Teacher Portal
                        </Link>
                        <Link href="/login" className="btn btn-primary btn-sm">
                            Admin Sign In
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
                            href="/dashboard/students"
                            className={`nav-item-btn ${activeKey === 'students' ? 'is-active' : ''}`}
                            id="nav-btn-students"
                        >
                            <span className="nav-item-icon"><Users size={15} /></span>
                            <span className="nav-item-label">Students</span>
                        </Link>

                        <Link
                            href="/dashboard/teachers"
                            className={`nav-item-btn ${activeKey === 'teachers' ? 'is-active' : ''}`}
                            id="nav-btn-teachers"
                        >
                            <span className="nav-item-icon"><BookOpen size={15} /></span>
                            <span className="nav-item-label">Teachers</span>
                        </Link>

                        <Link
                            href="/dashboard/subjects"
                            className={`nav-item-btn ${activeKey === 'subjects' ? 'is-active' : ''}`}
                            id="nav-btn-subjects"
                        >
                            <span className="nav-item-icon"><ClipboardCheck size={15} /></span>
                            <span className="nav-item-label">Subjects</span>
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
                            type="button"
                            onClick={toggleTheme}
                            className="nav-item-btn"
                            aria-label="Toggle color theme"
                            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                        >
                            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
                        </button>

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

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <button
                        type="button"
                        onClick={toggleTheme}
                        className="nav-mobile-theme-btn"
                        aria-label="Toggle color theme"
                        title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                    >
                        {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
                    </button>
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
            </div>

            <div className={`nav-mobile-drawer ${mobileOpen ? 'is-open' : ''}`}>
                {isLandingGuest ? (
                    <div className="mobile-nav-links">
                        <a href="#workflow" onClick={() => setMobileOpen(false)} className="mobile-nav-item">
                            <span className="mobile-title">Workflow</span>
                        </a>
                        <a href="#features" onClick={() => setMobileOpen(false)} className="mobile-nav-item">
                            <span className="mobile-title">Capabilities</span>
                        </a>
                        <button type="button" onClick={toggleTheme} className="mobile-nav-item">
                            <span className="mobile-icon-box">{theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}</span>
                            <span className="mobile-title">{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
                        </button>
                        <div className="mobile-divider" />
                        <Link href="/student/login" onClick={() => setMobileOpen(false)} className="mobile-nav-item">
                            <span className="mobile-icon-box"><GraduationCap size={16} /></span>
                            <span className="mobile-title">Student Portal</span>
                        </Link>
                        <Link href="/teacher/login" onClick={() => setMobileOpen(false)} className="mobile-nav-item">
                            <span className="mobile-icon-box"><BookOpen size={16} /></span>
                            <span className="mobile-title">Teacher Portal</span>
                        </Link>
                        <Link
                            href="/login"
                            onClick={() => setMobileOpen(false)}
                            className="btn btn-primary"
                            style={{ textAlign: 'center', marginTop: 8 }}
                        >
                            Admin Sign In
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
                            >
                                <span className="mobile-icon-box"><LayoutDashboard size={16} /></span>
                                <span className="mobile-title">Sessions</span>
                            </Link>

                            <Link
                                href="/dashboard/students"
                                onClick={() => setMobileOpen(false)}
                                className={`mobile-nav-item ${activeKey === 'students' ? 'is-active' : ''}`}
                            >
                                <span className="mobile-icon-box"><Users size={16} /></span>
                                <span className="mobile-title">Students</span>
                            </Link>

                            <Link
                                href="/dashboard/teachers"
                                onClick={() => setMobileOpen(false)}
                                className={`mobile-nav-item ${activeKey === 'teachers' ? 'is-active' : ''}`}
                            >
                                <span className="mobile-icon-box"><BookOpen size={16} /></span>
                                <span className="mobile-title">Teachers</span>
                            </Link>

                            <Link
                                href="/dashboard/subjects"
                                onClick={() => setMobileOpen(false)}
                                className={`mobile-nav-item ${activeKey === 'subjects' ? 'is-active' : ''}`}
                            >
                                <span className="mobile-icon-box"><ClipboardCheck size={16} /></span>
                                <span className="mobile-title">Subjects</span>
                            </Link>

                            <Link
                                href="/dashboard/analytics"
                                onClick={() => setMobileOpen(false)}
                                className={`mobile-nav-item ${activeKey === 'analytics' ? 'is-active' : ''}`}
                            >
                                <span className="mobile-icon-box"><BarChart3 size={16} /></span>
                                <span className="mobile-title">Analytics</span>
                            </Link>

                            <Link
                                href="/dashboard/profile"
                                onClick={() => setMobileOpen(false)}
                                className={`mobile-nav-item ${activeKey === 'profile' ? 'is-active' : ''}`}
                            >
                                <span className="mobile-icon-box"><User size={16} /></span>
                                <span className="mobile-title">Profile</span>
                            </Link>

                            <button type="button" onClick={toggleTheme} className="mobile-nav-item">
                                <span className="mobile-icon-box">{theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}</span>
                                <span className="mobile-title">{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
                            </button>

                            <div className="mobile-divider" />

                            <button
                                onClick={() => { setMobileOpen(false); handleLogout(); }}
                                disabled={loggingOut}
                                className="mobile-nav-item mobile-logout-btn"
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
