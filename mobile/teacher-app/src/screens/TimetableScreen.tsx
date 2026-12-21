import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, ScrollView, FlatList, TouchableOpacity, StyleSheet, Alert, ActivityIndicator } from 'react-native';
import { apiRequest } from '../api/client';
import { COLORS } from '../theme';
import type { LectureItem } from './TodayScreen';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

export default function TimetableScreen({ onOpenSession }: { onOpenSession: (sessionId: string) => void }) {
    const [weekly, setWeekly] = useState<Record<string, { date: string; lectures: LectureItem[] }>>({});
    const [selectedDay, setSelectedDay] = useState('Monday');
    const [currentDay, setCurrentDay] = useState('');
    const [loading, setLoading] = useState(true);

    const loadTimetable = useCallback(async () => {
        setLoading(true);
        try {
            const res = await apiRequest<{
                currentDay: string;
                weekly: Record<string, { date: string; lectures: LectureItem[] }>;
            }>('/api/teacher/timetable');
            setWeekly(res.weekly || {});
            setCurrentDay(res.currentDay);
            if (res.currentDay) setSelectedDay(res.currentDay);
        } catch (err) {
            Alert.alert('Error', err instanceof Error ? err.message : 'Failed to load timetable');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadTimetable();
    }, [loadTimetable]);

    const handleStart = async (lecture: LectureItem) => {
        if (lecture.sessionId) {
            onOpenSession(lecture.sessionId);
            return;
        }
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
            Alert.alert('Error', err instanceof Error ? err.message : 'Failed to start session');
        }
    };

    const lectures = weekly[selectedDay]?.lectures || [];

    return (
        <View style={styles.container}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.dayStrip} contentContainerStyle={{ gap: 8 }}>
                {DAYS.map((day) => {
                    const active = day === selectedDay;
                    const isToday = day === currentDay;
                    return (
                        <TouchableOpacity
                            key={day}
                            style={[styles.dayBtn, active && styles.dayBtnActive]}
                            onPress={() => setSelectedDay(day)}
                        >
                            <Text style={[styles.dayText, active && styles.dayTextActive]}>
                                {day.slice(0, 3)}{isToday ? ' •' : ''}
                            </Text>
                        </TouchableOpacity>
                    );
                })}
            </ScrollView>

            {loading ? (
                <ActivityIndicator color={COLORS.accentPrimary} style={{ marginTop: 32 }} />
            ) : (
                <FlatList
                    data={lectures}
                    keyExtractor={(item) => item.occurrenceKey}
                    ListEmptyComponent={<Text style={styles.empty}>No lectures on {selectedDay}.</Text>}
                    renderItem={({ item }) => (
                        <View style={styles.card}>
                            <Text style={styles.subject}>{item.subject}</Text>
                            <Text style={styles.meta}>
                                {item.startTime} – {item.endTime} · {item.className} / Div {item.division}
                                {item.room ? ` · ${item.room}` : ''}
                            </Text>
                            {!item.isCancelled && (
                                <TouchableOpacity style={styles.primaryBtn} onPress={() => handleStart(item)}>
                                    <Text style={styles.btnText}>
                                        {item.sessionId ? 'Open Session' : 'Take Attendance'}
                                    </Text>
                                </TouchableOpacity>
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
    dayStrip: { maxHeight: 46, marginBottom: 14 },
    dayBtn: { backgroundColor: COLORS.bgCard, borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 14, justifyContent: 'center' },
    dayBtnActive: { backgroundColor: COLORS.brandNavy, borderColor: COLORS.accentPrimary },
    dayText: { color: COLORS.textMuted, fontWeight: '600', fontSize: 13 },
    dayTextActive: { color: COLORS.textPrimary },
    card: { backgroundColor: COLORS.bgCard, borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: COLORS.border },
    subject: { color: COLORS.textPrimary, fontSize: 16, fontWeight: '700' },
    meta: { color: COLORS.textMuted, fontSize: 12, marginTop: 4 },
    primaryBtn: { backgroundColor: COLORS.brandNavy, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9, alignSelf: 'flex-start', marginTop: 10 },
    btnText: { color: '#fff', fontWeight: '600', fontSize: 13 },
    empty: { color: COLORS.textMuted, textAlign: 'center', marginTop: 40 },
});
