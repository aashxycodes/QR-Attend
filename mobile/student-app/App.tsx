import React, { useEffect, useState, useCallback } from 'react';
import { SafeAreaView, View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { apiRequest, clearStoredToken, getStoredToken } from './src/api/client';
import { COLORS } from './src/theme';
import LoginScreen, { type StudentProfile } from './src/screens/LoginScreen';
import DashboardScreen from './src/screens/DashboardScreen';
import ScanScreen from './src/screens/ScanScreen';
import HistoryScreen from './src/screens/HistoryScreen';
import ProfileScreen from './src/screens/ProfileScreen';

type Tab = 'dashboard' | 'scan' | 'history' | 'profile';

export default function App() {
    const [checking, setChecking] = useState(true);
    const [student, setStudent] = useState<StudentProfile | null>(null);
    const [tab, setTab] = useState<Tab>('dashboard');

    const loadStudent = useCallback(async () => {
        try {
            const token = await getStoredToken();
            if (!token) {
                setStudent(null);
                return;
            }
            const res = await apiRequest<{ student: StudentProfile }>('/api/student/auth/me');
            setStudent(res.student);
        } catch {
            await clearStoredToken();
            setStudent(null);
        } finally {
            setChecking(false);
        }
    }, []);

    useEffect(() => {
        loadStudent();
    }, [loadStudent]);

    const handleLogout = async () => {
        await clearStoredToken();
        setStudent(null);
    };

    if (checking) {
        return (
            <View style={styles.center}>
                <ActivityIndicator color={COLORS.accentPrimary} />
            </View>
        );
    }

    if (!student) {
        return (
            <>
                <StatusBar style="light" />
                <LoginScreen onLoggedIn={loadStudent} />
            </>
        );
    }

    return (
        <SafeAreaView style={styles.safe}>
            <StatusBar style="light" />
            <View style={styles.topbar}>
                <Text style={styles.brand}>Attend<Text style={{ color: COLORS.accentPrimary }}>X</Text> Student</Text>
                <Text style={styles.userMeta}>{student.studentId}</Text>
            </View>

            <View style={{ flex: 1 }}>
                {tab === 'dashboard' && <DashboardScreen student={student} onOpenScan={() => setTab('scan')} />}
                {tab === 'scan' && <ScanScreen student={student} onMarked={() => setTab('dashboard')} />}
                {tab === 'history' && <HistoryScreen />}
                {tab === 'profile' && <ProfileScreen student={student} onLogout={handleLogout} />}
            </View>

            <View style={styles.tabBar}>
                {([
                    { key: 'dashboard', label: 'Home' },
                    { key: 'scan', label: 'Scan QR' },
                    { key: 'history', label: 'History' },
                    { key: 'profile', label: 'Profile' },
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
    userMeta: { color: COLORS.accentPrimary, fontSize: 13, fontWeight: '700' },
    tabBar: {
        flexDirection: 'row',
        backgroundColor: COLORS.bgSecondary,
        borderTopWidth: 1,
        borderTopColor: COLORS.border,
        paddingVertical: 8,
        paddingHorizontal: 10,
        gap: 6,
    },
    tabItem: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 10 },
    tabActive: { backgroundColor: COLORS.brandNavy },
    tabText: { color: COLORS.textMuted, fontWeight: '600', fontSize: 12 },
    tabTextActive: { color: COLORS.textPrimary },
});
