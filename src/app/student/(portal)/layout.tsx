'use client';

import React, { useState, useEffect, useCallback, useRef, createContext, useContext } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
    LayoutDashboard,
    QrCode,
    HistoryIcon,
    User,
    Settings,
    LogOut,
    GraduationCap,
    PanelLeftClose,
    PanelLeftOpen,
    Sun,
    Moon,
} from '@/app/components/Icons';
import { useTheme } from '@/app/providers';

export interface StudentSessionProfile {
    studentId: string;
    fullName: string;
    className: string;
    division: string;
    department: string;
    course: string;
    email: string;
    phone: string;
    bio: string;
    profilePicture: string | null;
    hasFaceId?: boolean;
    faceRegisteredAt?: string | null;
    createdAt: string;
}

interface StudentPortalContextValue {
    student: StudentSessionProfile | null;
    refreshStudent: () => Promise<void>;
}

const StudentPortalContext = createContext<StudentPortalContextValue>({
    student: null,
    refreshStudent: async () => {},
});

export function useStudentPortal() {
    return useContext(StudentPortalContext);
}

const NAV_ITEMS = [
    { href: '/student/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/student/scan', label: 'Scan QR Attendance', icon: QrCode },
    { href: '/student/history', label: 'Attendance History', icon: HistoryIcon },
    { href: '/student/profile', label: 'My Profile', icon: User },
    { href: '/student/settings', label: 'Settings', icon: Settings },
];

export default function StudentPortalLayout({ children }: { children: React.ReactNode }) {
    const pathname = usePathname();
    const pathnameRef = useRef(pathname);
    pathnameRef.current = pathname;
    const router = useRouter();
    const { theme, toggleTheme } = useTheme();

    const [student, setStudent] = useState<StudentSessionProfile | null>(null);
    const [loading, setLoading] = useState(true);
    const [collapsed, setCollapsed] = useState(false);
    const [mobileOpen, setMobileOpen] = useState(false);
    const [confirmLogout, setConfirmLogout] = useState(false);
    const [loggingOut, setLoggingOut] = useState(false);

    const refreshStudent = useCallback(async () => {
        try {
            const res = await fetch('/api/student/auth/me', { cache: 'no-store' });
            if (!res.ok) {
                router.replace(`/student/login?redirect=${encodeURIComponent(pathnameRef.current || '/student/dashboard')}`);
                return;
            }
            const data = await res.json();
            if (!data.student) {
                router.replace('/student/login');
                return;
            }
            setStudent(data.student);
        } catch {
            router.replace('/student/login');
        } finally {
            setLoading(false);
        }
    }, [router]);

    useEffect(() => {
        refreshStudent();
    }, [refreshStudent]);

    useEffect(() => {
        setMobileOpen(false);
    }, [pathname]);

    const handleLogout = async () => {
        setLoggingOut(true);
        try {
            await fetch('/api/student/auth/logout', { method: 'POST' });
            router.push('/student/login');
        } finally {
            setLoggingOut(false);
            setConfirmLogout(false);
        }
    };

    if (loading) {
        return (
            <div className="loading-container" style={{ minHeight: '100vh' }}>
                <div className="spinner" />
                <p>Loading student portal...</p>
            </div>
        );
    }

    if (!student) return null;

    const initials = student.fullName
        .split(' ')
        .map((n) => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2);

    return (
        <StudentPortalContext.Provider value={{ student, refreshStudent }}>
            <div className="student-shell">
                {/* Desktop Collapsible Sidebar */}
                <aside className={`student-sidebar ${collapsed ? 'collapsed' : ''}`} aria-label="Student Sidebar">
                    <div className="student-sidebar-top">
                        <div className="student-sidebar-brand-row">
                            {!collapsed && (
                                <Link href="/student/dashboard" className="navbar-brand">
                                    <span className="brand-icon"><GraduationCap size={15} color="#fff" /></span>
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
                                {student.profilePicture ? (
                                    <img src={student.profilePicture} alt={student.fullName} />
                                ) : (
                                    initials
                                )}
                            </div>
                            {!collapsed && (
                                <div style={{ minWidth: 0, flex: 1 }}>
                                    <div style={{ fontWeight: 600, fontSize: '0.85rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                        {student.fullName}
                                    </div>
                                    <div style={{ fontSize: '0.72rem', color: 'var(--accent-primary)', fontFamily: 'var(--font-mono)' }}>
                                        {student.studentId}
                                    </div>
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

                {/* Mobile Top Navigation */}
                <header className="student-mobile-topbar">
                    <Link href="/student/dashboard" className="navbar-brand">
                        <span className="brand-icon"><GraduationCap size={15} color="#fff" /></span>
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
                            {student.profilePicture ? (
                                <img src={student.profilePicture} alt={student.fullName} />
                            ) : (
                                initials
                            )}
                        </div>
                        <div className="mobile-user-details">
                            <span className="mobile-user-name">{student.fullName}</span>
                            <span className="mobile-user-email" style={{ fontFamily: 'var(--font-mono)' }}>{student.studentId}</span>
                        </div>
                        <span className="mobile-role-badge">{student.course}</span>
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

                {/* Main Content */}
                <main className={`student-main ${collapsed ? 'sidebar-collapsed' : ''}`}>
                    {children}
                </main>
            </div>

            {/* Logout Confirmation Modal */}
            {confirmLogout && (
                <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setConfirmLogout(false); }}>
                    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="logout-modal-title">
                        <h2 id="logout-modal-title">Sign out of Student Portal?</h2>
                        <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                            You will need your Student ID and password to sign back in.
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
        </StudentPortalContext.Provider>
    );
}
