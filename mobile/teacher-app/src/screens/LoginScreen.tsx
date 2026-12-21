import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { apiRequest, setStoredToken } from '../api/client';
import { COLORS } from '../theme';

export interface TeacherProfile {
    id: string;
    teacherId: string;
    fullName: string;
    email: string;
    department: string;
}

interface LoginResponse {
    token: string;
    teacher: TeacherProfile;
}

export default function LoginScreen({ onLoggedIn }: { onLoggedIn: (t: TeacherProfile) => void }) {
    const [teacherId, setTeacherId] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const handleLogin = async () => {
        setError('');
        setLoading(true);
        try {
            const res = await apiRequest<LoginResponse>('/api/teacher/auth/login', {
                method: 'POST',
                body: JSON.stringify({ teacherId: teacherId.trim(), password }),
            });
            await setStoredToken(res.token);
            onLoggedIn(res.teacher);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Login failed');
        } finally {
            setLoading(false);
        }
    };

    return (
        <View style={styles.container}>
            <View style={styles.card}>
                <Text style={styles.brand}>Attend<Text style={styles.brandAccent}>X</Text> Teacher</Text>
                <Text style={styles.subtitle}>Sign in with your administrator-issued Teacher ID</Text>

                {Boolean(error) && <Text style={styles.error}>{error}</Text>}

                <Text style={styles.label}>Teacher ID</Text>
                <TextInput
                    style={styles.input}
                    placeholder="TCH2026001"
                    placeholderTextColor={COLORS.textMuted}
                    autoCapitalize="characters"
                    value={teacherId}
                    onChangeText={setTeacherId}
                />

                <Text style={styles.label}>Password</Text>
                <TextInput
                    style={styles.input}
                    placeholder="Enter password"
                    placeholderTextColor={COLORS.textMuted}
                    secureTextEntry
                    value={password}
                    onChangeText={setPassword}
                />

                <TouchableOpacity style={styles.button} onPress={handleLogin} disabled={loading}>
                    {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Sign In</Text>}
                </TouchableOpacity>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.bgPrimary, justifyContent: 'center', padding: 20 },
    card: { backgroundColor: COLORS.bgCard, borderRadius: 16, padding: 24, borderWidth: 1, borderColor: COLORS.border },
    brand: { fontSize: 24, fontWeight: '700', color: COLORS.textPrimary },
    brandAccent: { color: COLORS.accentPrimary },
    subtitle: { color: COLORS.textMuted, marginTop: 6, marginBottom: 20, fontSize: 14 },
    label: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '600', marginTop: 12, marginBottom: 6 },
    input: {
        backgroundColor: COLORS.bgSecondary,
        color: COLORS.textPrimary,
        borderWidth: 1,
        borderColor: COLORS.border,
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 11,
        fontSize: 15,
    },
    button: {
        backgroundColor: COLORS.brandNavy,
        borderRadius: 10,
        paddingVertical: 13,
        alignItems: 'center',
        marginTop: 22,
    },
    buttonText: { color: '#fff', fontWeight: '600', fontSize: 15 },
    error: {
        backgroundColor: 'rgba(201,64,64,0.16)',
        color: COLORS.danger,
        padding: 10,
        borderRadius: 8,
        marginBottom: 8,
        fontSize: 13,
    },
});
