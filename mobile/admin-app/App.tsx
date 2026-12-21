import React, { useEffect, useState } from 'react';
import { SafeAreaView, View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { apiRequest, clearStoredToken, getStoredToken } from './src/api/client';
import { COLORS } from './src/theme';
import LoginScreen from './src/screens/LoginScreen';
import StudentsScreen from './src/screens/StudentsScreen';
import TeachersScreen from './src/screens/TeachersScreen';
import SessionsScreen from './src/screens/SessionsScreen';

type Tab = 'students' | 'teachers' | 'sessions';

export default function App() {
    const [checking, setChecking] = useState(true);
    const [user, setUser] = useState<{ name: string; email: string; role: string } | null>(null);
    const [tab, setTab] = useState<Tab>('students');

    useEffect(() => {
        (async () => {
            try {
                const token = await getStoredToken();
                if (!token) return;
                const res = await apiRequest<{ user: { name: string; email: string; role: string } }>('/api/auth/me');
                if (res.user?.role === 'admin') {
                    setUser(res.user);
                }
            } catch {
                await clearStoredToken();
            } finally {
                setChecking(false);
            }
        })();
    }, []);

    const handleLogout = async () => {
        await clearStoredToken();
        setUser(null);
    };

    if (checking) {
        return (
            <View style={styles.center}>
                <ActivityIndicator color={COLORS.accentPrimary} />
            </View>
        );
    }

    if (!user) {
        return (
            <>
                <StatusBar style="light" />
                <LoginScreen onLoggedIn={(u) => setUser(u)} />
            </>
        );
    }

    return (
        <SafeAreaView style={styles.safe}>
            <StatusBar style="light" />
            <View style={styles.topbar}>
                <View>
                    <Text style={styles.brand}>Attend<Text style={{ color: COLORS.accentPrimary }}>X</Text> Admin</Text>
                    <Text style={styles.userMeta}>{user.name}</Text>
                </View>
                <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
                    <Text style={styles.logoutText}>Logout</Text>
                </TouchableOpacity>
            </View>

            <View style={{ flex: 1 }}>
                {tab === 'students' && <StudentsScreen />}
                {tab === 'teachers' && <TeachersScreen />}
                {tab === 'sessions' && <SessionsScreen />}
            </View>

            <View style={styles.tabBar}>
                {(['students', 'teachers', 'sessions'] as Tab[]).map((t) => (
                    <TouchableOpacity
                        key={t}
                        style={[styles.tabItem, tab === t && styles.tabActive]}
                        onPress={() => setTab(t)}
                    >
                        <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>
                            {t.charAt(0).toUpperCase() + t.slice(1)}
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
    tabText: { color: COLORS.textMuted, fontWeight: '600', fontSize: 13 },
    tabTextActive: { color: COLORS.textPrimary },
});
