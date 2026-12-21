import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { apiRequest, setStoredToken } from '../api/client';
import { COLORS } from '../theme';

interface LoginResponse {
    token: string;
    user: { id: string; name: string; email: string; role: string };
}

export default function LoginScreen({ onLoggedIn }: { onLoggedIn: (user: LoginResponse['user']) => void }) {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const handleLogin = async () => {
        setError('');
        setLoading(true);
        try {
            const res = await apiRequest<LoginResponse>('/api/auth/login', {
                method: 'POST',
                body: JSON.stringify({ email: email.trim(), password }),
            });
            if (res.user.role !== 'admin') {
                setError('This app is for Administrators only. Please use AttendX Teacher.');
                return;
            }
            await setStoredToken(res.token);
            onLoggedIn(res.user);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Login failed');
        } finally {
            setLoading(false);
        }
    };

    return (
        <View style={styles.container}>
            <View style={styles.card}>
                <Text style={styles.brand}>Attend<Text style={styles.brandAccent}>X</Text> Admin</Text>
                <Text style={styles.subtitle}>Manage students, teachers, and sessions</Text>

                {Boolean(error) && <Text style={styles.error}>{error}</Text>}

                <Text style={styles.label}>Admin Email</Text>
                <TextInput
                    style={styles.input}
                    placeholder="admin@college.edu"
                    placeholderTextColor={COLORS.textMuted}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    value={email}
                    onChangeText={setEmail}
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
