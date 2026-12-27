'use client';

import React, { useState, useEffect, useCallback, useRef, createContext, useContext } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
    LayoutDashboard,
    Upload,
    Calendar,
    Clock,
    HistoryIcon,
    User,
    Settings,
    LogOut,
    BookOpen,
    PanelLeftClose,
    PanelLeftOpen,
    Sun,
    Moon,
} from '@/app/components/Icons';
import { useTheme } from '@/app/providers';

export interface TeacherProfile {
    id: string;
    teacherId: string;
    fullName: string;
    email: string;
    assignedSubject?: {
        id: string;
        subjectName: string;
        subjectCode: string;
    } | null;
    department: string;
    phone: string;
    institution: string;
    bio: string;
    profilePicture: string | null;
    createdAt: string;
}

interface TeacherPortalContextValue {
    teacher: TeacherProfile | null;
    refreshTeacher: () => Promise<void>;
}

const TeacherPortalContext = createContext<TeacherPortalContextValue>({
    teacher: null,
    refreshTeacher: async () => {},
});

export function useTeacherPortal() {
    return useContext(TeacherPortalContext);
}

const NAV_ITEMS = [
    { href: '/teacher/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/teacher/upload-timetable', label: 'Upload Timetable', icon: Upload },
    { href: '/teacher/timetable', label: 'My Timetable', icon: Calendar },
    { href: '/teacher/today', label: "Today's Classes", icon: Clock },
    { href: '/teacher/history', label: 'Attendance History', icon: HistoryIcon },
    { href: '/teacher/profile', label: 'My Profile', icon: User },
    { href: '/teacher/settings', label: 'Settings', icon: Settings },
];

export default function TeacherPortalLayout({ children }: { children: React.ReactNode }) {
    const pathname = usePathname();
    const pathnameRef = useRef(pathname);
    pathnameRef.current = pathname;
    const router = useRouter();
    const { theme, toggleTheme } = useTheme();

    const [teacher, setTeacher] = useState<TeacherProfile | null>(null);
    const [loading, setLoading] = useState(true);
    const [collapsed, setCollapsed] = useState(false);
    const [mobileOpen, setMobileOpen] = useState(false);
    const [confirmLogout, setConfirmLogout] = useState(false);
    const [loggingOut, setLoggingOut] = useState(false);

    const refreshTeacher = useCallback(async () => {
        try {
            const res = await fetch('/api/teacher/auth/me', { cache: 'no-store' });
            if (!res.ok) {
                router.replace(`/teacher/login?redirect=${encodeURIComponent(pathnameRef.current || '/teacher/dashboard')}`);
                return;
            }
            const data = await res.json();
            if (!data.teacher) {
                router.replace('/teacher/login');
                return;
            }
            setTeacher(data.teacher);
        } catch {
            router.replace('/teacher/login');
        } finally {
            setLoading(false);
        }
    }, [router]);

    useEffect(() => {
        refreshTeacher();
    }, [refreshTeacher]);

    useEffect(() => {
        setMobileOpen(false);
    }, [pathname]);

    const handleLogout = async () => {
        setLoggingOut(true);
        try {
            await fetch('/api/auth/logout', { method: 'POST' });
            router.push('/teacher/login');
        } finally {
            setLoggingOut(false);
            setConfirmLogout(false);
        }
    };

    if (loading) {
        return (
            <div className="loading-container" style={{ minHeight: '100vh' }}>
                <div className="spinner" />
                <p>Loading teacher portal...</p>
            </div>
        );
    }

    if (!teacher) return null;

    const initials = teacher.fullName
        .split(' ')
        .map((n) => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2);

    return (
        <TeacherPortalContext.Provider value={{ teacher, refreshTeacher }}>
            <div className="student-shell">
                <aside className={`student-sidebar ${collapsed ? 'collapsed' : ''}`} aria-label="Teacher Sidebar">
                    <div className="student-sidebar-top">
                        <div className="student-sidebar-brand-row">
                            {!collapsed && (
                                <Link href="/teacher/dashboard" className="navbar-brand">
                                    <span className="brand-icon"><BookOpen size={15} color="#fff" /></span>
                                    <span className="brand-name">Attend<span className="brand-accent">X</span></span>
                                </Link>
                            )}
                            <button
                                type="button"
                                className="sidebar-collapse-btn"
                                onClick={() => setCollapsed(!collapsed)}
                                aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                                title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                            >
                                {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
                            </button>
                        </div>

                        <div className="student-profile-chip">
                            <div className="student-avatar">
                                {teacher.profilePicture ? (
                                    <img src={teacher.profilePicture} alt={teacher.fullName} />
                                ) : (
                                    initials
                                )}
                            </div>
                            {!collapsed && (
                                <div style={{ minWidth: 0, flex: 1 }}>
                                    <div style={{ fontWeight: 600, fontSize: '0.85rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                        {teacher.fullName}
                                    </div>
                                    <div style={{ fontSize: '0.72rem', color: 'var(--accent-primary)', fontFamily: 'var(--font-mono)' }}>
                                        {teacher.teacherId}
                                    </div>
                                    {teacher.assignedSubject && (
                                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: 2 }}>
                                            {teacher.assignedSubject.subjectName} ({teacher.assignedSubject.subjectCode})
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        <nav className="student-nav-list">
                            {NAV_ITEMS.map((item) => {
                                const IconComp = item.icon;
                                const active = pathname === item.href;
                                return (
                                    <Link
                                        key={item.href}
                                        href={item.href}
                                        className={`student-nav-link ${active ? 'is-active' : ''}`}
                                        title={collapsed ? item.label : undefined}
                                    >
                                        <IconComp size={17} />
                                        {!collapsed && <span>{item.label}</span>}
                                    </Link>
                                );
                            })}
                        </nav>
                    </div>

                    <div className="student-nav-list">
                        <button
                            type="button"
                            onClick={toggleTheme}
                            className="student-nav-link"
                            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                        >
                            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
                            {!collapsed && <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>}
                        </button>
                        <button
                            type="button"
                            onClick={() => setConfirmLogout(true)}
                            className="student-nav-link danger"
                            title={collapsed ? 'Logout' : undefined}
                        >
                            <LogOut size={17} />
                            {!collapsed && <span>Logout</span>}
                        </button>
                    </div>
                </aside>

                <header className="student-mobile-topbar">
                    <Link href="/teacher/dashboard" className="navbar-brand">
                        <span className="brand-icon"><BookOpen size={15} color="#fff" /></span>
                        <span className="brand-name">Attend<span className="brand-accent">X</span></span>
                    </Link>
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
                            type="button"
                            onClick={() => setMobileOpen(!mobileOpen)}
                            className={`nav-mobile-toggle ${mobileOpen ? 'is-active' : ''}`}
                            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
                        >
                            <span className="hamburger-line top" />
                            <span className="hamburger-line middle" />
                            <span className="hamburger-line bottom" />
                        </button>
                    </div>
                </header>

                <div className={`nav-mobile-drawer ${mobileOpen ? 'is-open' : ''}`} style={{ top: 60 }}>
                    <div className="mobile-user-card">
                        <div className="student-avatar">
                            {teacher.profilePicture ? (
                                <img src={teacher.profilePicture} alt={teacher.fullName} />
                            ) : (
                                initials
                            )}
                        </div>
                        <div className="mobile-user-details">
                            <span className="mobile-user-name">{teacher.fullName}</span>
                            <span className="mobile-user-email" style={{ fontFamily: 'var(--font-mono)' }}>{teacher.teacherId}</span>
                        </div>
                        <span className="mobile-role-badge">Teacher</span>
                    </div>
                    <div className="mobile-nav-links">
                        {NAV_ITEMS.map((item) => {
                            const IconComp = item.icon;
                            const active = pathname === item.href;
                            return (
                                <Link
                                    key={item.href}
                                    href={item.href}
                                    className={`mobile-nav-item ${active ? 'is-active' : ''}`}
                                >
                                    <span className="mobile-icon-box"><IconComp size={16} /></span>
                                    <span className="mobile-title">{item.label}</span>
                                </Link>
                            );
                        })}
                        <button type="button" onClick={toggleTheme} className="mobile-nav-item">
                            <span className="mobile-icon-box">{theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}</span>
                            <span className="mobile-title">{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
                        </button>
                        <div className="mobile-divider" />
                        <button
                            type="button"
                            onClick={() => { setMobileOpen(false); setConfirmLogout(true); }}
                            className="mobile-nav-item mobile-logout-btn"
                        >
                            <span className="mobile-icon-box"><LogOut size={16} /></span>
                            <span className="mobile-title">Logout</span>
                        </button>
                    </div>
                </div>

                <main className={`student-main ${collapsed ? 'sidebar-collapsed' : ''}`}>
                    {children}
                </main>
            </div>

            {confirmLogout && (
                <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setConfirmLogout(false); }}>
                    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="teacher-logout-title">
                        <h2 id="teacher-logout-title">Sign out of Teacher Portal?</h2>
                        <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                            You will need your Teacher ID and password to sign back in.
                        </p>
                        <div className="modal-actions">
                            <button type="button" className="btn btn-secondary" onClick={() => setConfirmLogout(false)}>
                                Cancel
                            </button>
                            <button type="button" className="btn btn-danger" onClick={handleLogout} disabled={loggingOut}>
                                {loggingOut ? 'Signing out...' : 'Confirm Logout'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </TeacherPortalContext.Provider>
    );
}
