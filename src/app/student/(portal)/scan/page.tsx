'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Html5Qrcode } from 'html5-qrcode';
import {
    Camera,
    Flashlight,
    RefreshCw,
    QrCode,
    CircleCheck,
    AlertTriangle,
    ArrowRight,
    Sparkles,
} from '@/app/components/Icons';
import { useStudentPortal } from '../layout';
import FaceBiometricModal from '@/app/components/FaceBiometricModal';
import { ensureFaceModelsLoaded } from '@/lib/faceClient';

interface CameraDevice {
    id: string;
    label: string;
}

function getOrCreateDeviceId(): string {
    const key = 'attendx_device_id';
    try {
        let id = window.localStorage.getItem(key);
        if (!id || id.length < 8) {
            id = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
                ? crypto.randomUUID()
                : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
            window.localStorage.setItem(key, id);
        }
        return id;
    } catch {
        return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    }
}

function parseScannedQrValue(rawText: string): { sessionId: string; qrToken: string } | null {
    const trimmed = rawText.trim();
    if (!trimmed) return null;

    // 1. URL format: https://.../attend/<sessionId>?t=<qrToken>
    try {
        const url = new URL(trimmed);
        const match = url.pathname.match(/\/attend\/([^/?#]+)/);
        const qrToken = url.searchParams.get('t') || '';
        if (match && qrToken) {
            return { sessionId: match[1], qrToken };
        }
    } catch {
        // Not a full URL; check relative URL or raw token
    }

    const relMatch = trimmed.match(/\/attend\/([^/?#]+)\?t=([^&\s]+)/);
    if (relMatch) {
        return { sessionId: relMatch[1], qrToken: decodeURIComponent(relMatch[2]) };
    }

    // 2. Raw signed token format: <base64url>.<signature>
    if (/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(trimmed)) {
        try {
            const payload = JSON.parse(atob(trimmed.split('.')[0].replace(/-/g, '+').replace(/_/g, '/')));
            if (payload && payload.sid) {
                return { sessionId: String(payload.sid), qrToken: trimmed };
            }
        } catch { /* ignore */ }
        return { sessionId: '', qrToken: trimmed };
    }

    return null;
}

export default function StudentScanPage() {
    const router = useRouter();
    const { student, backendAuthToken, refreshStudent } = useStudentPortal();

    const scannerRef = useRef<Html5Qrcode | null>(null);
    const submittingLockRef = useRef(false);

    const [cameras, setCameras] = useState<CameraDevice[]>([]);
    const [activeCameraIdx, setActiveCameraIdx] = useState(0);
    const [scanning, setScanning] = useState(false);
    const [torchOn, setTorchOn] = useState(false);
    const [torchSupported, setTorchSupported] = useState(false);
    const [cameraError, setCameraError] = useState('');

    const [manualInput, setManualInput] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [faceModalMode, setFaceModalMode] = useState<'register' | 'verify' | null>(null);
    const [pendingScan, setPendingScan] = useState<{ sessionId: string; qrToken: string } | null>(null);
    const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
    const [markedResult, setMarkedResult] = useState<{
        sessionTitle: string;
        subject: string;
        markedAt: string;
        confidence?: number;
    } | null>(null);

    const showToast = (type: 'success' | 'error', message: string) => {
        setToast({ type, message });
        setTimeout(() => setToast(null), 5000);
    };

    const stopScanner = useCallback(async () => {
        const instance = scannerRef.current;
        if (instance) {
            try {
                if (instance.isScanning) {
                    await instance.stop();
                }
                instance.clear();
            } catch { /* ignore cleanup errors */ }
            scannerRef.current = null;
        }
        setScanning(false);
        setTorchOn(false);
        setTorchSupported(false);
    }, []);

    const submitQrScan = useCallback(async (rawValue: string) => {
        if (submittingLockRef.current) return;
        const parsed = parseScannedQrValue(rawValue);
        if (!parsed) {
            showToast('error', 'Unrecognized QR code. Scan the live QR code displayed by your instructor.');
            return;
        }

        submittingLockRef.current = true;
        setSubmitting(true);

        try {
            await refreshStudent();
            const authRes = await fetch('/api/student/auth/me', { cache: 'no-store' });
            const authJson = await authRes.json().catch(() => ({}));
            const liveToken = authJson.backendAuthToken || backendAuthToken;

            if (!liveToken) {
                showToast('error', 'Your student session expired. Please sign in again.');
                router.push('/student/login');
                return;
            }

            // Release rear QR camera before opening front camera for ML Face ID
            await stopScanner();

            if (!authJson.student?.hasFaceId) {
                showToast(
                    'error',
                    `Face ID is not enrolled for ${authJson.student?.studentId || 'this student'}. Register your Face ID first.`
                );
                return;
            }

            setPendingScan(parsed);
            setFaceModalMode('verify');
        } catch {
            showToast('error', 'Network error while preparing facial verification.');
        } finally {
            setSubmitting(false);
            setTimeout(() => { submittingLockRef.current = false; }, 1000);
        }
    }, [backendAuthToken, refreshStudent, router, stopScanner]);

    const completeMarkWithFaceProof = useCallback(async (biometricProofToken: string, confidence?: number) => {
        if (!pendingScan) return;
        setSubmitting(true);
        try {
            const API_URL = process.env.NEXT_PUBLIC_SECURE_API_URL || 'http://localhost:5000';
            const deviceId = getOrCreateDeviceId();

            const authRes = await fetch('/api/student/auth/me', { cache: 'no-store' });
            const authJson = await authRes.json().catch(() => ({}));
            const liveToken = authJson.backendAuthToken || backendAuthToken;

            if (!liveToken) {
                showToast('error', 'Your student session expired. Please sign in again.');
                router.push('/student/login');
                return;
            }

            const res = await fetch(`${API_URL}/api/v1/attendance/mark`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${liveToken}`,
                },
                body: JSON.stringify({
                    sessionId: pendingScan.sessionId,
                    qrToken: pendingScan.qrToken,
                    deviceId,
                    biometricProofToken,
                }),
            });

            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                showToast('error', data.message || data.error || 'Could not mark attendance.');
                return;
            }

            setPendingScan(null);
            setMarkedResult({
                sessionTitle: data.data?.sessionTitle || 'Attendance Session',
                subject: data.data?.subject || 'General',
                markedAt: data.data?.markedAt || new Date().toISOString(),
                confidence,
            });
            showToast('success', data.message || 'Attendance marked as Present!');
        } catch {
            showToast('error', 'Network error while verifying QR attendance.');
        } finally {
            setSubmitting(false);
        }
    }, [pendingScan, backendAuthToken, router]);

    const startCameraAt = useCallback(async (cameraIdOrFacing: string | { facingMode: string }) => {
        setCameraError('');
        await stopScanner();

        try {
            const qr = new Html5Qrcode('qr-reader-region');
            scannerRef.current = qr;

            await qr.start(
                cameraIdOrFacing,
                { fps: 10, qrbox: { width: 220, height: 220 } },
                (decodedText) => {
                    submitQrScan(decodedText);
                },
                () => { /* ignore per-frame decode misses */ }
            );

            setScanning(true);

            // Check flashlight/torch support
            try {
                const videoEl = document.querySelector('#qr-reader-region video') as HTMLVideoElement | null;
                const stream = videoEl?.srcObject as MediaStream | null;
                const track = stream?.getVideoTracks()?.[0];
                const caps = track?.getCapabilities ? (track.getCapabilities() as MediaTrackCapabilities & { torch?: boolean }) : null;
                setTorchSupported(Boolean(caps?.torch));
            } catch {
                setTorchSupported(false);
            }
        } catch (err) {
            console.error('Camera start error:', err);
            setCameraError('Camera permission denied or unavailable. Use the manual QR code entry below.');
            setScanning(false);
        }
    }, [stopScanner, submitQrScan]);

    const handleOpenCamera = async () => {
        setCameraError('');
        try {
            const list = await Html5Qrcode.getCameras();
            if (list && list.length > 0) {
                setCameras(list);
                // Prefer rear camera when available
                const rearIdx = list.findIndex((c) => /back|rear|environment/i.test(c.label));
                const idx = rearIdx >= 0 ? rearIdx : 0;
                setActiveCameraIdx(idx);
                await startCameraAt(list[idx].id);
            } else {
                await startCameraAt({ facingMode: 'environment' });
            }
        } catch {
            setCameraError('Unable to access camera. Check browser permissions or use manual QR entry.');
        }
    };

    const handleSwitchCamera = async () => {
        if (cameras.length < 2) return;
        const nextIdx = (activeCameraIdx + 1) % cameras.length;
        setActiveCameraIdx(nextIdx);
        await startCameraAt(cameras[nextIdx].id);
    };

    const handleToggleTorch = async () => {
        try {
            const videoEl = document.querySelector('#qr-reader-region video') as HTMLVideoElement | null;
            const stream = videoEl?.srcObject as MediaStream | null;
            const track = stream?.getVideoTracks()?.[0];
            if (track) {
                const next = !torchOn;
                await track.applyConstraints({
                    advanced: [{ torch: next } as MediaTrackConstraintSet],
                });
                setTorchOn(next);
            }
        } catch {
            showToast('error', 'Flashlight control is not supported on this camera.');
        }
    };

    useEffect(() => {
        ensureFaceModelsLoaded().catch(() => {});
        return () => {
            stopScanner();
        };
    }, [stopScanner]);

    const handleManualSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        await submitQrScan(manualInput);
    };

    const handleOpenFaceRegistration = async () => {
        await stopScanner();
        setFaceModalMode('register');
    };

    return (
        <div style={{ maxWidth: 760, margin: '0 auto' }}>
            <div className="dashboard-header">
                <div>
                    <h1>Scan QR Attendance</h1>
                    <p className="dashboard-user-meta">
                        Signed in as {student?.fullName} ({student?.studentId})
                    </p>
                </div>
                <Link href="/student/dashboard" className="btn btn-secondary btn-sm">
                    Back to Dashboard
                </Link>
            </div>

            {student && !student.hasFaceId && (
                <div className="glass-card mb-32" style={{ borderColor: 'var(--border-accent)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', flex: 1, minWidth: 220 }}>
                            <span style={{ color: 'var(--accent-primary)', marginTop: 2 }}><Sparkles size={24} /></span>
                            <div>
                                <h2 style={{ fontSize: '1rem', fontWeight: 700 }}>Enroll Deep-Learning Face ID</h2>
                                <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                                    Register your face once using 128-D neural facial recognition. Every QR attendance check-in will require live facial verification to prevent proxy attendance.
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            className="btn btn-primary"
                            onClick={handleOpenFaceRegistration}
                        >
                            <Sparkles size={16} />
                            Register Face ID
                        </button>
                    </div>
                </div>
            )}

            {markedResult ? (
                <div className="glass-card text-center" style={{ padding: '40px 24px' }}>
                    <div style={{ color: 'var(--accent-primary)', marginBottom: 14 }}>
                        <CircleCheck size={42} />
                    </div>
                    <h2 style={{ fontSize: '1.35rem', fontWeight: 700 }}>Marked Present</h2>
                    <p style={{ color: 'var(--text-secondary)', marginTop: 6 }}>
                        {markedResult.sessionTitle} ({markedResult.subject})
                    </p>
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem', fontFamily: 'var(--font-mono)', marginTop: 8 }}>
                        {student?.studentId} / {new Date(markedResult.markedAt).toLocaleString()}
                        {markedResult.confidence ? ` · Face Match ${markedResult.confidence}%` : ''}
                    </p>
                    <div style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 24, flexWrap: 'wrap' }}>
                        <Link href="/student/dashboard" className="btn btn-primary">
                            View Updated Dashboard
                            <ArrowRight size={15} />
                        </Link>
                        <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => setMarkedResult(null)}
                        >
                            Scan Another Session
                        </button>
                    </div>
                </div>
            ) : (
                <div className="glass-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, gap: 12, flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                            <Camera size={18} color="var(--accent-primary)" />
                            Camera Scanner
                        </div>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            {!scanning ? (
                                <button type="button" className="btn btn-primary btn-sm" onClick={handleOpenCamera}>
                                    <Camera size={15} />
                                    Start Camera
                                </button>
                            ) : (
                                <button type="button" className="btn btn-secondary btn-sm" onClick={stopScanner}>
                                    Stop Camera
                                </button>
                            )}
                            {scanning && cameras.length > 1 && (
                                <button type="button" className="btn btn-secondary btn-sm" onClick={handleSwitchCamera}>
                                    <RefreshCw size={14} />
                                    Switch Camera
                                </button>
                            )}
                            {scanning && torchSupported && (
                                <button
                                    type="button"
                                    className={`btn btn-sm ${torchOn ? 'btn-primary' : 'btn-secondary'}`}
                                    onClick={handleToggleTorch}
                                >
                                    <Flashlight size={14} />
                                    {torchOn ? 'Flashlight On' : 'Flashlight'}
                                </button>
                            )}
                        </div>
                    </div>

                    {cameraError && (
                        <div className="alert alert-error">
                            <span className="alert-icon"><AlertTriangle size={16} /></span>
                            {cameraError}
                        </div>
                    )}

                    <div className="scanner-viewport">
                        <div id="qr-reader-region" style={{ width: '100%' }} />
                        {scanning && (
                            <div className="scanner-frame-overlay">
                                <div className="scanner-reticle" />
                            </div>
                        )}
                        {!scanning && (
                            <div style={{
                                position: 'absolute',
                                inset: 0,
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                justifyContent: 'center',
                                padding: 24,
                                textAlign: 'center',
                                color: '#DDF8E8',
                            }}>
                                <QrCode size={42} color="#D1B1CB" />
                                <p style={{ marginTop: 12, fontSize: '0.9rem' }}>
                                    Click <strong>Start Camera</strong> and point at the session QR code.
                                </p>
                            </div>
                        )}
                    </div>

                    {/* Manual Fallback */}
                    <div style={{ marginTop: 24, paddingTop: 20, borderTop: '1px solid var(--border-secondary)' }}>
                        <h3 style={{ fontSize: '0.92rem', fontWeight: 600, marginBottom: 8 }}>
                            Manual QR Link / Token Entry
                        </h3>
                        <p style={{ fontSize: '0.8125rem', color: 'var(--text-muted)', marginBottom: 12 }}>
                            If your camera is unavailable, paste the scanned QR link or token from your device.
                        </p>
                        <form onSubmit={handleManualSubmit} style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                            <input
                                type="text"
                                className="input"
                                style={{ flex: 1, minWidth: 220, fontFamily: 'var(--font-mono)', fontSize: '0.82rem' }}
                                placeholder="Paste scanned QR link or token..."
                                value={manualInput}
                                onChange={(e) => setManualInput(e.target.value)}
                                required
                            />
                            <button type="submit" className="btn btn-primary" disabled={submitting}>
                                {submitting ? 'Verifying...' : 'Verify & Mark Present'}
                            </button>
                        </form>
                    </div>
                </div>
            )}

            <FaceBiometricModal
                isOpen={faceModalMode !== null}
                mode={faceModalMode || 'verify'}
                sessionId={pendingScan?.sessionId}
                studentName={student?.fullName}
                studentId={student?.studentId}
                onClose={() => {
                    setFaceModalMode(null);
                    setPendingScan(null);
                }}
                onSuccess={async (res) => {
                    const currentMode = faceModalMode;
                    setFaceModalMode(null);
                    if (currentMode === 'register') {
                        await refreshStudent();
                        showToast('success', res.message || 'Face ID enrolled successfully!');
                    } else if (res.biometricProofToken) {
                        await completeMarkWithFaceProof(res.biometricProofToken, res.confidence);
                    }
                }}
            />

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
