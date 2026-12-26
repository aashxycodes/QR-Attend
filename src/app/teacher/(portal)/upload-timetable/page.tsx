'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
    Upload,
    Download,
    CircleCheck,
    AlertTriangle,
    ArrowRight,
    FileText,
    BookOpen,
} from '@/app/components/Icons';
import { useTeacherPortal } from '../layout';
import { TIMETABLE_CSV_TEMPLATE, type ValidatedTimetableRow } from '@/lib/timetable';
import { toCsvRow } from '@/lib/csv';

interface PreviewSummary {
    total: number;
    valid: number;
    invalid: number;
    existingCount: number;
}

export default function UploadTimetablePage() {
    const { teacher } = useTeacherPortal();
    const assigned = teacher?.assignedSubject || null;

    const assignedTemplate = assigned
        ? [
            'day,subject,class,division,startTime,endTime,room,subjectCode',
            toCsvRow(['Monday', assigned.subjectName, 'TY', 'A', '09:00', '10:00', 'Room 101', assigned.subjectCode]),
            toCsvRow(['Tuesday', assigned.subjectName, 'TY', 'B', '10:00', '11:00', 'Room 102', assigned.subjectCode]),
        ].join('\n')
        : TIMETABLE_CSV_TEMPLATE;
    const [csvText, setCsvText] = useState('');
    const [fileName, setFileName] = useState('');
    const [mode, setMode] = useState<'append' | 'replace'>('append');
    const [confirmReplace, setConfirmReplace] = useState(false);

    const [previewing, setPreviewing] = useState(false);
    const [importing, setImporting] = useState(false);
    const [headerError, setHeaderError] = useState<string | null>(null);
    const [previewRows, setPreviewRows] = useState<ValidatedTimetableRow[] | null>(null);
    const [summary, setSummary] = useState<PreviewSummary | null>(null);
    const [error, setError] = useState('');
    const [successMsg, setSuccessMsg] = useState('');

    const handleDownloadTemplate = () => {
        const blob = new Blob([assignedTemplate], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'timetable-template.csv';
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
    };

    const runPreview = async (textToPreview: string, targetMode: 'append' | 'replace') => {
        if (!textToPreview.trim()) {
            setPreviewRows(null);
            setSummary(null);
            setHeaderError(null);
            return;
        }
        setError('');
        setSuccessMsg('');
        setPreviewing(true);
        try {
            const res = await fetch('/api/teacher/timetable/upload', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    csvText: textToPreview,
                    mode: targetMode,
                    previewOnly: true,
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                setError(data.error || 'Could not parse CSV.');
                return;
            }
            setHeaderError(data.headerError || null);
            setPreviewRows(data.rows || []);
            setSummary(data.summary || null);
        } catch {
            setError('Network error while validating CSV.');
        } finally {
            setPreviewing(false);
        }
    };

    const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setFileName(file.name);
        const content = await file.text();
        setCsvText(content);
        await runPreview(content, mode);
    };

    const handleModeChange = async (nextMode: 'append' | 'replace') => {
        setMode(nextMode);
        setConfirmReplace(false);
        if (csvText.trim()) {
            await runPreview(csvText, nextMode);
        }
    };

    const handleConfirmImport = async () => {
        if (!summary || summary.valid === 0 || summary.invalid > 0 || headerError) return;
        if (mode === 'replace' && summary.existingCount > 0 && !confirmReplace) {
            setError('Please check the confirmation box before replacing your existing timetable.');
            return;
        }

        setError('');
        setSuccessMsg('');
        setImporting(true);
        try {
            const res = await fetch('/api/teacher/timetable/upload', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    csvText,
                    mode,
                    previewOnly: false,
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                setError(data.error || 'Failed to save timetable.');
                return;
            }
            setSuccessMsg(data.message || 'Timetable saved successfully.');
            setConfirmReplace(false);
        } catch {
            setError('Network error while importing timetable.');
        } finally {
            setImporting(false);
        }
    };

    return (
        <div style={{ maxWidth: 1120, margin: '0 auto' }}>
            <div className="dashboard-header" style={{ marginBottom: 24 }}>
                <div>
                    <h1>Upload Timetable</h1>
                    <p className="dashboard-user-meta">
                        Import your weekly lecture schedule from CSV with automatic validation &amp; overlap checks
                    </p>
                    {assigned && (
                        <div style={{ marginTop: 8 }}>
                            <span style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                fontSize: '0.78rem',
                                fontWeight: 600,
                                padding: '3px 10px',
                                borderRadius: 9999,
                                background: 'var(--accent-primary-muted)',
                                color: 'var(--accent-primary)',
                            }}>
                                <BookOpen size={13} />
                                Assigned Subject (Required for all rows): {assigned.subjectName} ({assigned.subjectCode})
                            </span>
                        </div>
                    )}
                </div>
                <button type="button" className="btn btn-secondary" onClick={handleDownloadTemplate}>
                    <Download size={16} />
                    Download CSV Template
                </button>
            </div>

            {!assigned && (
                <div className="alert alert-error">
                    <span className="alert-icon"><AlertTriangle size={16} /></span>
                    No subject is assigned to your teacher account. Contact your administrator before importing a timetable.
                </div>
            )}

            {error && (
                <div className="alert alert-error">
                    <span className="alert-icon"><AlertTriangle size={16} /></span>
                    {error}
                </div>
            )}

            {successMsg && (
                <div className="alert alert-success" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <CircleCheck size={16} />
                        {successMsg}
                    </span>
                    <Link href="/teacher/timetable" className="btn btn-primary btn-sm">
                        View My Timetable <ArrowRight size={14} />
                    </Link>
                </div>
            )}

            <div className="glass-card mb-32">
                <div className="profile-form-row">
                    <div>
                        <h2 style={{ fontSize: '1rem', fontWeight: 600, marginBottom: 8 }}>1. Choose Import Mode</h2>
                        <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginBottom: 12 }}>
                            Existing timetable entries are preserved unless you explicitly choose Replace.
                        </p>
                        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                            <button
                                type="button"
                                className={`btn btn-sm ${mode === 'append' ? 'btn-primary' : 'btn-secondary'}`}
                                onClick={() => handleModeChange('append')}
                            >
                                Add New Entries
                            </button>
                            <button
                                type="button"
                                className={`btn btn-sm ${mode === 'replace' ? 'btn-danger' : 'btn-secondary'}`}
                                onClick={() => handleModeChange('replace')}
                            >
                                Replace Existing Timetable
                            </button>
                        </div>
                    </div>

                    <div>
                        <h2 style={{ fontSize: '1rem', fontWeight: 600, marginBottom: 8 }}>2. Select CSV File</h2>
                        <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: 10 }}>
                            Required: <code style={{ fontFamily: 'var(--font-mono)' }}>day,subject,class,division,startTime,endTime</code> · Optional: <code style={{ fontFamily: 'var(--font-mono)' }}>room,subjectCode</code>
                        </p>
                        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                            <input
                                type="file"
                                accept=".csv,text/csv"
                                onChange={handleFileChange}
                                className="input"
                                style={{ flex: 1, minWidth: 220 }}
                            />
                            {fileName && (
                                <span style={{ fontSize: '0.8rem', fontFamily: 'var(--font-mono)', color: 'var(--accent-primary)' }}>
                                    <FileText size={14} /> {fileName}
                                </span>
                            )}
                        </div>
                    </div>
                </div>

                <div className="input-group mt-16">
                    <label htmlFor="csv-paste">Or paste CSV content directly</label>
                    <textarea
                        id="csv-paste"
                        className="input"
                        rows={6}
                        style={{ fontFamily: 'var(--font-mono)', fontSize: '0.82rem' }}
                        placeholder={assignedTemplate}
                        value={csvText}
                        onChange={(e) => setCsvText(e.target.value)}
                    />
                </div>

                <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
                    <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => runPreview(csvText, mode)}
                        disabled={previewing || !csvText.trim()}
                    >
                        <Upload size={15} />
                        {previewing ? 'Validating...' : 'Validate & Preview'}
                    </button>
                </div>
            </div>

            {headerError && (
                <div className="alert alert-error mb-32">
                    <span className="alert-icon"><AlertTriangle size={16} /></span>
                    {headerError}
                </div>
            )}

            {summary && previewRows && (
                <div className="glass-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap', marginBottom: 18 }}>
                        <div>
                            <h2 style={{ fontSize: '1.05rem', fontWeight: 600 }}>3. CSV Preview &amp; Validation</h2>
                            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: 4 }}>
                                {summary.total} row(s) parsed · <strong style={{ color: 'var(--accent-success)' }}>{summary.valid} valid</strong> · <strong style={{ color: summary.invalid > 0 ? 'var(--accent-danger)' : 'var(--text-muted)' }}>{summary.invalid} invalid</strong>
                            </p>
                        </div>

                        <button
                            type="button"
                            className="btn btn-primary"
                            onClick={handleConfirmImport}
                            disabled={importing || summary.valid === 0 || summary.invalid > 0 || Boolean(headerError)}
                        >
                            <CircleCheck size={16} />
                            {importing ? 'Saving...' : `Confirm & Save ${summary.valid} Lecture(s)`}
                        </button>
                    </div>

                    {mode === 'replace' && summary.existingCount > 0 && (
                        <div className="alert alert-error" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                                <input
                                    type="checkbox"
                                    checked={confirmReplace}
                                    onChange={(e) => setConfirmReplace(e.target.checked)}
                                />
                                Confirm replacing your {summary.existingCount} existing weekly timetable entry/entries. Historical attendance sessions will not be deleted.
                            </label>
                        </div>
                    )}

                    <div className="data-table-wrap">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th>Row</th>
                                    <th>Day</th>
                                    <th>Subject</th>
                                    <th>Class / Div</th>
                                    <th>Time</th>
                                    <th>Room</th>
                                    <th>Validation</th>
                                </tr>
                            </thead>
                            <tbody>
                                {previewRows.map((r) => (
                                    <tr key={r.rowNumber}>
                                        <td style={{ fontFamily: 'var(--font-mono)' }}>#{r.rowNumber}</td>
                                        <td>{r.day}</td>
                                        <td>
                                            <div style={{ fontWeight: 500 }}>{r.subject || '—'}</div>
                                            {r.subjectCode && (
                                                <div style={{ fontSize: '0.74rem', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
                                                    {r.subjectCode}
                                                </div>
                                            )}
                                        </td>
                                        <td style={{ fontFamily: 'var(--font-mono)' }}>{r.className} / {r.division}</td>
                                        <td style={{ fontFamily: 'var(--font-mono)' }}>{r.startTime} – {r.endTime}</td>
                                        <td>{r.room || '—'}</td>
                                        <td>
                                            {r.valid ? (
                                                <span className="status-badge present">Valid</span>
                                            ) : (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                                    <span className="status-badge absent">
                                                        {r.isDuplicate ? 'Duplicate' : r.isOverlap ? 'Overlap' : 'Invalid'}
                                                    </span>
                                                    {r.errors.map((errMsg, idx) => (
                                                        <span key={idx} style={{ fontSize: '0.78rem', color: 'var(--accent-danger)' }}>
                                                            {errMsg}
                                                        </span>
                                                    ))}
                                                </div>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </div>
    );
}
