import React, { useEffect, useState, useCallback } from 'react';
import {
    View,
    Text,
    FlatList,
    TextInput,
    TouchableOpacity,
    StyleSheet,
    Alert,
    Modal,
    ActivityIndicator,
} from 'react-native';
import { apiRequest } from '../api/client';
import { COLORS } from '../theme';

interface TeacherRow {
    id: string;
    teacherId: string;
    fullName: string;
    email: string;
    department: string;
    isActive: boolean;
}

export default function TeachersScreen() {
    const [teachers, setTeachers] = useState<TeacherRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [showAdd, setShowAdd] = useState(false);

    const [teacherId, setTeacherId] = useState('');
    const [fullName, setFullName] = useState('');
    const [email, setEmail] = useState('');
    const [department, setDepartment] = useState('');
    const [password, setPassword] = useState('');

    const loadTeachers = useCallback(async () => {
        setLoading(true);
        try {
            const res = await apiRequest<{ teachers: TeacherRow[] }>('/api/admin/teachers');
            setTeachers(res.teachers || []);
        } catch (err) {
            Alert.alert('Error', err instanceof Error ? err.message : 'Failed to load teachers');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadTeachers();
    }, [loadTeachers]);

    const handleAddTeacher = async () => {
        try {
            await apiRequest('/api/admin/teachers', {
                method: 'POST',
                body: JSON.stringify({ teacherId, fullName, email, department, password }),
            });
            setShowAdd(false);
            setTeacherId('');
            setFullName('');
            setEmail('');
            setDepartment('');
            setPassword('');
            loadTeachers();
        } catch (err) {
            Alert.alert('Error', err instanceof Error ? err.message : 'Could not authorize teacher');
        }
    };

    const toggleActive = async (t: TeacherRow) => {
        try {
            await apiRequest(`/api/admin/teachers/${encodeURIComponent(t.teacherId)}`, {
                method: 'PATCH',
                body: JSON.stringify({ isActive: !t.isActive }),
            });
            loadTeachers();
        } catch (err) {
            Alert.alert('Error', err instanceof Error ? err.message : 'Update failed');
        }
    };

    return (
        <View style={styles.container}>
            <View style={styles.headerRow}>
                <Text style={styles.title}>Authorized Teachers ({teachers.length})</Text>
                <TouchableOpacity style={styles.primaryBtn} onPress={() => setShowAdd(true)}>
                    <Text style={styles.btnText}>+ Authorize</Text>
                </TouchableOpacity>
            </View>

            {loading ? (
                <ActivityIndicator color={COLORS.accentPrimary} style={{ marginTop: 32 }} />
            ) : (
                <FlatList
                    data={teachers}
                    keyExtractor={(item) => item.id}
                    ListEmptyComponent={<Text style={styles.empty}>No teacher accounts created yet.</Text>}
                    renderItem={({ item }) => (
                        <View style={styles.card}>
                            <View style={styles.cardHead}>
                                <Text style={styles.idText}>{item.teacherId}</Text>
                                <Text style={[styles.badge, { color: item.isActive ? COLORS.success : COLORS.danger }]}>
                                    {item.isActive ? 'Active' : 'Disabled'}
                                </Text>
                            </View>
                            <Text style={styles.nameText}>{item.fullName}</Text>
                            <Text style={styles.metaText}>{item.email} {item.department ? `· ${item.department}` : ''}</Text>
                            <View style={{ flexDirection: 'row', marginTop: 10 }}>
                                <TouchableOpacity style={styles.smallBtn} onPress={() => toggleActive(item)}>
                                    <Text style={styles.smallBtnText}>{item.isActive ? 'Disable Account' : 'Enable Account'}</Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    )}
                />
            )}

            <Modal visible={showAdd} transparent animationType="fade">
                <View style={styles.modalBackdrop}>
                    <View style={styles.modalCard}>
                        <Text style={styles.modalTitle}>Authorize Teacher</Text>
                        <TextInput style={styles.modalInput} placeholder="Teacher ID (e.g. TCH2026001)" placeholderTextColor={COLORS.textMuted} value={teacherId} onChangeText={setTeacherId} autoCapitalize="characters" />
                        <TextInput style={styles.modalInput} placeholder="Full Name" placeholderTextColor={COLORS.textMuted} value={fullName} onChangeText={setFullName} />
                        <TextInput style={styles.modalInput} placeholder="Email" placeholderTextColor={COLORS.textMuted} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
                        <TextInput style={styles.modalInput} placeholder="Department" placeholderTextColor={COLORS.textMuted} value={department} onChangeText={setDepartment} />
                        <TextInput style={styles.modalInput} placeholder="Initial Password (min 6 chars)" placeholderTextColor={COLORS.textMuted} value={password} onChangeText={setPassword} secureTextEntry />
                        <View style={styles.modalActions}>
                            <TouchableOpacity style={styles.smallBtn} onPress={() => setShowAdd(false)}>
                                <Text style={styles.smallBtnText}>Cancel</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={styles.primaryBtn} onPress={handleAddTeacher}>
                                <Text style={styles.btnText}>Create</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.bgPrimary, padding: 16 },
    headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
    title: { color: COLORS.textPrimary, fontSize: 17, fontWeight: '700' },
    primaryBtn: { backgroundColor: COLORS.brandNavy, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10 },
    btnText: { color: '#fff', fontWeight: '600', fontSize: 13 },
    card: { backgroundColor: COLORS.bgCard, borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: COLORS.border },
    cardHead: { flexDirection: 'row', justifyContent: 'space-between' },
    idText: { color: COLORS.accentPrimary, fontWeight: '700', fontSize: 13 },
    badge: { fontSize: 12, fontWeight: '700' },
    nameText: { color: COLORS.textPrimary, fontSize: 16, fontWeight: '600', marginTop: 4 },
    metaText: { color: COLORS.textMuted, fontSize: 12, marginTop: 4 },
    smallBtn: { backgroundColor: COLORS.bgSurface, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, borderColor: COLORS.border },
    smallBtnText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
    empty: { color: COLORS.textMuted, textAlign: 'center', marginTop: 40 },
    modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', padding: 20 },
    modalCard: { backgroundColor: COLORS.bgCard, borderRadius: 16, padding: 20, borderWidth: 1, borderColor: COLORS.border },
    modalTitle: { color: COLORS.textPrimary, fontSize: 18, fontWeight: '700', marginBottom: 12 },
    modalInput: {
        backgroundColor: COLORS.bgSecondary,
        color: COLORS.textPrimary,
        borderWidth: 1,
        borderColor: COLORS.border,
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 10,
        marginBottom: 10,
    },
    modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 8 },
});
