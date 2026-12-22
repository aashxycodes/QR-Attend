'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
    UserPlus,
    Search,
    Trash2,
    Key,
    Edit,
    CircleCheck,
    AlertTriangle,
    BookOpen,
} from '@/app/components/Icons';

interface TeacherRow {
    id: string;
    teacherId: string;
    fullName: string;
    email: string;
    assignedSubjectId: string | null;
    assignedSubjectName: string;
    assignedSubjectCode: string;
    department: string;
    phone: string;
    institution: string;
    isActive: boolean;
    createdAt: string;
}

interface SubjectOption {
    id: string;
    subjectName: string;
    subjectCode: string;
}

export default function AdminTeachersPage() {
    const router = useRouter();
    const [teachers, setTeachers] = useState<TeacherRow[]>([]);
    const [subjects, setSubjects] = useState<SubjectOption[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

    const [showModal, setShowModal] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [formTeacherId, setFormTeacherId] = useState('');
    const [formFullName, setFormFullName] = useState('');
    const [formEmail, setFormEmail] = useState('');
    const [formSubjectId, setFormSubjectId] = useState('');
    const [formDepartment, setFormDepartment] = useState('');
    const [formPhone, setFormPhone] = useState('');
    const [formInstitution, setFormInstitution] = useState('');
    const [formPassword, setFormPassword] = useState('');
    const [saving, setSaving] = useState(false);

    const [resetTarget, setResetTarget] = useState<TeacherRow | null>(null);
    const [resetPassword, setResetPassword] = useState('');
    const [resetting, setResetting] = useState(false);

    const showToast = (type: 'success' | 'error', message: string) => {
        setToast({ type, message });
        setTimeout(() => setToast(null), 5000);
    };

    const fetchTeachers = useCallback(async () => {
        try {
            const [res, subjRes] = await Promise.all([
                fetch('/api/admin/teachers', { cache: 'no-store' }),
                fetch('/api/admin/subjects', { cache: 'no-store' }),
            ]);
            if (res.status === 401) {
                router.push('/login');
                return;
            }
            const data = await res.json();
            setTeachers(data.teachers || []);
            if (subjRes.ok) {
                const subjData = await subjRes.json();
                setSubjects(subjData.subjects || []);
            }
        } finally {
            setLoading(false);
        }
    }, [router]);

    useEffect(() => {
        fetchTeachers();
    }, [fetchTeachers]);

    const openAddModal = () => {
        setEditingId(null);
        setFormTeacherId('');
        setFormFullName('');
        setFormEmail('');
        setFormSubjectId(subjects[0]?.id || '');
        setFormDepartment('');
        setFormPhone('');
        setFormInstitution('');
        setFormPassword('');
        setShowModal(true);
    };

    const openEditModal = (t: TeacherRow) => {
        setEditingId(t.teacherId);
        setFormTeacherId(t.teacherId);
        setFormFullName(t.fullName);
        setFormEmail(t.email);
        setFormSubjectId(t.assignedSubjectId || subjects[0]?.id || '');
        setFormDepartment(t.department || '');
        setFormPhone(t.phone || '');
        setFormInstitution(t.institution || '');
        setFormPassword('');
        setShowModal(true);
    };

    const handleSaveTeacher = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!formSubjectId) {
            showToast('error', 'Select an assigned subject from Subject Management.');
            return;
        }
        setSaving(true);
        try {
            if (editingId) {
                const res = await fetch(`/api/admin/teachers/${encodeURIComponent(editingId)}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        fullName: formFullName,
                        email: formEmail,
                        assignedSubjectId: formSubjectId,
                        department: formDepartment,
                        phone: formPhone,
                        institution: formInstitution,
                    }),
                });
                const data = await res.json();
                if (!res.ok) {
                    showToast('error', data.error || 'Could not update teacher.');
                    return;
                }
                showToast('success', `Updated ${editingId}.`);
            } else {
                const res = await fetch('/api/admin/teachers', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        teacherId: formTeacherId,
                        fullName: formFullName,
                        email: formEmail,
                        assignedSubjectId: formSubjectId,
                        department: formDepartment,
                        phone: formPhone,
                        institution: formInstitution,
                        password: formPassword,
                    }),
                });
                const data = await res.json();
                if (!res.ok) {
                    showToast('error', data.error || 'Could not create teacher.');
                    return;
                }
                showToast('success', `Authorized teacher ${data.teacher.teacherId}.`);
            }
            setShowModal(false);
            fetchTeachers();
        } finally {
            setSaving(false);
        }
    };

    const handleToggleActive = async (t: TeacherRow) => {
        const res = await fetch(`/api/admin/teachers/${encodeURIComponent(t.teacherId)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ isActive: !t.isActive }),
        });
        if (res.ok) {
            showToast('success', `${t.teacherId} is now ${!t.isActive ? 'active' : 'deactivated'}.`);
            fetchTeachers();
        } else {
            showToast('error', 'Failed to update teacher status.');
        }
    };

    const handleResetPasswordSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!resetTarget) return;
        setResetting(true);
        try {
            const res = await fetch(`/api/admin/teachers/${encodeURIComponent(resetTarget.teacherId)}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ newPassword: resetPassword }),
            });
            const data = await res.json();
            if (!res.ok) {
                showToast('error', data.error || 'Could not reset password.');
                return;
            }
            showToast('success', `Password reset for ${resetTarget.teacherId}.`);
            setResetTarget(null);
            setResetPassword('');
        } finally {
            setResetting(false);
        }
    };

    const handleDeleteTeacher = async (teacherId: string) => {
        if (!confirm(`Delete teacher ${teacherId}? This also removes their timetable and sessions.`)) return;
        const res = await fetch(`/api/admin/teachers/${encodeURIComponent(teacherId)}`, { method: 'DELETE' });
        if (res.ok) {
            showToast('success', `Removed ${teacherId}.`);
            fetchTeachers();
        } else {
            showToast('error', 'Failed to delete teacher.');
        }
    };

    const filtered = teachers.filter((t) => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return true;
        return (
            t.teacherId.toLowerCase().includes(q) ||
            t.fullName.toLowerCase().includes(q) ||
            t.email.toLowerCase().includes(q) ||
            t.department.toLowerCase().includes(q) ||
            t.assignedSubjectName.toLowerCase().includes(q) ||
            t.assignedSubjectCode.toLowerCase().includes(q)
        );
    });

    if (loading) {
        return (
            <div className="loading-container">
                <div className="spinner" />
                <p>Loading teacher directory...</p>
            </div>
        );
    }

    const activeCount = teachers.filter((t) => t.isActive).length;

    return (
        <div className="page-container">
            <div className="container">
                <div className="dashboard-header">
                    <div>
                        <h1>Teacher Authorization &amp; Accounts</h1>
                        <p className="dashboard-user-meta">
                            Assign one subject per teacher and authorize credentials for the Teacher Portal
                        </p>
                    </div>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                        <Link href="/dashboard/subjects" className="btn btn-secondary">
                            <BookOpen size={16} />
                            Manage Subjects
                        </Link>
                        <button type="button" className="btn btn-primary" onClick={openAddModal}>
                            <UserPlus size={16} />
                            Add Teacher
                        </button>
                    </div>
                </div>

                <div className="metric-strip metric-strip-3 mb-32">
                    <div className="metric-cell">
                        <div className="metric-value">{teachers.length}</div>
                        <div className="metric-label">Total teachers</div>
                    </div>
                    <div className="metric-cell">
                        <div className="metric-value emerald">{activeCount}</div>
                        <div className="metric-label">Authorized / Active</div>
                    </div>
                    <div className="metric-cell">
                        <div className="metric-value">{teachers.length - activeCount}</div>
                        <div className="metric-label">Deactivated</div>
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
                            placeholder="Search by Teacher ID, name, email, department, or subject..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                        />
                    </div>
                </div>

                {filtered.length === 0 ? (
                    <div className="empty-state">
                        <div className="empty-icon"><BookOpen size={36} /></div>
                        <h3>No teacher accounts yet</h3>
                        <p>Authorize a teacher with a Teacher ID and password so they can upload timetables and run QR sessions.</p>
                        <button type="button" className="btn btn-primary mt-16" onClick={openAddModal}>
                            <UserPlus size={16} />
                            Add First Teacher
                        </button>
                    </div>
                ) : (
                    <div className="data-table-wrap">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th>Teacher ID</th>
                                    <th>Name</th>
                                    <th>Assigned Subject</th>
                                    <th>Email</th>
                                    <th>Department</th>
                                    <th>Status</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filtered.map((t) => (
                                    <tr key={t.id}>
                                        <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: 'var(--accent-primary)' }}>
                                            {t.teacherId}
                                        </td>
                                        <td style={{ fontWeight: 500 }}>{t.fullName}</td>
                                        <td>
                                            {t.assignedSubjectName ? (
                                                <span style={{
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                    gap: 6,
                                                    fontSize: '0.8rem',
                                                    fontWeight: 600,
                                                    padding: '3px 9px',
                                                    borderRadius: 9999,
                                                    background: 'var(--accent-primary-muted)',
                                                    color: 'var(--accent-primary)',
                                                }}>
                                                    {t.assignedSubjectName} ({t.assignedSubjectCode})
                                                </span>
                                            ) : (
                                                <span className="status-badge expired">Unassigned</span>
                                            )}
                                        </td>
                                        <td style={{ color: 'var(--text-secondary)' }}>{t.email}</td>
                                        <td>{t.department || '—'}</td>
                                        <td>
                                            <span className={`status-badge ${t.isActive ? 'active' : 'closed'}`}>
                                                {t.isActive ? 'Active' : 'Disabled'}
                                            </span>
                                        </td>
                                        <td>
                                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                                <button
                                                    type="button"
                                                    className="btn btn-secondary btn-sm"
                                                    onClick={() => openEditModal(t)}
                                                    title="Edit teacher"
                                                >
                                                    <Edit size={13} />
                                                </button>
                                                <button
                                                    type="button"
                                                    className="btn btn-secondary btn-sm"
                                                    onClick={() => {
                                                        setResetTarget(t);
                                                        setResetPassword('');
                                                    }}
                                                    title="Reset password"
                                                >
                                                    <Key size={13} />
                                                </button>
                                                <button
                                                    type="button"
                                                    className="btn btn-secondary btn-sm"
                                                    onClick={() => handleToggleActive(t)}
                                                >
                                                    {t.isActive ? 'Disable' : 'Enable'}
                                                </button>
                                                <button
                                                    type="button"
                                                    className="btn btn-danger btn-sm"
                                                    onClick={() => handleDeleteTeacher(t.teacherId)}
                                                    title="Delete teacher"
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
                    <div className="modal" style={{ maxWidth: 520 }}>
                        <h2>{editingId ? `Edit Teacher (${editingId})` : 'Authorize New Teacher'}</h2>
                        <form onSubmit={handleSaveTeacher}>
                            <div className="profile-form-row">
                                <div className="input-group" style={{ marginTop: 0 }}>
                                    <label htmlFor="t-id">Teacher ID</label>
                                    <input
                                        id="t-id"
                                        className="input"
                                        placeholder="TCH2026001"
                                        value={formTeacherId}
                                        onChange={(e) => setFormTeacherId(e.target.value)}
                                        disabled={Boolean(editingId)}
                                        required
                                        style={{ fontFamily: 'var(--font-mono)', textTransform: 'uppercase' }}
                                    />
                                </div>
                                <div className="input-group" style={{ marginTop: 0 }}>
                                    <label htmlFor="t-name">Full Name</label>
                                    <input
                                        id="t-name"
                                        className="input"
                                        placeholder="Prof. Maya Nair"
                                        value={formFullName}
                                        onChange={(e) => setFormFullName(e.target.value)}
                                        required
                                    />
                                </div>
                            </div>

                            <div className="input-group" style={{ marginTop: 14 }}>
                                <label htmlFor="t-subj">Assigned Subject (One Subject Per Teacher)</label>
                                {subjects.length === 0 ? (
                                    <div className="alert alert-error" style={{ marginTop: 6, marginBottom: 0 }}>
                                        <span className="alert-icon"><AlertTriangle size={16} /></span>
                                        <span>
                                            No subjects found.{' '}
                                            <Link href="/dashboard/subjects" style={{ textDecoration: 'underline', fontWeight: 600 }}>
                                                Create a subject first
                                            </Link>.
                                        </span>
                                    </div>
                                ) : (
                                    <select
                                        id="t-subj"
                                        className="select"
                                        value={formSubjectId}
                                        onChange={(e) => setFormSubjectId(e.target.value)}
                                        required
                                    >
                                        <option value="">-- Select Assigned Subject --</option>
                                        {subjects.map((s) => (
                                            <option key={s.id} value={s.id}>
                                                {s.subjectName} ({s.subjectCode})
                                            </option>
                                        ))}
                                    </select>
                                )}
                            </div>

                            <div className="profile-form-row" style={{ marginTop: 14 }}>
                                <div className="input-group" style={{ marginTop: 0 }}>
                                    <label htmlFor="t-email">Email</label>
                                    <input
                                        id="t-email"
                                        className="input"
                                        type="email"
                                        placeholder="maya@college.edu"
                                        value={formEmail}
                                        onChange={(e) => setFormEmail(e.target.value)}
                                        required
                                    />
                                </div>
                                <div className="input-group" style={{ marginTop: 0 }}>
                                    <label htmlFor="t-dept">Department</label>
                                    <input
                                        id="t-dept"
                                        className="input"
                                        placeholder="Computer Science"
                                        value={formDepartment}
                                        onChange={(e) => setFormDepartment(e.target.value)}
                                    />
                                </div>
                            </div>

                            <div className="profile-form-row" style={{ marginTop: 14 }}>
                                <div className="input-group" style={{ marginTop: 0 }}>
                                    <label htmlFor="t-phone">Phone (optional)</label>
                                    <input
                                        id="t-phone"
                                        className="input"
                                        placeholder="+91 98765 43210"
                                        value={formPhone}
                                        onChange={(e) => setFormPhone(e.target.value)}
                                    />
                                </div>
                                <div className="input-group" style={{ marginTop: 0 }}>
                                    <label htmlFor="t-inst">Institution (optional)</label>
                                    <input
                                        id="t-inst"
                                        className="input"
                                        placeholder="Institute of Technology"
                                        value={formInstitution}
                                        onChange={(e) => setFormInstitution(e.target.value)}
                                    />
                                </div>
                            </div>

                            {!editingId && (
                                <div className="input-group">
                                    <label htmlFor="t-pass">Initial Password</label>
                                    <input
                                        id="t-pass"
                                        className="input"
                                        type="password"
                                        placeholder="Minimum 6 characters"
                                        value={formPassword}
                                        onChange={(e) => setFormPassword(e.target.value)}
                                        minLength={6}
                                        required
                                    />
                                </div>
                            )}

                            <div className="modal-actions">
                                <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>
                                    Cancel
                                </button>
                                <button type="submit" className="btn btn-primary" disabled={saving}>
                                    {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Authorize Teacher'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {resetTarget && (
                <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setResetTarget(null); }}>
                    <div className="modal" style={{ maxWidth: 420 }}>
                        <h2>Reset Password ({resetTarget.teacherId})</h2>
                        <form onSubmit={handleResetPasswordSubmit}>
                            <div className="input-group">
                                <label htmlFor="t-reset-pw">New Password</label>
                                <input
                                    id="t-reset-pw"
                                    className="input"
                                    type="password"
                                    placeholder="Minimum 6 characters"
                                    value={resetPassword}
                                    onChange={(e) => setResetPassword(e.target.value)}
                                    minLength={6}
                                    required
                                />
                            </div>
                            <div className="modal-actions">
                                <button type="button" className="btn btn-secondary" onClick={() => setResetTarget(null)}>
                                    Cancel
                                </button>
                                <button type="submit" className="btn btn-primary" disabled={resetting}>
                                    {resetting ? 'Updating...' : 'Update Password'}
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
