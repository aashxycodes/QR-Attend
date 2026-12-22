'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Camera, CircleCheck, AlertTriangle, X, Sparkles } from './Icons';
import { analyzeFaceFrame, areDescriptorsConsistent, averageDescriptors, ensureFaceModelsLoaded } from '@/lib/faceClient';

interface FaceBiometricModalProps {
    isOpen: boolean;
    mode: 'register' | 'verify';
    sessionId?: string;
    studentName?: string;
    studentId?: string;
    onClose: () => void;
    onSuccess: (result: {
        biometricProofToken?: string;
        confidence?: number;
        message?: string;
    }) => void;
}

export default function FaceBiometricModal({
    isOpen,
    mode,
    sessionId,
    studentName,
    studentId,
    onClose,
    onSuccess,
}: FaceBiometricModalProps) {
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const submittingRef = useRef(false);
    const onSuccessRef = useRef(onSuccess);
    onSuccessRef.current = onSuccess;

    const [stageText, setStageText] = useState('Loading deep-learning face models...');
    const [subText, setSubText] = useState('First load downloads neural weights locally (~7 MB).');
    const [livenessReady, setLivenessReady] = useState(false);
    const [sampleProgress, setSampleProgress] = useState(0);
    const [error, setError] = useState('');
    const [cameraReady, setCameraReady] = useState(false);
    const [scanCycle, setScanCycle] = useState(0);
    const captureArmedRef = useRef(mode === 'verify');
    const [captureArmed, setCaptureArmed] = useState(mode === 'verify');

    const stopMedia = useCallback(() => {
        if (timerRef.current) {
            clearInterval(timerRef.current);
            timerRef.current = null;
        }
        if (streamRef.current) {
            streamRef.current.getTracks().forEach((t) => t.stop());
            streamRef.current = null;
        }
        setCameraReady(false);
    }, []);

    useEffect(() => {
        if (!isOpen) {
            stopMedia();
            return;
        }

        let cancelled = false;
        submittingRef.current = false;
        const autoArm = mode === 'verify';
        captureArmedRef.current = autoArm;
        setCaptureArmed(autoArm);
        setError('');
        setLivenessReady(false);
        setSampleProgress(0);
        setStageText('Loading deep-learning face models...');
        setSubText('Preparing face detector, 68-landmark, and ResNet-34 recognizer...');

        const descriptorsCollected: number[][] = [];
        let baselineYaw: number | null = null;
        let minEar = 1;
        let maxEar = 0;
        let livenessConfirmed = false;

        (async () => {
            try {
                setStageText('Starting front camera & loading AI models...');
                setSubText('Allow camera access while neural weights initialize.');

                const [stream] = await Promise.all([
                    navigator.mediaDevices.getUserMedia({
                        video: {
                            facingMode: 'user',
                            width: { ideal: 640 },
                            height: { ideal: 480 },
                        },
                        audio: false,
                    }),
                    ensureFaceModelsLoaded(),
                ]);

                if (cancelled) {
                    stream.getTracks().forEach((t) => t.stop());
                    return;
                }

                streamRef.current = stream;
                if (videoRef.current) {
                    videoRef.current.srcObject = stream;
                    await videoRef.current.play().catch(() => {});
                }
                setCameraReady(true);
                if (!captureArmedRef.current) {
                    setStageText('Ready for permanent Face ID enrollment');
                    setSubText('Ensure ONLY your face is visible in the oval, then click Start Enrollment.');
                } else {
                    setStageText('Look directly at the camera');
                    setSubText('Blink naturally or slightly turn your head to confirm a live face.');
                }

                timerRef.current = setInterval(async () => {
                    if (cancelled || submittingRef.current || !captureArmedRef.current || !videoRef.current) return;

                    try {
                        // Only run heavy ResNet-34 descriptor extraction after liveness passes
                        const analysis = await analyzeFaceFrame(videoRef.current, livenessConfirmed);
                        if (cancelled || submittingRef.current) return;

                        if (analysis.status === 'no_face') {
                            setStageText('No face detected');
                            setSubText('Center your face clearly in good lighting.');
                            return;
                        }
                        if (analysis.status === 'multiple_faces') {
                            setStageText('Multiple faces detected');
                            setSubText('Only one person may be in frame.');
                            return;
                        }
                        if (analysis.status === 'too_small') {
                            setStageText('Move closer to the camera');
                            setSubText('Fill the frame oval clearly.');
                            return;
                        }

                        if (baselineYaw === null) baselineYaw = analysis.noseYawRatio;

                        minEar = Math.min(minEar, analysis.ear);
                        maxEar = Math.max(maxEar, analysis.ear);

                        const blinked = maxEar - minEar >= 0.05;
                        const turnedHead = Math.abs(analysis.noseYawRatio - baselineYaw) >= 0.07;

                        if (!livenessConfirmed) {
                            if (blinked || turnedHead) {
                                livenessConfirmed = true;
                                setLivenessReady(true);
                                setStageText('Liveness confirmed — extracting face ID...');
                            } else {
                                setStageText('Confirming live face...');
                                setSubText('Please blink once or slightly turn your head.');
                            }
                            return;
                        }

                        if (!analysis.descriptor) return;
                        descriptorsCollected.push(analysis.descriptor);
                        const requiredSamples = mode === 'register' ? 4 : 3;
                        setSampleProgress(Math.min(100, Math.round((descriptorsCollected.length / requiredSamples) * 100)));
                        setStageText(
                            mode === 'register'
                                ? `Capturing face encoding (${descriptorsCollected.length}/${requiredSamples})...`
                                : `Verifying 128-D neural facial match (${descriptorsCollected.length}/${requiredSamples})...`
                        );

                        if (descriptorsCollected.length < requiredSamples) {
                            return;
                        }

                        if (!areDescriptorsConsistent(descriptorsCollected, 0.25)) {
                            descriptorsCollected.length = 0;
                            setSampleProgress(0);
                            setStageText('Hold steady looking at the camera');
                            setSubText('Movement or angle changed too much between frames. Recapturing...');
                            return;
                        }

                        submittingRef.current = true;
                        const averaged = averageDescriptors(descriptorsCollected);

                        if (mode === 'register') {
                            const res = await fetch('/api/student/face/register', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                    descriptor: averaged,
                                    livenessPassed: true,
                                }),
                            });
                            const data = await res.json().catch(() => ({}));
                            if (!res.ok) {
                                setError(data.error || 'Could not register Face ID.');
                                captureArmedRef.current = false;
                                setCaptureArmed(false);
                                submittingRef.current = false;
                                descriptorsCollected.length = 0;
                                setSampleProgress(0);
                                return;
                            }
                            stopMedia();
                            onSuccessRef.current({ message: data.message || 'Face ID registered.' });
                        } else {
                            const res = await fetch('/api/student/face/verify', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                    sessionId,
                                    descriptor: averaged,
                                    livenessPassed: true,
                                }),
                            });
                            const data = await res.json().catch(() => ({}));
                            if (!res.ok) {
                                setError(data.error || 'Face did not match registered student.');
                                captureArmedRef.current = false;
                                setCaptureArmed(false);
                                submittingRef.current = false;
                                descriptorsCollected.length = 0;
                                setSampleProgress(0);
                                return;
                            }
                            stopMedia();
                            onSuccessRef.current({
                                biometricProofToken: data.biometricProofToken,
                                confidence: data.confidence,
                            });
                        }
                    } catch (loopErr) {
                        console.error('Face analysis error:', loopErr);
                    }
                }, 280);
            } catch (err) {
                if (!cancelled) {
                    setError(
                        err instanceof Error
                            ? err.message
                            : 'Camera permission denied or face recognition failed to initialize.'
                    );
                }
            }
        })();

        return () => {
            cancelled = true;
            stopMedia();
        };
    }, [isOpen, mode, sessionId, scanCycle, stopMedia]);

    if (!isOpen) return null;

    return (
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
            <div className="modal" style={{ maxWidth: 480 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                    <h2 style={{ marginBottom: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Sparkles size={18} color="var(--accent-primary)" />
                        {mode === 'register' ? 'Enroll Face ID (Deep Learning)' : 'Facial Biometric Verification'}
                    </h2>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close">
                        <X size={16} />
                    </button>
                </div>

                {(studentName || studentId) && (
                    <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: 12 }}>
                        {mode === 'register' ? 'Enrolling permanent Face ID for ' : 'Verifying identity for '}
                        <strong style={{ color: 'var(--text-primary)' }}>
                            {studentName || studentId}
                            {studentId && studentName ? ` (${studentId})` : ''}
                        </strong>
                    </p>
                )}

                {error && (
                    <div className="alert alert-error">
                        <span className="alert-icon"><AlertTriangle size={16} /></span>
                        {error}
                    </div>
                )}

                <div
                    style={{
                        position: 'relative',
                        width: '100%',
                        aspectRatio: '4 / 3',
                        borderRadius: 'var(--radius-lg)',
                        overflow: 'hidden',
                        background: '#000',
                        border: `2px solid ${livenessReady ? 'var(--accent-success)' : 'var(--border-primary)'}`,
                    }}
                >
                    <video
                        ref={videoRef}
                        playsInline
                        muted
                        autoPlay
                        style={{
                            width: '100%',
                            height: '100%',
                            objectFit: 'cover',
                            transform: 'scaleX(-1)',
                            display: cameraReady ? 'block' : 'none',
                        }}
                    />

                    {!cameraReady && (
                        <div style={{
                            position: 'absolute',
                            inset: 0,
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: '#DDF8E8',
                            gap: 10,
                            padding: 20,
                            textAlign: 'center',
                        }}>
                            <Camera size={34} color="#D1B1CB" />
                            <div className="spinner" />
                        </div>
                    )}

                    {/* Face Oval Guide Overlay */}
                    {cameraReady && (
                        <div style={{
                            position: 'absolute',
                            inset: 0,
                            pointerEvents: 'none',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                        }}>
                            <div style={{
                                width: '54%',
                                height: '76%',
                                borderRadius: '50%',
                                border: `2px dashed ${livenessReady ? 'var(--accent-success)' : 'rgba(209, 177, 203, 0.85)'}`,
                                boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.28)',
                            }} />
                        </div>
                    )}
                </div>

                <div style={{ marginTop: 14 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                        <span style={{ fontWeight: 600, fontSize: '0.92rem', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            {livenessReady && <CircleCheck size={16} color="var(--accent-success)" />}
                            {stageText}
                        </span>
                        {sampleProgress > 0 && (
                            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem', color: 'var(--accent-primary)' }}>
                                {sampleProgress}%
                            </span>
                        )}
                    </div>
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 4 }}>
                        {subText}
                    </p>
                    {sampleProgress > 0 && (
                        <div className="progress-track" style={{ marginTop: 10, height: 6 }}>
                            <div className="progress-fill" style={{ width: `${sampleProgress}%` }} />
                        </div>
                    )}
                </div>

                <div className="modal-actions" style={{ marginTop: 18 }}>
                    <button type="button" className="btn btn-secondary" onClick={onClose}>
                        Cancel
                    </button>
                    {cameraReady && !captureArmed && !error && mode === 'register' && (
                        <button
                            type="button"
                            className="btn btn-primary"
                            onClick={() => {
                                captureArmedRef.current = true;
                                setCaptureArmed(true);
                                setStageText('Confirming live face...');
                                setSubText('Please blink once or slightly turn your head.');
                            }}
                        >
                            Start Enrollment Scan
                        </button>
                    )}
                    {error && (
                        <button
                            type="button"
                            className="btn btn-primary"
                            onClick={() => setScanCycle((c) => c + 1)}
                        >
                            Retry Face Scan
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}
