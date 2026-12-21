import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, Alert, ActivityIndicator } from 'react-native';
import { apiRequest } from '../api/client';
import { COLORS } from '../theme';

interface HistorySession {
    id: string;
    subject: string;
    className: string;
    division: string;
    date: string;
    status: string;
    presentCount: number;
    absentCount: number;
    attendancePercentage: number;
}

export default function HistoryScreen({ onOpenSession }: { onOpenSession: (sessionId: string) => void }) {
    const [sessions, setSessions] = useState<HistorySession[]>([]);
    const [loading, setLoading] = useState(true);

    const loadHistory = useCallback(async () => {
        setLoading(true);
        try {
            const res = await apiRequest<{ sessions: HistorySession[] }>('/api/teacher/history');
            setSessions(res.sessions || []);
        } catch (err) {
            Alert.alert('Error', err instanceof Error ? err.message : 'Failed to load history');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadHistory();
    }, [loadHistory]);

    return (
        <View style={styles.container}>
            <Text style={styles.title}>Attendance History ({sessions.length})</Text>
            {loading ? (
                <ActivityIndicator color={COLORS.accentPrimary} style={{ marginTop: 32 }} />
            ) : (
                <FlatList
                    data={sessions}
                    keyExtractor={(item) => item.id}
                    ListEmptyComponent={<Text style={styles.empty}>No sessions recorded yet.</Text>}
                    renderItem={({ item }) => (
                        <TouchableOpacity style={styles.card} onPress={() => onOpenSession(item.id)}>
                            <View style={styles.head}>
                                <Text style={styles.subject}>{item.subject}</Text>
                                <Text style={styles.pct}>{item.attendancePercentage}%</Text>
                            </View>
                            <Text style={styles.meta}>
                                {item.date} · {item.className} / Div {item.division} · {item.status}
                            </Text>
                            <Text style={styles.counts}>
                                {item.presentCount} Present · {item.absentCount} Absent
                            </Text>
                        </TouchableOpacity>
                    )}
                />
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.bgPrimary, padding: 16 },
    title: { color: COLORS.textPrimary, fontSize: 18, fontWeight: '700', marginBottom: 14 },
    card: { backgroundColor: COLORS.bgCard, borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: COLORS.border },
    head: { flexDirection: 'row', justifyContent: 'space-between' },
    subject: { color: COLORS.textPrimary, fontSize: 16, fontWeight: '700' },
    pct: { color: COLORS.accentPrimary, fontWeight: '700', fontSize: 15 },
    meta: { color: COLORS.textMuted, fontSize: 12, marginTop: 4 },
    counts: { color: COLORS.textSecondary, fontSize: 12, marginTop: 6, fontWeight: '600' },
    empty: { color: COLORS.textMuted, textAlign: 'center', marginTop: 40 },
});
