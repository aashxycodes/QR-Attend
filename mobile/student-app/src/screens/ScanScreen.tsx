import React, { useState, useRef } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert, ActivityIndicator } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { apiRequest, getOrCreateDeviceId, SECURE_API_URL } from '../api/client';
import { COLORS } from '../theme';
import type { StudentProfile } from './LoginScreen';

function parseQrValue(raw: string): { sessionId: string; qrToken: string } | null {
    const trimmed = raw.trim();
    const match = trimmed.match(/\/attend\/([^/?#]+)\?t=([^&\s]+)/);
    if (match) {
        return { sessionId: match[1], qrToken: decodeURIComponent(match[2]) };
    }
    if (/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(trimmed)) {
        return { sessionId: '', qrToken: trimmed };
    }
    return null;
}

export default function ScanScreen({
    student,
    onMarked,
}: {
    student: StudentProfile;
    onMarked: () => void;
}) {
    const [permission, requestPermission] = useCameraPermissions();
    const [scanning, setScanning] = useState(true);
    const [manualToken, setManualToken] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const lockRef = useRef(false);

    const submitQr = async (rawValue: string) => {
        if (lockRef.current) return;
        const parsed = parseQrValue(rawValue);
        if (!parsed) {
            Alert.alert('Invalid QR', 'Scan the live classroom QR code displayed by your teacher.');
            return;
        }

        lockRef.current = true;
        setSubmitting(true);
        setScanning(false);

        try {
            const authRes = await apiRequest<{ backendAuthToken: string }>('/api/student/auth/me');
            const deviceId = await getOrCreateDeviceId();

            const res = await fetch(`${SECURE_API_URL}/api/v1/attendance/mark`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${authRes.backendAuthToken}`,
                },
                body: JSON.stringify({
                    sessionId: parsed.sessionId,
                    qrToken: parsed.qrToken,
                    deviceId,
                }),
            });

            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                Alert.alert('Check-in Rejected', data.message || data.error || 'Could not mark attendance.');
                return;
            }

            Alert.alert('Marked Present', `${data.data?.sessionTitle || 'Session'} recorded for ${student.studentId}.`);
            onMarked();
        } catch (err) {
            Alert.alert('Network Error', err instanceof Error ? err.message : 'Failed to connect to backend');
        } finally {
            setSubmitting(false);
            setTimeout(() => { lockRef.current = false; }, 1500);
        }
    };

    if (!permission) {
        return <View style={styles.center}><ActivityIndicator color={COLORS.accentPrimary} /></View>;
    }

    if (!permission.granted) {
        return (
            <View style={styles.center}>
                <Text style={styles.title}>Camera Permission Required</Text>
                <Text style={styles.meta}>Grant camera access to scan classroom QR codes.</Text>
                <TouchableOpacity style={styles.button} onPress={requestPermission}>
                    <Text style={styles.buttonText}>Allow Camera</Text>
                </TouchableOpacity>
            </View>
        );
    }

    return (
        <View style={styles.container}>
            <Text style={styles.title}>Scan Classroom QR</Text>
            <View style={styles.cameraWrap}>
                {scanning ? (
                    <CameraView
                        style={styles.camera}
                        facing="back"
                        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                        onBarcodeScanned={(event) => submitQr(event.data)}
                    />
                ) : (
                    <View style={styles.cameraPaused}>
                        {submitting ? (
                            <ActivityIndicator color={COLORS.accentPrimary} />
                        ) : (
                            <TouchableOpacity style={styles.button} onPress={() => setScanning(true)}>
                                <Text style={styles.buttonText}>Scan Again</Text>
                            </TouchableOpacity>
                        )}
                    </View>
                )}
            </View>

            <Text style={styles.label}>Manual QR Link / Token Fallback</Text>
            <View style={styles.manualRow}>
                <TextInput
                    style={styles.input}
                    placeholder="Paste QR link or token..."
                    placeholderTextColor={COLORS.textMuted}
                    value={manualToken}
                    onChangeText={setManualToken}
                />
                <TouchableOpacity
                    style={styles.button}
                    onPress={() => submitQr(manualToken)}
                    disabled={submitting || !manualToken.trim()}
                >
                    <Text style={styles.buttonText}>Submit</Text>
                </TouchableOpacity>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    center: { flex: 1, backgroundColor: COLORS.bgPrimary, justifyContent: 'center', alignItems: 'center', padding: 24 },
    container: { flex: 1, backgroundColor: COLORS.bgPrimary, padding: 16 },
    title: { color: COLORS.textPrimary, fontSize: 18, fontWeight: '700', marginBottom: 12 },
    meta: { color: COLORS.textMuted, fontSize: 13, marginVertical: 10, textAlign: 'center' },
    cameraWrap: { height: 320, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: COLORS.border, backgroundColor: '#000' },
    camera: { flex: 1 },
    cameraPaused: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    label: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '600', marginTop: 18, marginBottom: 8 },
    manualRow: { flexDirection: 'row', gap: 8 },
    input: {
        flex: 1,
        backgroundColor: COLORS.bgCard,
        color: COLORS.textPrimary,
        borderWidth: 1,
        borderColor: COLORS.border,
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 10,
    },
    button: { backgroundColor: COLORS.brandNavy, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 11, justifyContent: 'center' },
    buttonText: { color: '#fff', fontWeight: '600', fontSize: 14 },
});
