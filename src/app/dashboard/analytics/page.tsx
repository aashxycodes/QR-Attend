'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { TrendingUp, PieChart, Users } from '@/app/components/Icons';
import {
    Chart as ChartJS,
    CategoryScale,
    LinearScale,
    PointElement,
    LineElement,
    BarElement,
    Title,
    Tooltip,
    Legend,
    Filler,
    ArcElement,
} from 'chart.js';
import { Line, Bar, Doughnut } from 'react-chartjs-2';

ChartJS.register(
    CategoryScale,
    LinearScale,
    PointElement,
    LineElement,
    BarElement,
    Title,
    Tooltip,
    Legend,
    Filler,
    ArcElement
);

interface AnalyticsData {
    overview: {
        totalSessions: number;
        totalAttendees: number;
        activeSessions: number;
        avgAttendance: number;
    };
    sessions: {
        id: string;
        title: string;
        attendeeCount: number;
        status: string;
        createdAt: string;
    }[];
    dailyTrend: { date: string; count: number }[];
}

export default function AnalyticsPage() {
    const [data, setData] = useState<AnalyticsData | null>(null);
    const [loading, setLoading] = useState(true);
    const router = useRouter();

    useEffect(() => {
        (async () => {
            try {
                const res = await fetch('/api/analytics');
                if (!res.ok) { router.push('/login'); return; }
                const analytics = await res.json();
                setData(analytics);
            } catch {
                router.push('/login');
            } finally {
                setLoading(false);
            }
        })();
    }, [router]);

    if (loading) {
        return (
            <div className="loading-container">
                <div className="spinner"></div>
                <p>Loading analytics...</p>
            </div>
        );
    }

    if (!data) return null;

    const chartOptions = {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            legend: { display: false },
        },
        scales: {
            x: {
                grid: { color: 'rgba(255,255,255,0.05)' },
                ticks: { color: '#a1a1aa', font: { family: 'Inter, sans-serif' } },
            },
            y: {
                grid: { color: 'rgba(255,255,255,0.05)' },
                ticks: { color: '#a1a1aa', font: { family: 'Inter, sans-serif' } },
                beginAtZero: true,
            },
        },
    };

    const lineData = {
        labels: data.dailyTrend.map(d => {
            const date = new Date(d.date);
            return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        }),
        datasets: [{
            label: 'Check-ins',
            data: data.dailyTrend.map(d => d.count),
            borderColor: '#3b82f6',
            backgroundColor: 'rgba(59, 130, 246, 0.1)',
            fill: true,
            tension: 0.35,
            pointRadius: 4,
            pointBackgroundColor: '#3b82f6',
            pointBorderColor: '#09090b',
            pointBorderWidth: 2,
            pointHoverRadius: 6,
        }],
    };

    const barData = {
        labels: data.sessions.slice(0, 10).map(s => s.title.length > 20 ? s.title.slice(0, 20) + '...' : s.title),
        datasets: [{
            label: 'Attendees',
            data: data.sessions.slice(0, 10).map(s => s.attendeeCount),
            backgroundColor: '#2563eb',
            hoverBackgroundColor: '#3b82f6',
            borderRadius: 4,
            borderSkipped: false,
        }],
    };

    const activeCount = data.sessions.filter(s => s.status === 'active').length;
    const closedCount = data.sessions.filter(s => s.status !== 'active').length;
    const doughnutData = {
        labels: ['Active', 'Closed / Expired'],
        datasets: [{
            data: [activeCount, closedCount],
            backgroundColor: ['#4ade80', '#52525b'],
            borderWidth: 0,
            hoverOffset: 4,
        }],
    };

    return (
        <div className="page-container">
            <div className="container">
                <div className="dashboard-header">
                    <h1>Analytics</h1>
                </div>

                {/* Hairline Metric Strip */}
                <div className="metric-strip mb-32">
                    <div className="metric-cell">
                        <div className="metric-value">{data.overview.totalSessions}</div>
                        <div className="metric-label">Total sessions</div>
                    </div>
                    <div className="metric-cell">
                        <div className="metric-value">{data.overview.totalAttendees}</div>
                        <div className="metric-label">Total check-ins</div>
                    </div>
                    <div className="metric-cell">
                        <div className="metric-value">{data.overview.activeSessions}</div>
                        <div className="metric-label">Active sessions</div>
                    </div>
                    <div className="metric-cell">
                        <div className="metric-value">{data.overview.avgAttendance}</div>
                        <div className="metric-label">Avg attendance</div>
                    </div>
                </div>

                {/* Charts */}
                <div className="grid-2 mb-32" style={{ gap: '36px' }}>
                    <div className="chart-panel">
                        <h3>
                            <span className="chart-icon"><TrendingUp size={16} /></span>
                            Daily check-ins
                        </h3>
                        <div style={{ height: 280 }}>
                            {data.dailyTrend.length > 0 ? (
                                <Line data={lineData} options={chartOptions} />
                            ) : (
                                <div className="empty-state" style={{ padding: 32, borderBottom: 'none' }}>
                                    <p>No check-in history yet.</p>
                                </div>
                            )}
                        </div>
                    </div>
                    <div className="chart-panel">
                        <h3>
                            <span className="chart-icon"><PieChart size={16} /></span>
                            Session status
                        </h3>
                        <div style={{ height: 280, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            {data.sessions.length > 0 ? (
                                <Doughnut
                                    data={doughnutData}
                                    options={{
                                        responsive: true,
                                        maintainAspectRatio: false,
                                        plugins: {
                                            legend: {
                                                position: 'bottom',
                                                labels: { color: '#a1a1aa', font: { family: 'Inter, sans-serif' }, padding: 20 },
                                            },
                                        },
                                    }}
                                />
                            ) : (
                                <div className="empty-state" style={{ padding: 32, borderBottom: 'none' }}>
                                    <p>No sessions created yet.</p>
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                <div className="chart-panel">
                    <h3>
                        <span className="chart-icon"><Users size={16} /></span>
                        Attendees by session
                    </h3>
                    <div style={{ height: 320 }}>
                        {data.sessions.length > 0 ? (
                            <Bar data={barData} options={chartOptions} />
                        ) : (
                            <div className="empty-state" style={{ padding: 32, borderBottom: 'none' }}>
                                <p>No session data yet.</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
