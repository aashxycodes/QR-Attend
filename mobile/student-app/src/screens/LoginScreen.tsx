import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { apiRequest, setStoredToken } from '../api/client';
import { COLORS } from '../theme';

export interface StudentProfile {
    studentId: string;
    fullName: string;
    className: string;
    division: string;
    department: string;
    course: string;
    email: string;
    hasFaceId?: boolean;
}

interface AuthResponse {
    token: string;
    student: StudentProfile;
}

export default function LoginScreen({ onLoggedIn }: { onLoggedIn: () => void }) {
    const [isRegister, setIsRegister] = useState(false);
    const [studentId, setStudentId] = useState('');
    const [fullName, setFullName] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const handleSubmit = async () => {
        setError('');
        setLoading(true);
        try {
            const endpoint = isRegister ? '/api/student/auth/register' : '/api/student/auth/login';
            const body = isRegister
                ? { studentId: studentId.trim(), fullName: fullName.trim(), password, confirmPassword }
                : { studentId: studentId.trim(), password, rememberMe: true };

            const res = await apiRequest<AuthResponse>(endpoint, {
                method: 'POST',
                body: JSON.stringify(body),
            });
            await setStoredToken(res.token);
            onLoggedIn();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Authentication failed');
        } finally {
            setLoading(false);
        }
    };

    return (
        <View style={styles.container}>
            <View style={styles.card}>
                <Text style={styles.brand}>Attend<Text style={styles.brandAccent}>X</Text> Student</Text>
                <Text style={styles.subtitle}>
                    {isRegister ? 'Activate your pre-registered Student ID' : 'Sign in with your Student ID'}
                </Text>

                {Boolean(error) && <Text style={styles.error}>{error}</Text>}

                <Text style={styles.label}>Student ID</Text>
                <TextInput
                    style={styles.input}
                    placeholder="STU2026001"
                    placeholderTextColor={COLORS.textMuted}
                    autoCapitalize="characters"
                    value={studentId}
                    onChangeText={setStudentId}
                />

                {isRegister && (
                    <>
                        <Text style={styles.label}>Full Name (must match registry)</Text>
                        <TextInput
                            style={styles.input}
                            placeholder="Aarav Sharma"
                            placeholderTextColor={COLORS.textMuted}
                            value={fullName}
                            onChangeText={setFullName}
                        />
                    </>
                )}

                <Text style={styles.label}>Password</Text>
                <TextInput
                    style={styles.input}
                    placeholder="Minimum 6 characters"
                    placeholderTextColor={COLORS.textMuted}
                    secureTextEntry
                    value={password}
                    onChangeText={setPassword}
                />

                {isRegister && (
                    <>
                        <Text style={styles.label}>Confirm Password</Text>
                        <TextInput
                            style={styles.input}
                            placeholder="Repeat password"
                            placeholderTextColor={COLORS.textMuted}
                            secureTextEntry
                            value={confirmPassword}
                            onChangeText={setConfirmPassword}
                        />
                    </>
                )}

                <TouchableOpacity style={styles.button} onPress={handleSubmit} disabled={loading}>
                    {loading ? (
                        <ActivityIndicator color="#fff" />
                    ) : (
                        <Text style={styles.buttonText}>{isRegister ? 'Activate Account' : 'Sign In'}</Text>
                    )}
                </TouchableOpacity>

                <TouchableOpacity style={styles.toggleBtn} onPress={() => { setIsRegister(!isRegister); setError(''); }}>
                    <Text style={styles.toggleText}>
                        {isRegister ? 'Already activated? Sign In' : 'First time here? Activate Account'}
                    </Text>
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
    toggleBtn: { alignItems: 'center', marginTop: 16 },
    toggleText: { color: COLORS.accentPrimary, fontSize: 13, fontWeight: '600' },
    error: {
        backgroundColor: 'rgba(201,64,64,0.16)',
        color: COLORS.danger,
        padding: 10,
        borderRadius: 8,
        marginBottom: 8,
        fontSize: 13,
    },
});
