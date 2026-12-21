import React, { useEffect, useState } from 'react';
import { SafeAreaView, View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { apiRequest, clearStoredToken, getStoredToken } from './src/api/client';
import { COLORS } from './src/theme';
import LoginScreen, { type TeacherProfile } from './src/screens/LoginScreen';
import TodayScreen from './src/screens/TodayScreen';
import TimetableScreen from './src/screens/TimetableScreen';
import HistoryScreen from './src/screens/HistoryScreen';
import LiveSessionScreen from './src/screens/LiveSessionScreen';

type Tab = 'today' | 'timetable' | 'history';

export default function App() {
    const [checking, setChecking] = useState(true);
    const [teacher, setTeacher] = useState<TeacherProfile | null>(null);
    const [tab, setTab] = useState<Tab>('today');
    const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

    useEffect(() => {
        (async () => {
            try {
                const token = await getStoredToken();
                if (!token) return;
                const res = await apiRequest<{ teacher: TeacherProfile }>('/api/teacher/auth/me');
                setTeacher(res.teacher);
            } catch {
                await clearStoredToken();
            } finally {
                setChecking(false);
            }
        })();
    }, []);

    const handleLogout = async () => {
        await clearStoredToken();
        setTeacher(null);
        setActiveSessionId(null);
    };

    if (checking) {
        return (
            <View style={styles.center}>
                <ActivityIndicator color={COLORS.accentPrimary} />
            </View>
        );
    }

    if (!teacher) {
        return (
            <>
                <StatusBar style="light" />
                <LoginScreen onLoggedIn={(t) => setTeacher(t)} />
            </>
        );
    }

    return (
        <SafeAreaView style={styles.safe}>
            <StatusBar style="light" />
            <View style={styles.topbar}>
                <View>
                    <Text style={styles.brand}>Attend<Text style={{ color: COLORS.accentPrimary }}>X</Text> Teacher</Text>
                    <Text style={styles.userMeta}>{teacher.fullName} · {teacher.teacherId}</Text>
                </View>
                <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
                    <Text style={styles.logoutText}>Logout</Text>
                </TouchableOpacity>
            </View>

            <View style={{ flex: 1 }}>
                {activeSessionId ? (
                    <LiveSessionScreen sessionId={activeSessionId} onBack={() => setActiveSessionId(null)} />
                ) : (
                    <>
                        {tab === 'today' && <TodayScreen onOpenSession={setActiveSessionId} />}
                        {tab === 'timetable' && <TimetableScreen onOpenSession={setActiveSessionId} />}
                        {tab === 'history' && <HistoryScreen onOpenSession={setActiveSessionId} />}
                    </>
                )}
            </View>

            {!activeSessionId && (
                <View style={styles.tabBar}>
                    {([
                        { key: 'today', label: "Today's Classes" },
                        { key: 'timetable', label: 'Timetable' },
                        { key: 'history', label: 'History' },
                    ] as Array<{ key: Tab; label: string }>).map((t) => (
                        <TouchableOpacity
                            key={t.key}
                            style={[styles.tabItem, tab === t.key && styles.tabActive]}
                            onPress={() => setTab(t.key)}
                        >
                            <Text style={[styles.tabText, tab === t.key && styles.tabTextActive]}>
                                {t.label}
                            </Text>
                        </TouchableOpacity>
                    ))}
                </View>
            )}
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    center: { flex: 1, backgroundColor: COLORS.bgPrimary, justifyContent: 'center', alignItems: 'center' },
    safe: { flex: 1, backgroundColor: COLORS.bgPrimary },
    topbar: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingVertical: 12,
        backgroundColor: COLORS.bgSecondary,
        borderBottomWidth: 1,
        borderBottomColor: COLORS.border,
    },
    brand: { color: COLORS.textPrimary, fontSize: 18, fontWeight: '700' },
    userMeta: { color: COLORS.textMuted, fontSize: 12 },
    logoutBtn: { backgroundColor: COLORS.bgCard, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: COLORS.border },
    logoutText: { color: COLORS.danger, fontSize: 12, fontWeight: '600' },
    tabBar: {
        flexDirection: 'row',
        backgroundColor: COLORS.bgSecondary,
        borderTopWidth: 1,
        borderTopColor: COLORS.border,
        paddingVertical: 8,
        paddingHorizontal: 10,
        gap: 8,
    },
    tabItem: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 10 },
    tabActive: { backgroundColor: COLORS.brandNavy },
    tabText: { color: COLORS.textMuted, fontWeight: '600', fontSize: 12 },
    tabTextActive: { color: COLORS.textPrimary },
});
