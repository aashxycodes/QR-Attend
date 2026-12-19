'use client';

import Link from 'next/link';
import Navbar from './components/Navbar';
import { QrCode, Shield, BarChart3, GraduationCap, BookOpen, ArrowRight } from './components/Icons';

export default function HomePage() {
    return (
        <main>
            <Navbar />

            <section className="landing-hero">
                <div className="container">
                    <div className="landing-hero-grid">
                        <h1>
                            Verified attendance for classrooms and student portals.
                        </h1>
                        <div>
                            <p className="landing-hero-copy">
                                Pre-register students centrally, run rotating QR sessions, and let authenticated students check in and track their attendance in real time.
                            </p>
                            <div className="hero-actions">
                                <Link href="/student/login" className="btn btn-primary btn-lg">
                                    <GraduationCap size={18} />
                                    Student Portal
                                </Link>
                                <Link href="/teacher/login" className="btn btn-secondary btn-lg">
                                    <BookOpen size={18} />
                                    Teacher Portal
                                </Link>
                                <Link href="/login" className="btn btn-secondary btn-lg">
                                    Admin Sign In
                                    <span className="btn-icon"><ArrowRight size={16} /></span>
                                </Link>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            <section aria-label="System capabilities">
                <div className="container">
                    <div className="landing-spec-strip">
                        <div className="spec-cell">
                            <div className="spec-kicker">REGISTRY</div>
                            <div className="spec-title">Admin-verified student roster</div>
                        </div>
                        <div className="spec-cell">
                            <div className="spec-kicker">QR SCANNER</div>
                            <div className="spec-title">Live camera &amp; rotating tokens</div>
                        </div>
                        <div className="spec-cell">
                            <div className="spec-kicker">ANTI-PROXY</div>
                            <div className="spec-title">Auth-bound ID &amp; device lock</div>
                        </div>
                        <div className="spec-cell">
                            <div className="spec-kicker">ANALYTICS</div>
                            <div className="spec-title">Real-time stats &amp; history</div>
                        </div>
                    </div>
                </div>
            </section>

            <section id="workflow" className="landing-section">
                <div className="container">
                    <div className="landing-section-header">
                        <h2>Workflow</h2>
                        <span className="landing-section-meta">Unified admin + student flow</span>
                    </div>
                    <div className="workflow-steps">
                        <div className="workflow-step">
                            <div className="workflow-num">01</div>
                            <h3>Import student registry</h3>
                            <p>Administrators add or CSV-import verified student records; students activate accounts using matching ID and name.</p>
                        </div>
                        <div className="workflow-step">
                            <div className="workflow-num">02</div>
                            <h3>Start QR session</h3>
                            <p>Instructors open a timed session with subject details and display a rotating QR code.</p>
                        </div>
                        <div className="workflow-step">
                            <div className="workflow-num">03</div>
                            <h3>Scan &amp; track live</h3>
                            <p>Students scan from the portal scanner; the backend verifies their authenticated Student ID and updates dashboards immediately.</p>
                        </div>
                    </div>
                </div>
            </section>

            <section id="features" className="landing-section">
                <div className="container">
                    <div className="landing-section-header">
                        <h2>Platform Capabilities</h2>
                    </div>
                    <div className="capability-list">
                        <div className="capability-row">
                            <span className="capability-icon"><QrCode size={18} /></span>
                            <div>
                                <h3>In-portal camera scanner</h3>
                                <p>Supports front/rear camera switching, flashlight toggle on supported devices, and manual token fallback.</p>
                            </div>
                        </div>
                        <div className="capability-row">
                            <span className="capability-icon"><Shield size={18} /></span>
                            <div>
                                <h3>Server-enforced identity</h3>
                                <p>Student IDs are read exclusively from verified backend session tokens—never trusted from client input.</p>
                            </div>
                        </div>
                        <div className="capability-row">
                            <span className="capability-icon"><GraduationCap size={18} /></span>
                            <div>
                                <h3>Student analytics &amp; history</h3>
                                <p>Students track total classes, present/absent counts, monthly summaries, and filterable session logs.</p>
                            </div>
                        </div>
                        <div className="capability-row">
                            <span className="capability-icon"><BarChart3 size={18} /></span>
                            <div>
                                <h3>Shared backend &amp; database</h3>
                                <p>Both the admin console and student portal operate on the same sessions, student registry, and attendance tables.</p>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            <footer className="site-footer">
                <div className="container">
                    <div className="footer-row">
                        <span>AttendX — Integrated Attendance Platform</span>
                        <div style={{ display: 'flex', gap: 16 }}>
                            <Link href="/student/login">Student Portal</Link>
                            <Link href="/login">Admin Sign In</Link>
                        </div>
                    </div>
                </div>
            </footer>
        </main>
    );
}
