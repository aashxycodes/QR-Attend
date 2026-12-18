'use client';

import Link from 'next/link';
import Navbar from './components/Navbar';
import { QrCode, Shield, BarChart3, Clock, ArrowRight } from './components/Icons';

export default function HomePage() {
    return (
        <main>
            <Navbar />

            {/* Hero */}
            <section className="landing-hero">
                <div className="container">
                    <div className="landing-hero-grid">
                        <h1>
                            Session attendance, verified by QR code.
                        </h1>
                        <div>
                            <p className="landing-hero-copy">
                                Open a timed session, display a QR code, and record student check-ins with server-side expiry and duplicate-ID checks.
                            </p>
                            <div className="hero-actions">
                                <Link href="/login" className="btn btn-primary btn-lg">
                                    Get Started
                                    <span className="btn-icon"><ArrowRight size={16} /></span>
                                </Link>
                                <a href="#workflow" className="btn btn-secondary btn-lg">
                                    How it works
                                </a>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* Verifiable System Capabilities Strip */}
            <section aria-label="System capabilities">
                <div className="container">
                    <div className="landing-spec-strip">
                        <div className="spec-cell">
                            <div className="spec-kicker">CHECK-IN</div>
                            <div className="spec-title">Browser QR scan, no app</div>
                        </div>
                        <div className="spec-cell">
                            <div className="spec-kicker">VALIDATION</div>
                            <div className="spec-title">One entry per Student ID</div>
                        </div>
                        <div className="spec-cell">
                            <div className="spec-kicker">ACCESS</div>
                            <div className="spec-title">Timed expiry and manual lock</div>
                        </div>
                        <div className="spec-cell">
                            <div className="spec-kicker">ROSTER</div>
                            <div className="spec-title">Live polling and analytics</div>
                        </div>
                    </div>
                </div>
            </section>

            {/* Workflow */}
            <section id="workflow" className="landing-section">
                <div className="container">
                    <div className="landing-section-header">
                        <h2>Workflow</h2>
                        <span className="landing-section-meta">3 steps per session</span>
                    </div>
                    <div className="workflow-steps">
                        <div className="workflow-step">
                            <div className="workflow-num">01</div>
                            <h3>Create a session</h3>
                            <p>Set a title, optional description, and auto-expiry window in minutes.</p>
                        </div>
                        <div className="workflow-step">
                            <div className="workflow-num">02</div>
                            <h3>Share the QR code</h3>
                            <p>Project the generated code or copy the direct link for remote attendees.</p>
                        </div>
                        <div className="workflow-step">
                            <div className="workflow-num">03</div>
                            <h3>Review attendance</h3>
                            <p>Monitor incoming check-ins live, close the session, and inspect trends.</p>
                        </div>
                    </div>
                </div>
            </section>

            {/* Capabilities */}
            <section id="features" className="landing-section">
                <div className="container">
                    <div className="landing-section-header">
                        <h2>Built for classroom control</h2>
                    </div>
                    <div className="capability-list">
                        <div className="capability-row">
                            <span className="capability-icon"><QrCode size={18} /></span>
                            <div>
                                <h3>Direct QR check-in</h3>
                                <p>Each session generates a unique URL and QR code readable by any phone camera.</p>
                            </div>
                        </div>
                        <div className="capability-row">
                            <span className="capability-icon"><Shield size={18} /></span>
                            <div>
                                <h3>Server-side enforcement</h3>
                                <p>Backend checks enforce session expiry, input validation, rate limits, and duplicate Student ID blocking.</p>
                            </div>
                        </div>
                        <div className="capability-row">
                            <span className="capability-icon"><Clock size={18} /></span>
                            <div>
                                <h3>Expiry and manual lock</h3>
                                <p>Sessions close automatically after their deadline or manually from the session console.</p>
                            </div>
                        </div>
                        <div className="capability-row">
                            <span className="capability-icon"><BarChart3 size={18} /></span>
                            <div>
                                <h3>Session analytics</h3>
                                <p>Review daily check-in volume, session status distribution, and per-session totals.</p>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* Footer */}
            <footer className="site-footer">
                <div className="container">
                    <div className="footer-row">
                        <span>AttendX</span>
                        <Link href="/login">Teacher Sign In</Link>
                    </div>
                </div>
            </footer>
        </main>
    );
}
