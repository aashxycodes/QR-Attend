import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { apiRequest } from '../api/client';
import { COLORS } from '../theme';
import type { StudentProfile } from './LoginScreen';

interface Overview {
    totalClasses: number;
    totalPresent: number;
    totalAbsent: number;
    attendancePercentage: number;
}

interface AttendanceRecord {
    id: string;
    sessionTitle: string;
    subject: string;
    date: string;
    status: 'present' | 'absent';
}

export default function DashboardScreen({
    student,
    onOpenScan,
}: {
    student: StudentProfile;
    onOpenScan: () => void;
}) {
    const [overview, setOverview] = useState<Overview>({
        totalClasses: 0,
        totalPresent: 0,
        totalAbsent: 0,
        attendancePercentage: 0,
    });
    const [records, setRecords] = useState<AttendanceRecord[]>([]);
    const [loading, setLoading] = useState(true);

    const loadData = useCallback(async () => {
        setLoading(true);
        try {
            const res = await apiRequest<{ overview: Overview; records: AttendanceRecord[] }>(
                '/api/student/attendance?page=1&pageSize=8'
            );
            setOverview(res.overview);
            setRecords(res.records || []);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadData();
    }, [loadData]);

    return (
        <View style={styles.container}>
            <View style={styles.heroCard}>
                <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{student.fullName}</Text>
                    <Text style={styles.meta}>
                        {student.studentId} · {student.course} · {student.className} / Div {student.division}
                    </Text>
                </View>
                <TouchableOpacity style={styles.scanBtn} onPress={onOpenScan}>
                    <Text style={styles.scanBtnText}>Scan QR</Text>
                </TouchableOpacity>
            </View>

            <View style={styles.statsGrid}>
                <View style={styles.statCard}>
                    <Text style={styles.statValue}>{overview.totalClasses}</Text>
                    <Text style={styles.statLabel}>Classes</Text>
                </View>
                <View style={styles.statCard}>
                    <Text style={[styles.statValue, { color: COLORS.success }]}>{overview.totalPresent}</Text>
                    <Text style={styles.statLabel}>Present</Text>
                </View>
                <View style={styles.statCard}>
                    <Text style={[styles.statValue, { color: COLORS.danger }]}>{overview.totalAbsent}</Text>
                    <Text style={styles.statLabel}>Absent</Text>
                </View>
                <View style={styles.statCard}>
                    <Text style={[styles.statValue, { color: overview.attendancePercentage >= 75 ? COLORS.accentPrimary : COLORS.danger }]}>
                        {overview.attendancePercentage}%
                    </Text>
                    <Text style={styles.statLabel}>Overall</Text>
                </View>
            </View>

            <Text style={styles.sectionTitle}>Recent Attendance</Text>
            {loading ? (
                <ActivityIndicator color={COLORS.accentPrimary} style={{ marginTop: 24 }} />
            ) : (
                <FlatList
                    data={records}
                    keyExtractor={(item) => item.id}
                    ListEmptyComponent={<Text style={styles.empty}>No classes recorded yet.</Text>}
                    renderItem={({ item }) => (
                        <View style={styles.row}>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.rowTitle}>{item.subject}</Text>
                                <Text style={styles.rowMeta}>{item.date} · {item.sessionTitle}</Text>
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
    heroCard: {
        backgroundColor: COLORS.bgCard,
        borderRadius: 14,
        padding: 16,
        borderWidth: 1,
        borderColor: COLORS.border,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        marginBottom: 14,
    },
    name: { color: COLORS.textPrimary, fontSize: 17, fontWeight: '700' },
    meta: { color: COLORS.textMuted, fontSize: 12, marginTop: 4 },
    scanBtn: { backgroundColor: COLORS.brandNavy, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10 },
    scanBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
    statsGrid: { flexDirection: 'row', gap: 8, marginBottom: 18 },
    statCard: {
        flex: 1,
        backgroundColor: COLORS.bgCard,
        borderRadius: 12,
        padding: 12,
        borderWidth: 1,
        borderColor: COLORS.border,
        alignItems: 'center',
    },
    statValue: { color: COLORS.textPrimary, fontSize: 18, fontWeight: '700' },
    statLabel: { color: COLORS.textMuted, fontSize: 11, marginTop: 2 },
    sectionTitle: { color: COLORS.textPrimary, fontSize: 15, fontWeight: '700', marginBottom: 10 },
    row: {
        backgroundColor: COLORS.bgCard,
        borderRadius: 12,
        padding: 12,
        marginBottom: 8,
        borderWidth: 1,
        borderColor: COLORS.border,
        flexDirection: 'row',
        alignItems: 'center',
    },
    rowTitle: { color: COLORS.textPrimary, fontWeight: '600', fontSize: 14 },
    rowMeta: { color: COLORS.textMuted, fontSize: 12, marginTop: 2 },
    badge: { fontWeight: '700', fontSize: 11 },
    empty: { color: COLORS.textMuted, textAlign: 'center', marginTop: 32 },
});
