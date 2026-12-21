import React, { useEffect, useState, useCallback } from 'react';
import {
    View,
    Text,
    FlatList,
    TouchableOpacity,
    StyleSheet,
    Alert,
    ActivityIndicator,
} from 'react-native';
import { apiRequest } from '../api/client';
import { COLORS } from '../theme';

export interface LectureItem {
    occurrenceKey: string;
    date: string;
    dayOfWeek: string;
    timetableEntryId: string | null;
    timetableOverrideId: string | null;
    subject: string;
    subjectCode: string;
    className: string;
    division: string;
    startTime: string;
    endTime: string;
    room: string;
    isCancelled: boolean;
    lectureStatus: string;
    attendanceStatus: string;
    sessionId: string | null;
}

export default function TodayScreen({ onOpenSession }: { onOpenSession: (sessionId: string) => void }) {
    const [lectures, setLectures] = useState<LectureItem[]>([]);
    const [selectedDate, setSelectedDate] = useState('');
    const [selectedDay, setSelectedDay] = useState('');
    const [loading, setLoading] = useState(true);
    const [startingKey, setStartingKey] = useState<string | null>(null);

    const loadToday = useCallback(async () => {
        setLoading(true);
        try {
            const res = await apiRequest<{
                selectedDate: string;
                selectedDay: string;
                todayLectures: LectureItem[];
            }>('/api/teacher/timetable');
            setSelectedDate(res.selectedDate);
            setSelectedDay(res.selectedDay);
            setLectures(res.todayLectures || []);
        } catch (err) {
            Alert.alert('Error', err instanceof Error ? err.message : 'Failed to load schedule');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadToday();
    }, [loadToday]);

    const handleTakeAttendance = async (lecture: LectureItem) => {
        if (lecture.sessionId) {
            onOpenSession(lecture.sessionId);
            return;
        }
        setStartingKey(lecture.occurrenceKey);
        try {
            const res = await apiRequest<{ session: { id: string } }>('/api/teacher/sessions/start', {
                method: 'POST',
                body: JSON.stringify({
                    date: lecture.date,
                    timetableEntryId: lecture.timetableEntryId,
                    timetableOverrideId: lecture.timetableOverrideId,
                }),
            });
            onOpenSession(res.session.id);
        } catch (err) {
            Alert.alert('Error', err instanceof Error ? err.message : 'Could not start session');
        } finally {
            setStartingKey(null);
        }
    };

    const handleCancelLecture = (lecture: LectureItem) => {
        if (!lecture.timetableEntryId) return;
        Alert.alert('Cancel Lecture', `Cancel ${lecture.subject} for ${lecture.date} only?`, [
            { text: 'Keep', style: 'cancel' },
            {
                text: 'Cancel Lecture',
                style: 'destructive',
                onPress: async () => {
                    try {
                        await apiRequest('/api/teacher/timetable/overrides', {
                            method: 'POST',
                            body: JSON.stringify({
                                action: 'cancel',
                                overrideDate: lecture.date,
                                timetableEntryId: lecture.timetableEntryId,
                            }),
                        });
                        loadToday();
                    } catch (err) {
                        Alert.alert('Error', err instanceof Error ? err.message : 'Failed');
                    }
                },
            },
        ]);
    };

    return (
        <View style={styles.container}>
            <View style={styles.headRow}>
                <View>
                    <Text style={styles.title}>Today&apos;s Classes</Text>
                    <Text style={styles.meta}>{selectedDay} · {selectedDate}</Text>
                </View>
                <TouchableOpacity style={styles.refreshBtn} onPress={loadToday}>
                    <Text style={styles.refreshText}>Refresh</Text>
                </TouchableOpacity>
            </View>

            {loading ? (
                <ActivityIndicator color={COLORS.accentPrimary} style={{ marginTop: 32 }} />
            ) : (
                <FlatList
                    data={lectures}
                    keyExtractor={(item) => item.occurrenceKey}
                    ListEmptyComponent={<Text style={styles.empty}>No lectures scheduled for today.</Text>}
                    renderItem={({ item }) => (
                        <View style={styles.card}>
                            <View style={styles.cardHead}>
                                <Text style={styles.subject}>{item.subject}</Text>
                                <Text style={[styles.status, { color: item.isCancelled ? COLORS.danger : COLORS.accentPrimary }]}>
                                    {item.lectureStatus.replace('_', ' ')}
                                </Text>
                            </View>
                            <Text style={styles.meta}>
                                {item.startTime} – {item.endTime} · {item.className} / Div {item.division}
                                {item.room ? ` · ${item.room}` : ''}
                            </Text>
                            {!item.isCancelled && (
                                <View style={styles.actions}>
                                    <TouchableOpacity
                                        style={styles.primaryBtn}
                                        onPress={() => handleTakeAttendance(item)}
                                        disabled={startingKey === item.occurrenceKey}
                                    >
                                        <Text style={styles.btnText}>
                                            {startingKey === item.occurrenceKey
                                                ? 'Starting...'
                                                : item.attendanceStatus === 'active'
                                                    ? 'Open Live QR'
                                                    : item.attendanceStatus === 'closed'
                                                        ? 'View Report'
                                                        : 'Take Attendance'}
                                        </Text>
                                    </TouchableOpacity>
                                    {item.timetableEntryId && (
                                        <TouchableOpacity style={styles.cancelBtn} onPress={() => handleCancelLecture(item)}>
                                            <Text style={styles.cancelText}>Cancel</Text>
                                        </TouchableOpacity>
                                    )}
                                </View>
                            )}
                        </View>
                    )}
                />
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.bgPrimary, padding: 16 },
    headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
    title: { color: COLORS.textPrimary, fontSize: 18, fontWeight: '700' },
    meta: { color: COLORS.textMuted, fontSize: 12, marginTop: 4 },
    refreshBtn: { backgroundColor: COLORS.bgCard, borderWidth: 1, borderColor: COLORS.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
    refreshText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
    card: { backgroundColor: COLORS.bgCard, borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: COLORS.border },
    cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    subject: { color: COLORS.textPrimary, fontSize: 16, fontWeight: '700', flex: 1 },
    status: { fontSize: 12, fontWeight: '700', textTransform: 'capitalize' },
    actions: { flexDirection: 'row', gap: 10, marginTop: 12 },
    primaryBtn: { backgroundColor: COLORS.brandNavy, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9 },
    btnText: { color: '#fff', fontWeight: '600', fontSize: 13 },
    cancelBtn: { backgroundColor: 'rgba(201,64,64,0.16)', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9 },
    cancelText: { color: COLORS.danger, fontWeight: '600', fontSize: 13 },
    empty: { color: COLORS.textMuted, textAlign: 'center', marginTop: 40 },
});
