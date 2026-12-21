import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { apiRequest } from '../api/client';
import { COLORS } from '../theme';

interface RecordItem {
    id: string;
    sessionTitle: string;
    subject: string;
    date: string;
    status: 'present' | 'absent';
}

export default function HistoryScreen() {
    const [statusFilter, setStatusFilter] = useState<'all' | 'present' | 'absent'>('all');
    const [records, setRecords] = useState<RecordItem[]>([]);
    const [loading, setLoading] = useState(true);

    const loadHistory = useCallback(async () => {
        setLoading(true);
        try {
            const res = await apiRequest<{ records: RecordItem[] }>(
                `/api/student/attendance?status=${statusFilter}&page=1&pageSize=50`
            );
            setRecords(res.records || []);
        } finally {
            setLoading(false);
        }
    }, [statusFilter]);

    useEffect(() => {
        loadHistory();
    }, [loadHistory]);

    return (
        <View style={styles.container}>
            <View style={styles.filterRow}>
                {(['all', 'present', 'absent'] as const).map((st) => (
                    <TouchableOpacity
                        key={st}
                        style={[styles.filterBtn, statusFilter === st && styles.filterActive]}
                        onPress={() => setStatusFilter(st)}
                    >
                        <Text style={[styles.filterText, statusFilter === st && styles.filterTextActive]}>
                            {st.toUpperCase()}
                        </Text>
                    </TouchableOpacity>
                ))}
            </View>

            {loading ? (
                <ActivityIndicator color={COLORS.accentPrimary} style={{ marginTop: 32 }} />
            ) : (
                <FlatList
                    data={records}
                    keyExtractor={(item) => item.id}
                    ListEmptyComponent={<Text style={styles.empty}>No attendance records match this filter.</Text>}
                    renderItem={({ item }) => (
                        <View style={styles.row}>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.subject}>{item.subject}</Text>
                                <Text style={styles.meta}>{item.date} · {item.sessionTitle}</Text>
                            </View>
                            <Text style={[styles.badge, { color: item.status === 'present' ? COLORS.success : COLORS.danger }]}>
                                {item.status.toUpperCase()}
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
    filterRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
    filterBtn: { flex: 1, backgroundColor: COLORS.bgCard, borderRadius: 10, paddingVertical: 9, alignItems: 'center', borderWidth: 1, borderColor: COLORS.border },
    filterActive: { backgroundColor: COLORS.brandNavy, borderColor: COLORS.accentPrimary },
    filterText: { color: COLORS.textMuted, fontSize: 12, fontWeight: '700' },
    filterTextActive: { color: COLORS.textPrimary },
    row: { backgroundColor: COLORS.bgCard, borderRadius: 12, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: COLORS.border, flexDirection: 'row', alignItems: 'center' },
    subject: { color: COLORS.textPrimary, fontWeight: '600', fontSize: 14 },
    meta: { color: COLORS.textMuted, fontSize: 12, marginTop: 2 },
    badge: { fontWeight: '700', fontSize: 11 },
    empty: { color: COLORS.textMuted, textAlign: 'center', marginTop: 32 },
});
