import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, Alert, ActivityIndicator } from 'react-native';
import { apiRequest } from '../api/client';
import { COLORS } from '../theme';

interface SessionRow {
    id: string;
    title: string;
    subject?: string;
    status: string;
    attendee_count: number;
    created_at: string;
}

export default function SessionsScreen() {
    const [sessions, setSessions] = useState<SessionRow[]>([]);
    const [loading, setLoading] = useState(true);

    const loadSessions = useCallback(async () => {
        setLoading(true);
        try {
            const res = await apiRequest<{ sessions: SessionRow[] }>('/api/sessions');
            setSessions(res.sessions || []);
        } catch (err) {
            Alert.alert('Error', err instanceof Error ? err.message : 'Failed to load sessions');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadSessions();
    }, [loadSessions]);

    const handleClearAll = () => {
        Alert.alert('Clear All Sessions', `Delete all ${sessions.length} admin sessions?`, [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Clear All',
                style: 'destructive',
                onPress: async () => {
                    try {
                        await apiRequest('/api/sessions', { method: 'DELETE' });
                        loadSessions();
                    } catch (err) {
                        Alert.alert('Error', err instanceof Error ? err.message : 'Failed');
                    }
                },
            },
        ]);
    };

    return (
        <View style={styles.container}>
            <View style={styles.headerRow}>
                <Text style={styles.title}>Admin Sessions ({sessions.length})</Text>
                {sessions.length > 0 && (
                    <TouchableOpacity style={styles.dangerBtn} onPress={handleClearAll}>
                        <Text style={styles.btnText}>Clear All</Text>
                    </TouchableOpacity>
                )}
            </View>

            {loading ? (
                <ActivityIndicator color={COLORS.accentPrimary} style={{ marginTop: 32 }} />
            ) : (
                <FlatList
                    data={sessions}
                    keyExtractor={(item) => item.id}
                    ListEmptyComponent={<Text style={styles.empty}>No sessions found.</Text>}
                    renderItem={({ item }) => (
                        <View style={styles.card}>
                            <View style={styles.cardHead}>
                                <Text style={styles.nameText}>{item.title}</Text>
                                <Text style={styles.badge}>{item.status}</Text>
                            </View>
                            <Text style={styles.metaText}>
                                {item.attendee_count} check-ins · {new Date(item.created_at).toLocaleDateString()}
                            </Text>
                        </View>
                    )}
                />
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.bgPrimary, padding: 16 },
    headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
    title: { color: COLORS.textPrimary, fontSize: 17, fontWeight: '700' },
    dangerBtn: { backgroundColor: COLORS.dangerSolid, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
    btnText: { color: '#fff', fontWeight: '600', fontSize: 13 },
    card: { backgroundColor: COLORS.bgCard, borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: COLORS.border },
    cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    nameText: { color: COLORS.textPrimary, fontSize: 15, fontWeight: '600', flex: 1 },
    badge: { color: COLORS.accentPrimary, fontSize: 12, fontWeight: '700', textTransform: 'capitalize' },
    metaText: { color: COLORS.textMuted, fontSize: 12, marginTop: 6 },
    empty: { color: COLORS.textMuted, textAlign: 'center', marginTop: 40 },
});
