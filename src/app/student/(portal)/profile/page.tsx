'use client';

import { useState, useEffect } from 'react';
import { Upload, Trash2, Save, CircleCheck, AlertTriangle } from '@/app/components/Icons';
import { useStudentPortal } from '../layout';

const MAX_BYTES = 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

export default function StudentProfilePage() {
    const { student, refreshStudent } = useStudentPortal();

    const [phone, setPhone] = useState('');
    const [bio, setBio] = useState('');
    const [savingProfile, setSavingProfile] = useState(false);

    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [uploadingAvatar, setUploadingAvatar] = useState(false);

    const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

    useEffect(() => {
        if (student) {
            setPhone(student.phone || '');
            setBio(student.bio || '');
        }
    }, [student]);

    useEffect(() => {
        return () => {
            if (previewUrl) URL.revokeObjectURL(previewUrl);
        };
    }, [previewUrl]);

    if (!student) return null;

    const showToast = (type: 'success' | 'error', message: string) => {
        setToast({ type, message });
        setTimeout(() => setToast(null), 4000);
    };

    const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (!ALLOWED_TYPES.includes(file.type)) {
            showToast('error', 'Only JPG, JPEG, PNG, and WebP files are allowed.');
            return;
        }
        if (file.size > MAX_BYTES) {
            showToast('error', 'Image must be smaller than 1 MB.');
            return;
        }

        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setSelectedFile(file);
        setPreviewUrl(URL.createObjectURL(file));
    };

    const handleSaveAvatar = async () => {
        if (!selectedFile) return;
        setUploadingAvatar(true);
        try {
            const fd = new FormData();
            fd.append('file', selectedFile);
            const res = await fetch('/api/student/profile/avatar', {
                method: 'POST',
                body: fd,
            });
            const data = await res.json();
            if (!res.ok) {
                showToast('error', data.error || 'Failed to upload image.');
                return;
            }
            setSelectedFile(null);
            if (previewUrl) URL.revokeObjectURL(previewUrl);
            setPreviewUrl(null);
            await refreshStudent();
            showToast('success', 'Profile picture saved.');
        } catch {
            showToast('error', 'Network error while uploading image.');
        } finally {
            setUploadingAvatar(false);
        }
    };

    const handleRemoveAvatar = async () => {
        setUploadingAvatar(true);
        try {
            const res = await fetch('/api/student/profile/avatar', { method: 'DELETE' });
            if (!res.ok) {
                showToast('error', 'Failed to remove profile picture.');
                return;
            }
            setSelectedFile(null);
            setPreviewUrl(null);
            await refreshStudent();
            showToast('success', 'Default avatar restored.');
        } finally {
            setUploadingAvatar(false);
        }
    };

    const handleSaveDetails = async (e: React.FormEvent) => {
        e.preventDefault();
        setSavingProfile(true);
        try {
            const res = await fetch('/api/student/profile', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phone, bio }),
            });
            const data = await res.json();
            if (!res.ok) {
                showToast('error', data.error || 'Failed to update profile.');
                return;
            }
            await refreshStudent();
            showToast('success', 'Personal details saved.');
        } catch {
            showToast('error', 'Network error.');
        } finally {
            setSavingProfile(false);
        }
    };

    const initials = student.fullName
        .split(' ')
        .map((w) => w[0])
        .join('')
        .toUpperCase()
        .slice(0, 2);

    const displayedAvatar = previewUrl || student.profilePicture;

    return (
        <div style={{ maxWidth: 820, margin: '0 auto' }}>
            <div className="dashboard-header">
                <h1>My Profile</h1>
            </div>

            <div className="profile-page">
                {/* Avatar Upload Section */}
                <div className="profile-section">
                    <h2>Profile Picture</h2>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
                        <div className="profile-avatar" style={{ width: 84, height: 84, fontSize: '1.5rem' }}>
                            {displayedAvatar ? (
                                <img src={displayedAvatar} alt={student.fullName} />
                            ) : (
                                initials
                            )}
                        </div>
                        <div style={{ flex: 1, minWidth: 220 }}>
                            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 12 }}>
                                Supports JPG, JPEG, PNG, and WebP up to 1 MB.
                            </p>
                            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                                <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                                    <Upload size={14} />
                                    Choose Image
                                    <input
                                        type="file"
                                        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                                        onChange={handleFileSelect}
                                        style={{ display: 'none' }}
                                    />
                                </label>
                                {selectedFile && (
                                    <button
                                        type="button"
                                        className="btn btn-primary btn-sm"
                                        onClick={handleSaveAvatar}
                                        disabled={uploadingAvatar}
                                    >
                                        <Save size={14} />
                                        {uploadingAvatar ? 'Uploading...' : 'Save Picture'}
                                    </button>
                                )}
                                {(student.profilePicture || previewUrl) && (
                                    <button
                                        type="button"
                                        className="btn btn-danger btn-sm"
                                        onClick={handleRemoveAvatar}
                                        disabled={uploadingAvatar}
                                    >
                                        <Trash2 size={14} />
                                        Remove
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Locked Academic Information */}
                <div className="profile-section">
                    <h2>Academic Information (Administrator Managed)</h2>
                    <div className="profile-form-row">
                        <div className="input-group">
                            <label>Student ID</label>
                            <input className="input" value={student.studentId} disabled style={{ fontFamily: 'var(--font-mono)' }} />
                        </div>
                        <div className="input-group">
                            <label>Full Name</label>
                            <input className="input" value={student.fullName} disabled />
                        </div>
                    </div>
                    <div className="profile-form-row">
                        <div className="input-group">
                            <label>Course</label>
                            <input className="input" value={student.course} disabled />
                        </div>
                        <div className="input-group">
                            <label>Department</label>
                            <input className="input" value={student.department} disabled />
                        </div>
                    </div>
                    <div className="profile-form-row">
                        <div className="input-group">
                            <label>Class</label>
                            <input className="input" value={student.className} disabled />
                        </div>
                        <div className="input-group">
                            <label>Division</label>
                            <input className="input" value={student.division} disabled />
                        </div>
                    </div>
                </div>

                {/* Editable Personal Details */}
                <div className="profile-section">
                    <h2>Personal Details</h2>
                    <form onSubmit={handleSaveDetails} className="profile-form">
                        <div className="profile-form-row">
                            <div className="input-group">
                                <label htmlFor="stu-phone">Phone Number</label>
                                <input
                                    id="stu-phone"
                                    className="input"
                                    type="tel"
                                    placeholder="+91 98765 43210"
                                    value={phone}
                                    onChange={(e) => setPhone(e.target.value)}
                                />
                            </div>
                            <div className="input-group">
                                <label>Registered Email</label>
                                <input className="input" value={student.email || 'Not set'} disabled />
                            </div>
                        </div>
                        <div className="input-group">
                            <label htmlFor="stu-bio">Bio / Notes</label>
                            <input
                                id="stu-bio"
                                className="input"
                                type="text"
                                placeholder="Short personal note"
                                value={bio}
                                onChange={(e) => setBio(e.target.value)}
                                maxLength={300}
                            />
                        </div>
                        <div className="profile-form-actions">
                            <button type="submit" className="btn btn-primary" disabled={savingProfile}>
                                <Save size={14} />
                                {savingProfile ? 'Saving...' : 'Save Changes'}
                            </button>
                        </div>
                    </form>
                </div>
            </div>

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
