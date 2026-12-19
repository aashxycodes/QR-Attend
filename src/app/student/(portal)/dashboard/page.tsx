'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
    Chart as ChartJS,
    CategoryScale,
    LinearScale,
    BarElement,
    ArcElement,
    Tooltip,
    Legend,
} from 'chart.js';
import { Doughnut, Bar } from 'react-chartjs-2';
import { QrCode, TrendingUp, PieChart, Inbox, ArrowRight } from '@/app/components/Icons';
import { useTheme } from '@/app/providers';
import { useStudentPortal } from '../layout';

ChartJS.register(CategoryScale, LinearScale, BarElement, ArcElement, Tooltip, Legend);

interface AttendanceRecord {
    id: string;
    sessionId: string;
    sessionTitle: string;
    subject: string;
    date: string;
    timestamp: string;
    status: 'present' | 'absent';
}

interface DashboardResponse {
    overview: {
        totalClasses: number;
        totalPresent: number;
        totalAbsent: number;
        attendancePercentage: number;
    };
    records: AttendanceRecord[];
    monthlySummary: Array<{
        month: string;
        label: string;
        present: number;
        absent: number;
        total: number;
        percentage: number;
    }>;
    subjectSummary: Array<{
        subject: string;
        present: number;
        absent: number;
        total: number;
        percentage: number;
    }>;
}

export default function StudentDashboardPage() {
    const { student } = useStudentPortal();
    const { theme } = useTheme();
    const [data, setData] = useState<DashboardResponse | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const res = await fetch('/api/student/attendance?page=1&pageSize=8', { cache: 'no-store' });
                if (res.ok && !cancelled) {
                    const json = await res.json();
                    setData(json);
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, []);

    if (!student) return null;

    const initials = student.fullName
        .split(' ')
        .map((w) => w[0])
        .join('')
        .toUpperCase()
        .slice(0, 2);

    const overview = data?.overview || {
        totalClasses: 0,
        totalPresent: 0,
        totalAbsent: 0,
        attendancePercentage: 0,
    };

    const isDark = theme === 'dark';
    const tickColor = isDark ? '#b3a79b' : '#62584f';
    const gridColor = isDark ? 'rgba(138, 126, 114, 0.16)' : 'rgba(138, 126, 114, 0.18)';
    const presentColor = isDark ? '#DDF8E8' : '#1E3888';
    const absentColor = isDark ? '#f08a8a' : '#b83232';

    const doughnutData = {
        labels: ['Present', 'Absent'],
        datasets: [
            {
                data: [overview.totalPresent, overview.totalAbsent],
                backgroundColor: [presentColor, absentColor],
                borderWidth: 0,
                hoverOffset: 6,
            },
        ],
    };

    const monthlyLabels = (data?.monthlySummary || []).slice(0, 6).reverse();
    const barData = {
        labels: monthlyLabels.map((m) => m.label),
        datasets: [
            {
                label: 'Present',
                data: monthlyLabels.map((m) => m.present),
                backgroundColor: presentColor,
                borderRadius: 6,
            },
            {
                label: 'Absent',
                data: monthlyLabels.map((m) => m.absent),
                backgroundColor: absentColor,
                borderRadius: 6,
            },
        ],
    };

    return (
        <div style={{ maxWidth: 1120, margin: '0 auto' }}>
            {/* Welcome & Scan CTA Header */}
            <div className="glass-card mb-32" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 20, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                    <div className="profile-avatar">
                        {student.profilePicture ? (
                            <img src={student.profilePicture} alt={student.fullName} />
                        ) : (
                            initials
                        )}
                    </div>
                    <div>
                        <h1 style={{ fontSize: '1.45rem', fontWeight: 700, letterSpacing: '-0.02em' }}>
                            {student.fullName}
                        </h1>
                        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 4, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                            <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-primary)', fontWeight: 600 }}>
                                {student.studentId}
                            </span>
                            <span>{student.course}</span>
                            <span>Class {student.className} / Div {student.division}</span>
                            <span>{student.department}</span>
                        </div>
                    </div>
                </div>

                <Link href="/student/scan" className="btn btn-primary btn-lg">
                    <QrCode size={18} />
                    Scan Attendance
                </Link>
            </div>

            {/* Stats Cards */}
            {loading ? (
                <div className="metric-strip mb-32">
                    {[1, 2, 3, 4].map((i) => (
                        <div key={i} className="metric-cell">
                            <div className="skeleton" style={{ height: 32, width: '55%' }} />
                            <div className="skeleton" style={{ height: 14, width: '75%', marginTop: 6 }} />
                        </div>
                    ))}
                </div>
            ) : (
                <div className="metric-strip mb-32">
                    <div className="metric-cell">
                        <div className="metric-value">{overview.totalClasses}</div>
                        <div className="metric-label">Total Classes</div>
                    </div>
                    <div className="metric-cell">
                        <div className="metric-value emerald">{overview.totalPresent}</div>
                        <div className="metric-label">Total Present</div>
                    </div>
                    <div className="metric-cell">
                        <div className="metric-value danger">{overview.totalAbsent}</div>
                        <div className="metric-label">Total Absent</div>
                    </div>
                    <div className="metric-cell">
                        <div className={`metric-value ${overview.attendancePercentage >= 75 ? 'emerald' : overview.totalClasses > 0 ? 'danger' : ''}`}>
                            {overview.attendancePercentage}%
                        </div>
                        <div className="metric-label">Overall Attendance</div>
                        <div className="progress-track" style={{ marginTop: 6 }}>
                            <div
                                className={`progress-fill ${overview.totalClasses > 0 && overview.attendancePercentage < 75 ? 'danger' : ''}`}
                                style={{ width: `${Math.min(100, overview.attendancePercentage)}%` }}
                            />
                        </div>
                    </div>
                </div>
            )}

            {/* Charts */}
            <div className="grid-2 mb-32">
                <div className="chart-panel">
                    <h3>
                        <span className="chart-icon"><PieChart size={16} /></span>
                        Attendance Breakdown
                    </h3>
                    <div style={{ height: 240, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        {overview.totalClasses > 0 ? (
                            <Doughnut
                                data={doughnutData}
                                options={{
                                    responsive: true,
                                    maintainAspectRatio: false,
                                    plugins: {
                                        legend: {
                                            position: 'bottom',
                                            labels: { color: tickColor, padding: 18 },
                                        },
                                    },
                                }}
                            />
                        ) : (
                            <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>
                                No attendance classes recorded yet.
                            </p>
                        )}
                    </div>
                </div>

                <div className="chart-panel">
                    <h3>
                        <span className="chart-icon"><TrendingUp size={16} /></span>
                        Monthly Summary
                    </h3>
                    <div style={{ height: 240 }}>
                        {monthlyLabels.length > 0 ? (
                            <Bar
                                data={barData}
                                options={{
                                    responsive: true,
                                    maintainAspectRatio: false,
                                    plugins: {
                                        legend: {
                                            position: 'bottom',
                                            labels: { color: tickColor },
                                        },
                                    },
                                    scales: {
                                        x: {
                                            grid: { color: gridColor },
                                            ticks: { color: tickColor },
                                        },
                                        y: {
                                            grid: { color: gridColor },
                                            ticks: { color: tickColor },
                                            beginAtZero: true,
                                        },
                                    },
                                }}
                            />
                        ) : (
                            <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>
                                    Monthly charts will appear once sessions are recorded.
                                </p>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Recent Attendance History */}
            <div className="section-header-row">
                <h2 className="section-title">Recent Attendance</h2>
                <Link href="/student/history" className="btn btn-ghost btn-sm">
                    View Full History
                    <ArrowRight size={14} />
                </Link>
            </div>

            {loading ? (
                <div className="glass-card">
                    <div className="skeleton" style={{ height: 140 }} />
                </div>
            ) : !data || data.records.length === 0 ? (
                <div className="empty-state">
                    <div className="empty-icon"><Inbox size={36} /></div>
                    <h3>No attendance records yet</h3>
                    <p>Scan an active session QR code when your instructor starts a class.</p>
                    <Link href="/student/scan" className="btn btn-primary mt-16">
                        <QrCode size={16} />
                        Scan QR Attendance
                    </Link>
                </div>
            ) : (
                <div className="data-table-wrap">
                    <table className="data-table">
                        <thead>
                            <tr>
                                <th>Date</th>
                                <th>Subject</th>
                                <th>Session</th>
                                <th>Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            {data.records.map((rec) => (
                                <tr key={rec.id}>
                                    <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8125rem' }}>
                                        {new Date(rec.timestamp).toLocaleDateString()}
                                    </td>
                                    <td style={{ fontWeight: 500 }}>{rec.subject}</td>
                                    <td style={{ color: 'var(--text-secondary)' }}>{rec.sessionTitle}</td>
                                    <td>
                                        <span className={`status-badge ${rec.status}`}>
                                            {rec.status === 'present' ? 'Present' : 'Absent'}
                                        </span>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}
