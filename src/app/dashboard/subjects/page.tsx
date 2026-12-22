'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
    Plus,
    Search,
    Edit,
    Trash2,
    BookOpen,
    CircleCheck,
    AlertTriangle,
    Users,
} from '@/app/components/Icons';

interface SubjectRow {
    id: string;
    subjectName: string;
    subjectCode: string;
    assignedTeacherCount: number;
    timetableRefsCount: number;
    sessionRefsCount: number;
    inUse: boolean;
    createdAt: string;
    updatedAt: string;
}

export default function AdminSubjectsPage() {
    const router = useRouter();
    const [subjects, setSubjects] = useState<SubjectRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

    const [showModal, setShowModal] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [formName, setFormName] = useState('');
    const [formCode, setFormCode] = useState('');
    const [saving, setSaving] = useState(false);

    const showToast = (type: 'success' | 'error', message: string) => {
        setToast({ type, message });
        setTimeout(() => setToast(null), 5000);
    };

    const fetchSubjects = useCallback(async () => {
        try {
            const res = await fetch('/api/admin/subjects', { cache: 'no-store' });
            if (res.status === 401) {
                router.push('/login');
                return;
            }
            const data = await res.json();
            setSubjects(data.subjects || []);
        } finally {
            setLoading(false);
        }
    }, [router]);

    useEffect(() => {
        fetchSubjects();
    }, [fetchSubjects]);

    const openAddModal = () => {
        setEditingId(null);
        setFormName('');
        setFormCode('');
        setShowModal(true);
    };

    const openEditModal = (subj: SubjectRow) => {
        setEditingId(subj.id);
        setFormName(subj.subjectName);
        setFormCode(subj.subjectCode);
        setShowModal(true);
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        try {
            const url = editingId
                ? `/api/admin/subjects/${encodeURIComponent(editingId)}`
                : '/api/admin/subjects';
            const method = editingId ? 'PATCH' : 'POST';

            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    subjectName: formName.trim(),
                    subjectCode: formCode.trim().toUpperCase(),
                }),
            });

            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                showToast('error', data.error || 'Could not save subject.');
                return;
            }

            setShowModal(false);
            showToast(
                'success',
                editingId
                    ? `Updated ${data.subject.subjectName} (${data.subject.subjectCode}).`
                    : `Added ${data.subject.subjectName} (${data.subject.subjectCode}).`
            );
            fetchSubjects();
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (subj: SubjectRow) => {
        if (!confirm(`Delete subject "${subj.subjectName} (${subj.subjectCode})"?`)) return;
        const res = await fetch(`/api/admin/subjects/${encodeURIComponent(subj.id)}`, {
            method: 'DELETE',
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            showToast('error', data.error || 'Cannot delete subject.');
            return;
        }
        showToast('success', data.message || `Deleted ${subj.subjectCode}.`);
        fetchSubjects();
    };

    const filtered = subjects.filter((s) => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return true;
        return (
            s.subjectName.toLowerCase().includes(q) ||
            s.subjectCode.toLowerCase().includes(q)
        );
    });

    if (loading) {
        return (
            <div className="loading-container">
                <div className="spinner" />
                <p>Loading subject catalog...</p>
            </div>
        );
    }

    const assignedCount = subjects.filter((s) => s.assignedTeacherCount > 0).length;
    const totalUsageRefs = subjects.reduce(
        (sum, s) => sum + s.assignedTeacherCount + s.timetableRefsCount + s.sessionRefsCount,
        0
    );

    return (
        <div className="page-container">
            <div className="container">
                <div className="dashboard-header">
                    <div>
                        <h1>Subject Management</h1>
                        <p className="dashboard-user-meta">
                            Central catalog of subjects and unique subject codes assigned to teachers
                        </p>
                    </div>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                        <Link href="/dashboard/teachers" className="btn btn-secondary">
                            <Users size={16} />
                            Assign to Teachers
                        </Link>
                        <button type="button" className="btn btn-primary" onClick={openAddModal}>
                            <Plus size={16} />
                            Add Subject
                        </button>
                    </div>
                </div>

                <div className="metric-strip metric-strip-3 mb-32">
                    <div className="metric-cell">
                        <div className="metric-value">{subjects.length}</div>
                        <div className="metric-label">Total subjects</div>
                    </div>
                    <div className="metric-cell">
                        <div className="metric-value emerald">{assignedCount}</div>
                        <div className="metric-label">Assigned to teachers</div>
                    </div>
                    <div className="metric-cell">
                        <div className="metric-value">{totalUsageRefs}</div>
                        <div className="metric-label">Active &amp; historical references</div>
                    </div>
                </div>

                <div className="glass-card mb-32" style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                    <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
                        <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}>
                            <Search size={15} />
                        </span>
                        <input
                            type="text"
                            className="input"
                            style={{ paddingLeft: 36 }}
                            placeholder="Search by Subject Name or Subject Code (e.g. MATH101)..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                        />
                    </div>
                </div>

                {filtered.length === 0 ? (
                    <div className="empty-state">
                        <div className="empty-icon"><BookOpen size={36} /></div>
                        <h3>No subjects found</h3>
                        <p>Add subjects with unique codes (e.g. Mathematics / MATH101) so teachers can be assigned to them.</p>
                        <button type="button" className="btn btn-primary mt-16" onClick={openAddModal}>
                            <Plus size={16} />
                            Add First Subject
                        </button>
                    </div>
                ) : (
                    <div className="data-table-wrap">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th>Subject Name</th>
                                    <th>Subject Code</th>
                                    <th>Teachers</th>
                                    <th>Schedule &amp; Records</th>
                                    <th style={{ textAlign: 'right' }}>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filtered.map((s) => (
                                    <tr key={s.id}>
                                        <td style={{ fontWeight: 600 }}>{s.subjectName}</td>
                                        <td>
                                            <span style={{
                                                fontFamily: 'var(--font-mono)',
                                                fontSize: '0.82rem',
                                                fontWeight: 600,
                                                padding: '3px 9px',
                                                borderRadius: 9999,
                                                background: 'var(--accent-primary-muted)',
                                                color: 'var(--accent-primary)',
                                            }}>
                                                {s.subjectCode}
                                            </span>
                                        </td>
                                        <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.85rem' }}>
                                            {s.assignedTeacherCount}
                                        </td>
                                        <td style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                                            {s.timetableRefsCount} lecture(s) · {s.sessionRefsCount} session(s)
                                        </td>
                                        <td style={{ textAlign: 'right' }}>
                                            <div style={{ display: 'inline-flex', gap: 6 }}>
                                                <button
                                                    type="button"
                                                    className="btn btn-secondary btn-sm"
                                                    onClick={() => openEditModal(s)}
                                                    title="Edit subject"
                                                >
                                                    <Edit size={13} />
                                                </button>
                                                <button
                                                    type="button"
                                                    className="btn btn-danger btn-sm"
                                                    onClick={() => handleDelete(s)}
                                                    disabled={s.inUse}
                                                    title={
                                                        s.inUse
                                                            ? 'Cannot delete: subject is used in teacher assignments, timetables, or historical attendance'
                                                            : 'Delete subject'
                                                    }
                                                >
                                                    <Trash2 size={13} />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {showModal && (
                <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setShowModal(false); }}>
                    <div className="modal" style={{ maxWidth: 460 }}>
                        <h2>{editingId ? 'Edit Subject' : 'Add New Subject'}</h2>
                        <form onSubmit={handleSave}>
                            <div className="input-group">
                                <label htmlFor="subj-name">Subject Name</label>
                                <input
                                    id="subj-name"
                                    className="input"
                                    placeholder="e.g. Mathematics"
                                    value={formName}
                                    onChange={(e) => setFormName(e.target.value)}
                                    required
                                />
                            </div>
                            <div className="input-group">
                                <label htmlFor="subj-code">Unique Subject Code</label>
                                <input
                                    id="subj-code"
                                    className="input"
                                    placeholder="e.g. MATH101"
                                    value={formCode}
                                    onChange={(e) => setFormCode(e.target.value.toUpperCase())}
                                    required
                                    style={{ fontFamily: 'var(--font-mono)', textTransform: 'uppercase' }}
                                />
                            </div>
                            <div className="modal-actions">
                                <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>
                                    Cancel
                                </button>
                                <button type="submit" className="btn btn-primary" disabled={saving}>
                                    {saving ? 'Saving...' : editingId ? 'Save Subject' : 'Add Subject'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {toast && (
                <div className={`toast ${toast.type === 'success' ? 'toast-success' : 'toast-error'}`}>
                    <span className="toast-icon">
                        {toast.type === 'success' ? <CircleCheck size={16} /> : <AlertTriangle size={16} />}
                    </span>
                    {toast.message}
                </div>
            )}
        </div>
    );
}
