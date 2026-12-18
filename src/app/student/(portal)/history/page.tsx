'use client';

import { useEffect, useState, useCallback } from 'react';
import { ChevronLeft, ChevronRight, Inbox } from '@/app/components/Icons';

interface HistoryRecord {
    id: string;
    sessionId: string;
    sessionTitle: string;
    subject: string;
    date: string;
    timestamp: string;
    status: 'present' | 'absent';
}

interface MonthlySummary {
    month: string;
    label: string;
    present: number;
    absent: number;
    total: number;
    percentage: number;
}

export default function StudentHistoryPage() {
    const [records, setRecords] = useState<HistoryRecord[]>([]);
    const [subjects, setSubjects] = useState<string[]>([]);
    const [monthlySummary, setMonthlySummary] = useState<MonthlySummary[]>([]);
    const [overview, setOverview] = useState({ totalClasses: 0, totalPresent: 0, totalAbsent: 0, attendancePercentage: 0 });
    const [pagination, setPagination] = useState({ page: 1, pageSize: 12, totalItems: 0, totalPages: 1 });

    const [statusFilter, setStatusFilter] = useState('all');
    const [subjectFilter, setSubjectFilter] = useState('all');
    const [dateFilter, setDateFilter] = useState('');
    const [loading, setLoading] = useState(true);

    const fetchHistory = useCallback(async (pageNum = 1) => {
        setLoading(true);
        try {
            const params = new URLSearchParams({
                page: String(pageNum),
                pageSize: '12',
                status: statusFilter,
                subject: subjectFilter,
            });
            if (dateFilter) params.set('date', dateFilter);

            const res = await fetch(`/api/student/attendance?${params.toString()}`, { cache: 'no-store' });
            if (res.ok) {
                const json = await res.json();
                setRecords(json.records || []);
                setSubjects(json.subjects || []);
                setMonthlySummary(json.monthlySummary || []);
                setOverview(json.overview || { totalClasses: 0, totalPresent: 0, totalAbsent: 0, attendancePercentage: 0 });
                setPagination(json.pagination || { page: 1, pageSize: 12, totalItems: 0, totalPages: 1 });
            }
        } finally {
            setLoading(false);
        }
    }, [statusFilter, subjectFilter, dateFilter]);

    useEffect(() => {
        fetchHistory(1);
    }, [fetchHistory]);

    return (
        <div style={{ maxWidth: 1120, margin: '0 auto' }}>
            <div className="dashboard-header">
                <div>
                    <h1>Attendance History</h1>
                    <p className="dashboard-user-meta">
                        Overall: {overview.attendancePercentage}% ({overview.totalPresent} / {overview.totalClasses} classes)
                    </p>
                </div>
            </div>

            {/* Monthly Summaries */}
            {monthlySummary.length > 0 && (
                <div className="grid-4 mb-32">
                    {monthlySummary.slice(0, 4).map((m) => (
                        <div key={m.month} className="metric-cell">
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                                <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>{m.label}</span>
                                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.85rem', color: m.percentage >= 75 ? 'var(--accent-primary)' : 'var(--accent-danger)' }}>
                                    {m.percentage}%
                                </span>
                            </div>
                            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                                Present {m.present} / Absent {m.absent}
                            </div>
                            <div className="progress-track" style={{ marginTop: 4 }}>
                                <div className={`progress-fill ${m.percentage < 75 ? 'danger' : ''}`} style={{ width: `${m.percentage}%` }} />
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {/* Filters */}
            <div className="glass-card mb-32" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14, alignItems: 'end' }}>
                <div className="input-group" style={{ marginTop: 0 }}>
                    <label htmlFor="filter-date">Date</label>
                    <input
                        id="filter-date"
                        type="date"
                        className="input"
                        value={dateFilter}
                        onChange={(e) => setDateFilter(e.target.value)}
                    />
                </div>

                <div className="input-group" style={{ marginTop: 0 }}>
                    <label htmlFor="filter-subject">Subject</label>
                    <select
                        id="filter-subject"
                        className="select"
                        value={subjectFilter}
                        onChange={(e) => setSubjectFilter(e.target.value)}
                    >
                        <option value="all">All Subjects</option>
                        {subjects.map((subj) => (
                            <option key={subj} value={subj}>{subj}</option>
                        ))}
                    </select>
                </div>

                <div className="input-group" style={{ marginTop: 0 }}>
                    <label htmlFor="filter-status">Status</label>
                    <select
                        id="filter-status"
                        className="select"
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                    >
                        <option value="all">All Statuses</option>
                        <option value="present">Present</option>
                        <option value="absent">Absent</option>
                    </select>
                </div>

                <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                        setDateFilter('');
                        setSubjectFilter('all');
                        setStatusFilter('all');
                    }}
                >
                    Clear Filters
                </button>
            </div>

            {/* Records Table */}
            {loading ? (
                <div className="glass-card">
                    <div className="skeleton" style={{ height: 220 }} />
                </div>
            ) : records.length === 0 ? (
                <div className="empty-state">
                    <div className="empty-icon"><Inbox size={36} /></div>
                    <h3>No matching records</h3>
                    <p>Try clearing your filters or check back after attending a session.</p>
                </div>
            ) : (
                <>
                    <div className="data-table-wrap">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th>Date</th>
                                    <th>Time</th>
                                    <th>Subject</th>
                                    <th>Session</th>
                                    <th>Status</th>
                                </tr>
                            </thead>
                            <tbody>
                                {records.map((rec) => (
                                    <tr key={rec.id}>
                                        <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8125rem' }}>
                                            {new Date(rec.timestamp).toLocaleDateString()}
                                        </td>
                                        <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
                                            {new Date(rec.timestamp).toLocaleTimeString()}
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

                    {/* Pagination */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 18, flexWrap: 'wrap', gap: 12 }}>
                        <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                            Page {pagination.page} of {pagination.totalPages} ({pagination.totalItems} records)
                        </span>
                        <div style={{ display: 'flex', gap: 8 }}>
                            <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={pagination.page <= 1}
                                onClick={() => fetchHistory(pagination.page - 1)}
                            >
                                <ChevronLeft size={14} /> Previous
                            </button>
                            <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={pagination.page >= pagination.totalPages}
                                onClick={() => fetchHistory(pagination.page + 1)}
                            >
                                Next <ChevronRight size={14} />
                            </button>
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}
