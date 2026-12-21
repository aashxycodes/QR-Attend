import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { COLORS } from '../theme';
import type { StudentProfile } from './LoginScreen';

export default function ProfileScreen({
    student,
    onLogout,
}: {
    student: StudentProfile;
    onLogout: () => void;
}) {
    return (
        <View style={styles.container}>
            <View style={styles.card}>
                <Text style={styles.name}>{student.fullName}</Text>
                <Text style={styles.id}>{student.studentId}</Text>
                <View style={styles.divider} />
                <Text style={styles.row}>Course: {student.course}</Text>
                <Text style={styles.row}>Department: {student.department}</Text>
                <Text style={styles.row}>Class / Div: {student.className} / {student.division}</Text>
                <Text style={styles.row}>Email: {student.email || '—'}</Text>
                <Text style={styles.row}>
                    Face ID Status: {student.hasFaceId ? 'Enrolled' : 'Not enrolled'}
                </Text>
            </View>

            <TouchableOpacity style={styles.logoutBtn} onPress={onLogout}>
                <Text style={styles.logoutText}>Sign Out</Text>
            </TouchableOpacity>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.bgPrimary, padding: 16 },
    card: { backgroundColor: COLORS.bgCard, borderRadius: 16, padding: 20, borderWidth: 1, borderColor: COLORS.border },
    name: { color: COLORS.textPrimary, fontSize: 20, fontWeight: '700' },
    id: { color: COLORS.accentPrimary, fontSize: 13, fontWeight: '700', marginTop: 4 },
    divider: { height: 1, backgroundColor: COLORS.border, marginVertical: 14 },
    row: { color: COLORS.textSecondary, fontSize: 14, marginBottom: 8 },
    logoutBtn: { backgroundColor: COLORS.dangerSolid, borderRadius: 10, paddingVertical: 13, alignItems: 'center', marginTop: 20 },
    logoutText: { color: '#fff', fontWeight: '700', fontSize: 14 },
});
