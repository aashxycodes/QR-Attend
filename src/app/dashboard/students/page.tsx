'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
    UserPlus,
    Upload,
    Search,
    Trash2,
    Key,
    Edit,
    CircleCheck,
    AlertTriangle,
    Users,
    Fingerprint,
} from '@/app/components/Icons';

interface StudentRow {
    id: string;
    student_id: string;
    full_name: string;
    class_name: string;
    division: string;
    department: string;
    course: string;
    email?: string;
    has_account: boolean;
    has_passkey?: boolean;
    total_classes: number;
    total_present: number;
    total_absent: number;
    attendance_percentage: number;
    created_at: string;
}

function parseCsvStudents(csvText: string) {
    const lines = csvText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

    if (lines.length === 0) return [];

    const firstCols = lines[0].split(',').map((c) => c.trim().toLowerCase());
    const startIdx = firstCols[0].includes('student') ? 1 : 0;

    return lines.slice(startIdx).map((line) => {
        const cols = line.split(',').map((c) => c.trim());
        return {
            studentId: cols[0] || '',
            fullName: cols[1] || '',
            className: cols[2] || 'General',
            division: cols[3] || 'A',
            department: cols[4] || 'General',
            course: cols[5] || 'General',
            email: cols[6] || '',
        };
    }).filter((r) => r.studentId && r.fullName);
}

export default function AdminStudentsPage() {
    const router = useRouter();
    const [students, setStudents] = useState<StudentRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [attendanceFilter, setAttendanceFilter] = useState<'all' | 'low'>('all');
    const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

    const [showAddModal, setShowAddModal] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [formStudentId, setFormStudentId] = useState('');
    const [formFullName, setFormFullName] = useState('');
    const [formClass, setFormClass] = useState('');
    const [formDivision, setFormDivision] = useState('');
    const [formDepartment, setFormDepartment] = useState('');
    const [formCourse, setFormCourse] = useState('');
    const [formEmail, setFormEmail] = useState('');
    const [saving, setSaving] = useState(false);

    const [showBulkModal, setShowBulkModal] = useState(false);
    const [csvText, setCsvText] = useState('');
    const [importing, setImporting] = useState(false);

    const [resetResult, setResetResult] = useState<{ studentId: string; resetCode: string } | null>(null);
    const [showClearAllModal, setShowClearAllModal] = useState(false);
    const [clearingAll, setClearingAll] = useState(false);

    const showToast = (type: 'success' | 'error', message: string) => {
        setToast({ type, message });
        setTimeout(() => setToast(null), 5000);
    };

    const fetchStudents = useCallback(async () => {
        try {
            const res = await fetch('/api/admin/students', { cache: 'no-store' });
            if (res.status === 401) {
                router.push('/login');
                return;
            }
            const data = await res.json();
            setStudents(data.students || []);
        } finally {
            setLoading(false);
        }
    }, [router]);

    useEffect(() => {
        fetchStudents();
    }, [fetchStudents]);

    const openAddModal = () => {
        setEditingId(null);
        setFormStudentId('');
        setFormFullName('');
        setFormClass('');
        setFormDivision('');
        setFormDepartment('');
        setFormCourse('');
        setFormEmail('');
        setShowAddModal(true);
    };

    const openEditModal = (s: StudentRow) => {
        setEditingId(s.student_id);
        setFormStudentId(s.student_id);
        setFormFullName(s.full_name);
        setFormClass(s.class_name);
        setFormDivision(s.division);
        setFormDepartment(s.department);
        setFormCourse(s.course);
        setFormEmail(s.email || '');
        setShowAddModal(true);
    };

    const handleSaveStudent = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        try {
            const url = editingId
                ? `/api/admin/students/${encodeURIComponent(editingId)}`
                : '/api/admin/students';
            const method = editingId ? 'PATCH' : 'POST';

            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    studentId: formStudentId,
                    fullName: formFullName,
                    className: formClass,
                    division: formDivision,
                    department: formDepartment,
                    course: formCourse,
                    email: formEmail,
                }),
            });

            const data = await res.json();
            if (!res.ok) {
                showToast('error', data.error || 'Failed to save student.');
                return;
            }

            setShowAddModal(false);
            showToast('success', editingId ? 'Student updated.' : 'Student added to registry.');
            fetchStudents();
        } finally {
            setSaving(false);
        }
    };

    const handleCsvFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const text = await file.text();
        setCsvText(text);
    };

    const handleBulkImport = async (e: React.FormEvent) => {
        e.preventDefault();
        const rows = parseCsvStudents(csvText);
        if (rows.length === 0) {
            showToast('error', 'No valid student rows found in CSV.');
            return;
        }
        setImporting(true);
        try {
            const res = await fetch('/api/admin/students', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ students: rows }),
            });
            const data = await res.json();
            if (!res.ok) {
                showToast('error', data.error || 'Bulk import failed.');
                return;
            }
            setShowBulkModal(false);
            setCsvText('');
            showToast('success', data.message || 'Students imported.');
            fetchStudents();
        } finally {
            setImporting(false);
        }
    };

    const handleDelete = async (studentId: string) => {
        if (!confirm(`Remove ${studentId} from the central student registry?`)) return;
        const res = await fetch(`/api/admin/students/${encodeURIComponent(studentId)}`, {
            method: 'DELETE',
        });
        if (res.ok) {
            showToast('success', `${studentId} removed.`);
            fetchStudents();
        } else {
            showToast('error', 'Failed to delete student.');
        }
    };

    const handleClearAllStudents = async () => {
        setClearingAll(true);
        try {
            const res = await fetch('/api/admin/students', { method: 'DELETE' });
            const data = await res.json();
            if (!res.ok) {
                showToast('error', data.error || 'Failed to clear student registry.');
                return;
            }
            setShowClearAllModal(false);
            setStudents([]);
            showToast('success', data.message || 'All students cleared from registry.');
            fetchStudents();
        } catch {
            showToast('error', 'Network error while clearing students.');
        } finally {
            setClearingAll(false);
        }
    };

    const handleGenerateResetCode = async (studentId: string) => {
        const res = await fetch(`/api/admin/students/${encodeURIComponent(studentId)}/reset-code`, {
            method: 'POST',
        });
        const data = await res.json();
        if (!res.ok) {
            showToast('error', data.error || 'Could not generate reset code.');
            return;
        }
        setResetResult({ studentId: data.studentId, resetCode: data.resetCode });
    };

    const handleResetPasskey = async (studentId: string) => {
        if (!confirm(`Reset biometric passkey for ${studentId}? They will be able to bind a new device.`)) return;
        const res = await fetch(`/api/admin/students/${encodeURIComponent(studentId)}/reset-passkey`, {
            method: 'POST',
        });
        const data = await res.json();
        if (!res.ok) {
            showToast('error', data.error || 'Could not reset passkey.');
            return;
        }
        showToast('success', data.message || `Passkey reset for ${studentId}.`);
        fetchStudents();
    };

    const lowAttendanceCount = students.filter((s) => s.total_classes > 0 && s.attendance_percentage < 75).length;

    const filtered = students.filter((s) => {
        if (attendanceFilter === 'low' && !(s.total_classes > 0 && s.attendance_percentage < 75)) {
            return false;
        }
        const q = searchQuery.trim().toLowerCase();
        if (!q) return true;
        return (
            s.student_id.toLowerCase().includes(q) ||
            s.full_name.toLowerCase().includes(q) ||
            s.class_name.toLowerCase().includes(q) ||
            s.division.toLowerCase().includes(q) ||
            s.department.toLowerCase().includes(q) ||
            s.course.toLowerCase().includes(q)
        );
    });

    if (loading) {
        return (
            <div className="loading-container" style={{ minHeight: '100vh' }}>
                <div className="spinner" />
                <p>Loading student registry...</p>
            </div>
        );
    }

    return (
        <div className="page-container">
            <div className="container">
                <div className="dashboard-header">
                    <div>
                        <h1>Central Student Registry</h1>
                        <p className="dashboard-user-meta">
                            {students.length} registered students / {students.filter((s) => s.has_account).length} portal accounts / {lowAttendanceCount} below 75%
                        </p>
                    </div>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                        {students.length > 0 && (
                            <button
                                type="button"
                                className="btn btn-danger"
                                onClick={() => setShowClearAllModal(true)}
                            >
                                <Trash2 size={15} />
                                Clear All
                            </button>
                        )}
                        <button type="button" className="btn btn-secondary" onClick={() => setShowBulkModal(true)}>
                            <Upload size={15} />
                            Import CSV
                        </button>
                        <button type="button" className="btn btn-primary" onClick={openAddModal}>
                            <UserPlus size={15} />
                            Add Student
                        </button>
                    </div>
                </div>

                {/* Search & Attendance Filter */}
                <div className="glass-card mb-32" style={{ padding: 14, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                    <div style={{ position: 'relative', flex: 1, minWidth: 240 }}>
                        <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', display: 'inline-flex' }}>
                            <Search size={16} />
                        </span>
                        <input
                            type="text"
                            className="input"
                            placeholder="Search by Student ID, Name, Class, Course, or Department..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            style={{ paddingLeft: 38 }}
                        />
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                        <button
                            type="button"
                            className={`btn btn-sm ${attendanceFilter === 'all' ? 'btn-primary' : 'btn-secondary'}`}
                            onClick={() => setAttendanceFilter('all')}
                        >
                            All ({students.length})
                        </button>
                        <button
                            type="button"
                            className={`btn btn-sm ${attendanceFilter === 'low' ? 'btn-danger' : 'btn-secondary'}`}
                            onClick={() => setAttendanceFilter('low')}
                        >
                            Below 75% ({lowAttendanceCount})
                        </button>
                    </div>
                </div>

                {filtered.length === 0 ? (
                    <div className="empty-state">
                        <div className="empty-icon"><Users size={36} /></div>
                        <h3>No student records found</h3>
                        <p>Add students manually, import a CSV roster, or clear your search filter.</p>
                    </div>
                ) : (
                    <div className="data-table-wrap">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th>Student ID</th>
                                    <th>Full Name</th>
                                    <th>Class / Div</th>
                                    <th>Course &amp; Dept</th>
                                    <th>Attendance %</th>
                                    <th>Portal Account</th>
                                    <th style={{ textAlign: 'right' }}>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filtered.map((s) => {
                                    const hasClasses = s.total_classes > 0;
                                    const isLow = hasClasses && s.attendance_percentage < 75;
                                    return (
                                        <tr key={s.id}>
                                            <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: 'var(--accent-primary)' }}>
                                                {s.student_id}
                                            </td>
                                            <td style={{ fontWeight: 500 }}>
                                                <div>{s.full_name}</div>
                                                {s.email && <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{s.email}</div>}
                                            </td>
                                            <td>{s.class_name} / {s.division}</td>
                                            <td>
                                                <div>{s.course}</div>
                                                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{s.department}</div>
                                            </td>
                                            <td style={{ minWidth: 145 }}>
                                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                                                    <span style={{
                                                        fontFamily: 'var(--font-mono)',
                                                        fontWeight: 700,
                                                        fontSize: '0.88rem',
                                                        color: !hasClasses
                                                            ? 'var(--text-muted)'
                                                            : isLow
                                                                ? 'var(--accent-danger)'
                                                                : 'var(--accent-primary)',
                                                    }}>
                                                        {hasClasses ? `${s.attendance_percentage}%` : '0%'}
                                                    </span>
                                                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                                        {s.total_present}/{s.total_classes}
                                                    </span>
                                                </div>
                                                <div className="progress-track" style={{ marginTop: 5, height: 6 }}>
                                                    <div
                                                        className={`progress-fill ${isLow ? 'danger' : ''}`}
                                                        style={{ width: `${Math.min(100, s.attendance_percentage)}%` }}
                                                    />
                                                </div>
                                            </td>
                                            <td>
                                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                                    <span className={`status-badge ${s.has_account ? 'present' : 'expired'}`}>
                                                        {s.has_account ? 'Activated' : 'Pending'}
                                                    </span>
                                                    {s.has_passkey && (
                                                        <span className="status-badge active" title="Biometric Passkey Bound">
                                                            Passkey
                                                        </span>
                                                    )}
                                                </div>
                                            </td>
                                            <td style={{ textAlign: 'right' }}>
                                                <div style={{ display: 'inline-flex', gap: 6 }}>
                                                    {s.has_passkey && (
                                                        <button
                                                            type="button"
                                                            className="btn btn-secondary btn-sm"
                                                            title="Reset biometric passkey (allow binding a new device)"
                                                            onClick={() => handleResetPasskey(s.student_id)}
                                                        >
                                                            <Fingerprint size={13} />
                                                        </button>
                                                    )}
                                                    {s.has_account && (
                                                        <button
                                                            type="button"
                                                            className="btn btn-secondary btn-sm"
                                                            title="Generate 15-min password reset code"
                                                            onClick={() => handleGenerateResetCode(s.student_id)}
                                                        >
                                                            <Key size={13} />
                                                        </button>
                                                    )}
                                                    <button
                                                        type="button"
                                                        className="btn btn-secondary btn-sm"
                                                        title="Edit student"
                                                        onClick={() => openEditModal(s)}
                                                    >
                                                        <Edit size={13} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="btn btn-danger btn-sm"
                                                        title="Delete student"
                                                        onClick={() => handleDelete(s.student_id)}
                                                    >
                                                        <Trash2 size={13} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {showAddModal && (
                <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setShowAddModal(false); }}>
                    <div className="modal">
                        <h2>{editingId ? `Edit ${editingId}` : 'Add Student to Registry'}</h2>
                        <form onSubmit={handleSaveStudent}>
                            <div className="profile-form-row">
                                <div className="input-group" style={{ marginTop: 0 }}>
                                    <label htmlFor="adm-sid">Student ID</label>
                                    <input
                                        id="adm-sid"
                                        className="input"
                                        value={formStudentId}
                                        onChange={(e) => setFormStudentId(e.target.value)}
                                        placeholder="STU2026001"
                                        required
                                        disabled={Boolean(editingId)}
                                        style={{ fontFamily: 'var(--font-mono)', textTransform: 'uppercase' }}
                                    />
                                </div>
                                <div className="input-group" style={{ marginTop: 0 }}>
                                    <label htmlFor="adm-name">Full Name</label>
                                    <input
                                        id="adm-name"
                                        className="input"
                                        value={formFullName}
                                        onChange={(e) => setFormFullName(e.target.value)}
                                        placeholder="Aarav Sharma"
                                        required
                                    />
                                </div>
                            </div>
                            <div className="profile-form-row" style={{ marginTop: 14 }}>
                                <div className="input-group" style={{ marginTop: 0 }}>
                                    <label htmlFor="adm-class">Class</label>
                                    <input
                                        id="adm-class"
                                        className="input"
                                        value={formClass}
                                        onChange={(e) => setFormClass(e.target.value)}
                                        placeholder="TY"
                                        required
                                    />
                                </div>
                                <div className="input-group" style={{ marginTop: 0 }}>
                                    <label htmlFor="adm-div">Division</label>
                                    <input
                                        id="adm-div"
                                        className="input"
                                        value={formDivision}
                                        onChange={(e) => setFormDivision(e.target.value)}
                                        placeholder="A"
                                        required
                                    />
                                </div>
                            </div>
                            <div className="profile-form-row" style={{ marginTop: 14 }}>
                                <div className="input-group" style={{ marginTop: 0 }}>
                                    <label htmlFor="adm-dept">Department</label>
                                    <input
                                        id="adm-dept"
                                        className="input"
                                        value={formDepartment}
                                        onChange={(e) => setFormDepartment(e.target.value)}
                                        placeholder="Computer Science"
                                        required
                                    />
                                </div>
                                <div className="input-group" style={{ marginTop: 0 }}>
                                    <label htmlFor="adm-course">Course</label>
                                    <input
                                        id="adm-course"
                                        className="input"
                                        value={formCourse}
                                        onChange={(e) => setFormCourse(e.target.value)}
                                        placeholder="B.Sc CS"
                                        required
                                    />
                                </div>
                            </div>
                            <div className="input-group" style={{ marginTop: 14 }}>
                                <label htmlFor="adm-email">Email (optional, for password reset)</label>
                                <input
                                    id="adm-email"
                                    type="email"
                                    className="input"
                                    value={formEmail}
                                    onChange={(e) => setFormEmail(e.target.value)}
                                    placeholder="student@college.edu"
                                />
                            </div>
                            <div className="modal-actions">
                                <button type="button" className="btn btn-secondary" onClick={() => setShowAddModal(false)}>
                                    Cancel
                                </button>
                                <button type="submit" className="btn btn-primary" disabled={saving}>
                                    {saving ? 'Saving...' : 'Save Student'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {showBulkModal && (
                <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setShowBulkModal(false); }}>
                    <div className="modal" style={{ maxWidth: 560 }}>
                        <h2>Import Student CSV</h2>
                        <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: 14 }}>
                            Columns: <code style={{ fontFamily: 'var(--font-mono)' }}>studentId,fullName,class,division,department,course,email</code>
                        </p>
                        <form onSubmit={handleBulkImport}>
                            <div style={{ marginBottom: 14 }}>
                                <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                                    <Upload size={14} /> Upload .csv File
                                    <input type="file" accept=".csv,text/csv" onChange={handleCsvFileUpload} style={{ display: 'none' }} />
                                </label>
                            </div>
                            <textarea
                                className="input"
                                rows={7}
                                placeholder={'studentId,fullName,class,division,department,course,email\nSTU2026001,Aarav Sharma,TY,A,Computer Science,B.Sc CS,aarav@college.edu'}
                                value={csvText}
                                onChange={(e) => setCsvText(e.target.value)}
                                style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem', resize: 'vertical' }}
                                required
                            />
                            <div className="modal-actions">
                                <button type="button" className="btn btn-secondary" onClick={() => setShowBulkModal(false)}>
                                    Cancel
                                </button>
                                <button type="submit" className="btn btn-primary" disabled={importing}>
                                    {importing ? 'Importing...' : 'Import Students'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {resetResult && (
                <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setResetResult(null); }}>
                    <div className="modal">
                        <h2>Student Reset Code</h2>
                        <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', marginBottom: 14 }}>
                            Share this 15-minute one-time reset code with <strong>{resetResult.studentId}</strong> for <code style={{ fontFamily: 'var(--font-mono)' }}>/student/forgot-password</code>:
                        </p>
                        <div style={{
                            padding: 16,
                            background: 'var(--bg-secondary)',
                            border: '1px solid var(--border-primary)',
                            borderRadius: 'var(--radius-md)',
                            textAlign: 'center',
                            fontFamily: 'var(--font-mono)',
                            fontSize: '1.5rem',
                            fontWeight: 700,
                            letterSpacing: '0.2em',
                            color: 'var(--accent-primary)',
                        }}>
                            {resetResult.resetCode}
                        </div>
                        <div className="modal-actions">
                            <button type="button" className="btn btn-primary" onClick={() => setResetResult(null)}>
                                Done
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {showClearAllModal && (
                <div
                    className="modal-overlay"
                    onClick={(e) => {
                        if (e.target === e.currentTarget && !clearingAll) setShowClearAllModal(false);
                    }}
                >
                    <div className="modal" style={{ maxWidth: 460 }}>
                        <h2>Clear All Students?</h2>
                        <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                            Are you sure you want to permanently remove all <strong>{students.length}</strong> student{students.length === 1 ? '' : 's'} from the Central Student Registry? Any activated student portal accounts linked to these records will also be deleted.
                        </p>
                        <div className="modal-actions">
                            <button
                                type="button"
                                className="btn btn-secondary"
                                onClick={() => setShowClearAllModal(false)}
                                disabled={clearingAll}
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                className="btn btn-danger"
                                onClick={handleClearAllStudents}
                                disabled={clearingAll}
                            >
                                <Trash2 size={14} />
                                {clearingAll ? 'Clearing...' : 'Clear All Students'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {toast && (
                <div className={`toast toast-${toast.type}`}>
                    <span className="toast-icon">
                        {toast.type === 'success' ? <CircleCheck size={16} /> : <AlertTriangle size={16} />}
                    </span>
                    {toast.message}
                </div>
            )}
        </div>
    );
}
