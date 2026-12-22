'use client';

import React from 'react';
import type { AssignedSubjectInfo } from '@/lib/authCore';

export interface OverrideModalState {
    mode: 'extra' | 'reschedule' | 'cancel';
    date: string;
    timetableEntryId?: string | null;
    subject: string;
    subjectCode: string;
    className: string;
    division: string;
    startTime: string;
    endTime: string;
    room: string;
    notes: string;
}

interface LectureOverrideModalProps {
    modal: OverrideModalState | null;
    assignedSubject: AssignedSubjectInfo | null;
    classOptions: string[];
    divisionOptions: string[];
    showDateInput?: boolean;
    saving: boolean;
    onChange: (next: OverrideModalState) => void;
    onClose: () => void;
    onSubmit: (e: React.FormEvent) => void;
}

export default function LectureOverrideModal({
    modal,
    assignedSubject,
    classOptions,
    divisionOptions,
    showDateInput = false,
    saving,
    onChange,
    onClose,
    onSubmit,
}: LectureOverrideModalProps) {
    if (!modal) return null;

    const subjectDisplay = assignedSubject
        ? `${assignedSubject.subjectName} (${assignedSubject.subjectCode})`
        : modal.subjectCode
            ? `${modal.subject} (${modal.subjectCode})`
            : modal.subject || 'Not Assigned (Contact Admin)';

    return (
        <div
            className="modal-overlay"
            onClick={(e) => {
                if (e.target === e.currentTarget) onClose();
            }}
        >
            <div className="modal" style={{ maxWidth: 520 }}>
                <h2>
                    {modal.mode === 'extra'
                        ? `Add Extra Lecture (${modal.date})`
                        : modal.mode === 'cancel'
                            ? `Cancel Lecture (${modal.date})`
                            : `Reschedule Lecture (${modal.date})`}
                </h2>
                <form onSubmit={onSubmit}>
                    {showDateInput && (
                        <div className="input-group">
                            <label htmlFor="ov-date">Date (overrides only this date)</label>
                            <input
                                id="ov-date"
                                type="date"
                                className="input"
                                value={modal.date}
                                onChange={(e) => onChange({ ...modal, date: e.target.value })}
                                required
                            />
                        </div>
                    )}

                    {modal.mode === 'cancel' ? (
                        <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', marginTop: 12 }}>
                            Cancel <strong>{subjectDisplay}</strong> ({modal.className} / Div {modal.division}) on{' '}
                            <strong>{modal.date}</strong> only. Your weekly schedule and past attendance records remain intact.
                        </p>
                    ) : (
                        <>
                            <div className="input-group" style={{ marginTop: showDateInput ? 12 : 0 }}>
                                <label htmlFor="ov-assigned-subj">Assigned Subject (Auto-Selected · Read-Only)</label>
                                <input
                                    id="ov-assigned-subj"
                                    className="input"
                                    value={subjectDisplay}
                                    readOnly
                                    disabled
                                    style={{
                                        fontWeight: 600,
                                        color: 'var(--accent-primary)',
                                        opacity: 0.9,
                                    }}
                                />
                            </div>

                            <div className="profile-form-row" style={{ marginTop: 12 }}>
                                <div className="input-group" style={{ marginTop: 0 }}>
                                    <label htmlFor="ov-class">Class</label>
                                    {classOptions.length > 0 ? (
                                        <select
                                            id="ov-class"
                                            className="select"
                                            value={modal.className}
                                            onChange={(e) => onChange({ ...modal, className: e.target.value })}
                                            required
                                        >
                                            <option value="">Select Class</option>
                                            {classOptions.map((c) => (
                                                <option key={c} value={c}>
                                                    {c}
                                                </option>
                                            ))}
                                        </select>
                                    ) : (
                                        <input
                                            id="ov-class"
                                            className="input"
                                            placeholder="e.g. TY"
                                            value={modal.className}
                                            onChange={(e) => onChange({ ...modal, className: e.target.value })}
                                            required
                                        />
                                    )}
                                </div>
                                <div className="input-group" style={{ marginTop: 0 }}>
                                    <label htmlFor="ov-div">Division</label>
                                    {divisionOptions.length > 0 ? (
                                        <select
                                            id="ov-div"
                                            className="select"
                                            value={modal.division}
                                            onChange={(e) => onChange({ ...modal, division: e.target.value })}
                                            required
                                        >
                                            <option value="">Select Division</option>
                                            {divisionOptions.map((d) => (
                                                <option key={d} value={d}>
                                                    {d}
                                                </option>
                                            ))}
                                        </select>
                                    ) : (
                                        <input
                                            id="ov-div"
                                            className="input"
                                            placeholder="e.g. A"
                                            value={modal.division}
                                            onChange={(e) => onChange({ ...modal, division: e.target.value })}
                                            required
                                        />
                                    )}
                                </div>
                            </div>

                            <div className="profile-form-row" style={{ marginTop: 12 }}>
                                <div className="input-group" style={{ marginTop: 0 }}>
                                    <label htmlFor="ov-start">Lecture Start Time</label>
                                    <input
                                        id="ov-start"
                                        type="time"
                                        className="input"
                                        value={modal.startTime}
                                        onChange={(e) => onChange({ ...modal, startTime: e.target.value })}
                                        required
                                    />
                                </div>
                                <div className="input-group" style={{ marginTop: 0 }}>
                                    <label htmlFor="ov-end">Lecture End Time</label>
                                    <input
                                        id="ov-end"
                                        type="time"
                                        className="input"
                                        value={modal.endTime}
                                        onChange={(e) => onChange({ ...modal, endTime: e.target.value })}
                                        required
                                    />
                                </div>
                            </div>

                            <div className="input-group">
                                <label htmlFor="ov-room">Room Number</label>
                                <input
                                    id="ov-room"
                                    className="input"
                                    placeholder="e.g. 204"
                                    value={modal.room}
                                    onChange={(e) => onChange({ ...modal, room: e.target.value })}
                                    required={modal.mode === 'extra'}
                                />
                            </div>
                        </>
                    )}

                    <div className="input-group">
                        <label htmlFor="ov-notes">Notes (optional)</label>
                        <input
                            id="ov-notes"
                            className="input"
                            placeholder="Optional lecture note"
                            value={modal.notes}
                            onChange={(e) => onChange({ ...modal, notes: e.target.value })}
                        />
                    </div>

                    <div className="modal-actions">
                        <button type="button" className="btn btn-secondary" onClick={onClose}>
                            Cancel
                        </button>
                        <button
                            type="submit"
                            className="btn btn-primary"
                            disabled={saving || (modal.mode !== 'cancel' && !assignedSubject)}
                        >
                            {saving ? 'Saving...' : 'Save Lecture'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
