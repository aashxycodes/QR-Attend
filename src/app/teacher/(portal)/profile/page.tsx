'use client';

import { useState, useEffect } from 'react';
import { Save, RotateCcw, CircleCheck, AlertTriangle } from '@/app/components/Icons';
import { useTeacherPortal } from '../layout';

export default function TeacherProfilePage() {
    const { teacher, refreshTeacher } = useTeacherPortal();
    const [fullName, setFullName] = useState('');
    const [email, setEmail] = useState('');
    const [department, setDepartment] = useState('');
    const [phone, setPhone] = useState('');
    const [institution, setInstitution] = useState('');
    const [bio, setBio] = useState('');
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

    const showToast = (type: 'success' | 'error', message: string) => {
        setToast({ type, message });
        setTimeout(() => setToast(null), 4000);
    };

    useEffect(() => {
        if (teacher) {
            setFullName(teacher.fullName || '');
            setEmail(teacher.email || '');
            setDepartment(teacher.department || '');
            setPhone(teacher.phone || '');
            setInstitution(teacher.institution || '');
            setBio(teacher.bio || '');
        }
    }, [teacher]);

    if (!teacher) return null;

    const initials = teacher.fullName
        .split(' ')
        .map((n) => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2);

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        try {
            const res = await fetch('/api/teacher/profile', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    fullName,
                    email,
                    department,
                    phone,
                    institution,
                    bio,
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                showToast('error', data.error || 'Could not save profile.');
                return;
            }
            await refreshTeacher();
            showToast('success', 'Teacher profile updated.');
        } finally {
            setSaving(false);
        }
    };

    const handleReset = () => {
        setFullName(teacher.fullName || '');
        setEmail(teacher.email || '');
        setDepartment(teacher.department || '');
        setPhone(teacher.phone || '');
        setInstitution(teacher.institution || '');
        setBio(teacher.bio || '');
    };

    return (
        <div style={{ maxWidth: 820, margin: '0 auto' }} className="profile-page">
            <div className="profile-header">
                <div className="profile-avatar">
                    {teacher.profilePicture ? (
                        <img src={teacher.profilePicture} alt={teacher.fullName} />
                    ) : (
                        initials
                    )}
                </div>
                <div className="profile-info">
                    <h1>{teacher.fullName}</h1>
                    <p className="profile-email">{teacher.email}</p>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                        <span className="profile-role">Teacher · {teacher.teacherId}</span>
                        {teacher.assignedSubject && (
                            <span className="profile-role" style={{ background: 'var(--accent-primary-muted)', color: 'var(--accent-primary)' }}>
                                {teacher.assignedSubject.subjectName} ({teacher.assignedSubject.subjectCode})
                            </span>
                        )}
                    </div>
                </div>
            </div>

            <div className="profile-section">
                <h2>Profile Details</h2>
                <form className="profile-form" onSubmit={handleSave}>
                    <div className="profile-form-row">
                        <div className="input-group" style={{ marginTop: 0 }}>
                            <label htmlFor="tp-id">Teacher ID</label>
                            <input
                                id="tp-id"
                                className="input"
                                value={teacher.teacherId}
                                disabled
                                style={{ fontFamily: 'var(--font-mono)' }}
                            />
                        </div>
                        <div className="input-group" style={{ marginTop: 0 }}>
                            <label htmlFor="tp-name">Full Name</label>
                            <input
                                id="tp-name"
                                className="input"
                                value={fullName}
                                onChange={(e) => setFullName(e.target.value)}
                                required
                            />
                        </div>
                    </div>

                    <div className="input-group" style={{ marginTop: 14 }}>
                        <label htmlFor="tp-subj">Assigned Subject (Admin Managed)</label>
                        <input
                            id="tp-subj"
                            className="input"
                            value={
                                teacher.assignedSubject
                                    ? `${teacher.assignedSubject.subjectName} (${teacher.assignedSubject.subjectCode})`
                                    : 'Not Assigned — Contact Administrator'
                            }
                            disabled
                            readOnly
                            style={{ fontWeight: 600, color: 'var(--accent-primary)' }}
                        />
                    </div>

                    <div className="profile-form-row" style={{ marginTop: 14 }}>
                        <div className="input-group" style={{ marginTop: 0 }}>
                            <label htmlFor="tp-email">Email</label>
                            <input
                                id="tp-email"
                                type="email"
                                className="input"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                required
                            />
                        </div>
                        <div className="input-group" style={{ marginTop: 0 }}>
                            <label htmlFor="tp-dept">Department</label>
                            <input
                                id="tp-dept"
                                className="input"
                                value={department}
                                onChange={(e) => setDepartment(e.target.value)}
                            />
                        </div>
                    </div>

                    <div className="profile-form-row" style={{ marginTop: 14 }}>
                        <div className="input-group" style={{ marginTop: 0 }}>
                            <label htmlFor="tp-phone">Phone</label>
                            <input
                                id="tp-phone"
                                className="input"
                                value={phone}
                                onChange={(e) => setPhone(e.target.value)}
                            />
                        </div>
                        <div className="input-group" style={{ marginTop: 0 }}>
                            <label htmlFor="tp-inst">Institution</label>
                            <input
                                id="tp-inst"
                                className="input"
                                value={institution}
                                onChange={(e) => setInstitution(e.target.value)}
                            />
                        </div>
                    </div>

                    <div className="input-group">
                        <label htmlFor="tp-bio">Bio</label>
                        <textarea
                            id="tp-bio"
                            className="input"
                            rows={3}
                            value={bio}
                            onChange={(e) => setBio(e.target.value)}
                            placeholder="Subjects taught, office hours, or faculty bio..."
                        />
                    </div>

                    <div className="profile-form-actions">
                        <button type="button" className="btn btn-secondary" onClick={handleReset}>
                            <RotateCcw size={14} /> Reset
                        </button>
                        <button type="submit" className="btn btn-primary" disabled={saving}>
                            <Save size={14} /> {saving ? 'Saving...' : 'Save Profile'}
                        </button>
                    </div>
                </form>
            </div>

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
