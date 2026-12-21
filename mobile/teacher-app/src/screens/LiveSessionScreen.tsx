import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, Alert, ActivityIndicator } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { apiRequest, STUDENT_SITE_URL } from '../api/client';
import { COLORS } from '../theme';

interface Attendee {
    id: string;
    student_id: string;
    student_name: string;
    status?: string;
    marked_at: string;
}

interface SessionDetail {
    id: string;
    title: string;
    subject?: string;
    description: string;
    status: string;
}

export default function LiveSessionScreen({
    sessionId,
    onBack,
}: {
    sessionId: string;
    onBack: () => void;
}) {
    const [session, setSession] = useState<SessionDetail | null>(null);
    const [attendees, setAttendees] = useState<Attendee[]>([]);
    const [expectedCount, setExpectedCount] = useState(0);
    const [qrToken, setQrToken] = useState('');
    const [qrCountdown, setQrCountdown] = useState(30);
    const [loading, setLoading] = useState(true);
    const [closing, setClosing] = useState(false);

    const loadSession = useCallback(async () => {
        try {
            const res = await apiRequest<{
                session: SessionDetail;
                attendees: Attendee[];
                expectedStudents: Array<{ id: string }>;
            }>(`/api/sessions/${sessionId}`);
            setSession(res.session);
            setAttendees(res.attendees || []);
            setExpectedCount((res.expectedStudents || []).length);
        } catch (err) {
            Alert.alert('Error', err instanceof Error ? err.message : 'Failed to load session');
        } finally {
            setLoading(false);
        }
    }, [sessionId]);

    const loadQr = useCallback(async () => {
        try {
            const res = await apiRequest<{ token: string; rotateIntervalSeconds?: number }>(`/api/sessions/${sessionId}/qr-token`);
            setQrToken(res.token);
            setQrCountdown(res.rotateIntervalSeconds || 30);
        } catch {
            setQrToken('');
        }
    }, [sessionId]);

    useEffect(() => {
        loadSession();
        const poll = setInterval(loadSession, 4000);
        return () => clearInterval(poll);
    }, [loadSession]);

    useEffect(() => {
        if (session?.status !== 'active') return;
        loadQr();
        const rotate = setInterval(loadQr, 30000);
        return () => clearInterval(rotate);
    }, [session?.status, loadQr]);

    useEffect(() => {
        if (session?.status !== 'active') return;
        const tick = setInterval(() => {
            setQrCountdown((prev) => (prev > 1 ? prev - 1 : 1));
        }, 1000);
        return () => clearInterval(tick);
    }, [session?.status]);

    const handleCloseAttendance = () => {
        Alert.alert(
            'Close Attendance?',
            'Stop accepting new QR scans, mark remaining students absent, and generate the final report?',
            [
                { text: 'Keep Open', style: 'cancel' },
                {
                    text: 'Close Attendance',
                    style: 'destructive',
                    onPress: async () => {
                        setClosing(true);
                        try {
                            const res = await apiRequest<{ message: string }>(
                                `/api/teacher/sessions/${sessionId}/close`,
                                { method: 'POST', body: JSON.stringify({ confirm: true }) }
                            );
                            Alert.alert('Session Closed', res.message);
                            loadSession();
                        } catch (err) {
                            Alert.alert('Error', err instanceof Error ? err.message : 'Failed');
                        } finally {
                            setClosing(false);
                        }
                    },
                },
            ]
        );
    };

    if (loading || !session) {
        return (
            <View style={styles.center}>
                <ActivityIndicator color={COLORS.accentPrimary} />
            </View>
        );
    }

    const presentList = attendees.filter((a) => a.status !== 'absent');
    const qrValue = qrToken ? `${STUDENT_SITE_URL}/attend/${sessionId}?t=${encodeURIComponent(qrToken)}` : '';

    return (
        <View style={styles.container}>
            <View style={styles.topRow}>
                <TouchableOpacity onPress={onBack}>
                    <Text style={styles.backText}>← Back</Text>
                </TouchableOpacity>
                {session.status === 'active' && (
                    <TouchableOpacity style={styles.closeBtn} onPress={handleCloseAttendance} disabled={closing}>
                        <Text style={styles.closeText}>{closing ? 'Closing...' : 'Close Attendance'}</Text>
                    </TouchableOpacity>
                )}
            </View>

            <Text style={styles.title}>{session.title}</Text>
            <Text style={styles.meta}>Status: {session.status} · Present: {presentList.length}/{expectedCount || presentList.length}</Text>

            {session.status === 'active' && qrValue ? (
                <View style={styles.qrBox}>
                    <View style={styles.qrFrame}>
                        <QRCode value={qrValue} size={200} />
                    </View>
                    <Text style={styles.rotateText}>QR rotates every 30s · Next refresh in {qrCountdown}s</Text>
                </View>
            ) : (
                <View style={styles.closedBox}>
                    <Text style={styles.closedTitle}>Attendance {session.status}</Text>
                    <Text style={styles.meta}>Scans are closed. Recorded attendance is finalized below.</Text>
                </View>
            )}

            <Text style={styles.sectionTitle}>Attendees ({attendees.length})</Text>
            <FlatList
                data={attendees}
                keyExtractor={(item) => item.id}
                ListEmptyComponent={<Text style={styles.meta}>Waiting for student scans...</Text>}
                renderItem={({ item }) => (
                    <View style={styles.row}>
                        <View>
                            <Text style={styles.rowName}>{item.student_name}</Text>
                            <Text style={styles.rowId}>{item.student_id}</Text>
                        </View>
                        <Text style={[styles.rowStatus, { color: item.status === 'absent' ? COLORS.danger : COLORS.success }]}>
                            {item.status === 'absent' ? 'Absent' : 'Present'}
                        </Text>
                    </View>
                )}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    center: { flex: 1, backgroundColor: COLORS.bgPrimary, justifyContent: 'center', alignItems: 'center' },
    container: { flex: 1, backgroundColor: COLORS.bgPrimary, padding: 16 },
    topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
    backText: { color: COLORS.accentPrimary, fontSize: 15, fontWeight: '600' },
    closeBtn: { backgroundColor: COLORS.dangerSolid, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
    closeText: { color: '#fff', fontWeight: '600', fontSize: 12 },
    title: { color: COLORS.textPrimary, fontSize: 18, fontWeight: '700' },
    meta: { color: COLORS.textMuted, fontSize: 13, marginTop: 4 },
    qrBox: { alignItems: 'center', marginVertical: 16 },
    qrFrame: { backgroundColor: '#fff', padding: 14, borderRadius: 14 },
    rotateText: { color: COLORS.accentPrimary, fontSize: 13, fontWeight: '600', marginTop: 10 },
    closedBox: { backgroundColor: COLORS.bgCard, borderRadius: 12, padding: 16, marginVertical: 14, borderWidth: 1, borderColor: COLORS.border },
    closedTitle: { color: COLORS.textPrimary, fontWeight: '700', fontSize: 15, textTransform: 'capitalize' },
    sectionTitle: { color: COLORS.textPrimary, fontWeight: '700', fontSize: 15, marginBottom: 8 },
    row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: COLORS.border },
    rowName: { color: COLORS.textPrimary, fontWeight: '600', fontSize: 14 },
    rowId: { color: COLORS.textMuted, fontSize: 12 },
    rowStatus: { fontWeight: '700', fontSize: 12 },
});
