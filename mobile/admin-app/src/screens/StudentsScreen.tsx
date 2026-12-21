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

interface StudentRow {
    id: string;
    student_id: string;
    full_name: string;
    class_name: string;
    division: string;
    department: string;
    course: string;
    has_account: boolean;
    has_face_id?: boolean;
    attendance_percentage: number;
}

export default function StudentsScreen() {
    const [students, setStudents] = useState<StudentRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [showAdd, setShowAdd] = useState(false);

    const [studentId, setStudentId] = useState('');
    const [fullName, setFullName] = useState('');
    const [className, setClassName] = useState('');
    const [division, setDivision] = useState('');
    const [department, setDepartment] = useState('');
    const [course, setCourse] = useState('');

    const loadStudents = useCallback(async () => {
        setLoading(true);
        try {
            const res = await apiRequest<{ students: StudentRow[] }>('/api/admin/students');
            setStudents(res.students || []);
        } catch (err) {
            Alert.alert('Error', err instanceof Error ? err.message : 'Failed to load students');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadStudents();
    }, [loadStudents]);

    const handleAddStudent = async () => {
        try {
            await apiRequest('/api/admin/students', {
                method: 'POST',
                body: JSON.stringify({ studentId, fullName, className, division, department, course }),
            });
            setShowAdd(false);
            setStudentId('');
            setFullName('');
            setClassName('');
            setDivision('');
            setDepartment('');
            setCourse('');
            loadStudents();
        } catch (err) {
            Alert.alert('Could not add student', err instanceof Error ? err.message : 'Error');
        }
    };

    const handleResetFace = (sid: string) => {
        Alert.alert('Reset Face ID', `Reset enrolled Face ID for ${sid}?`, [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Reset',
                onPress: async () => {
                    try {
                        const res = await apiRequest<{ message: string }>(
                            `/api/admin/students/${encodeURIComponent(sid)}/reset-face`,
                            { method: 'POST' }
                        );
                        Alert.alert('Done', res.message);
                        loadStudents();
                    } catch (err) {
                        Alert.alert('Error', err instanceof Error ? err.message : 'Failed');
                    }
                },
            },
        ]);
    };

    const handleResetCode = async (sid: string) => {
        try {
            const res = await apiRequest<{ resetCode: string }>(
                `/api/admin/students/${encodeURIComponent(sid)}/reset-code`,
                { method: 'POST' }
            );
            Alert.alert('15-Min Reset Code', `Share code ${res.resetCode} with ${sid}`);
        } catch (err) {
            Alert.alert('Error', err instanceof Error ? err.message : 'Failed');
        }
    };

    const handleClearAll = () => {
        Alert.alert('Clear All Students', `Delete all ${students.length} students permanently?`, [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Clear All',
                style: 'destructive',
                onPress: async () => {
                    try {
                        await apiRequest('/api/admin/students', { method: 'DELETE' });
                        loadStudents();
                    } catch (err) {
                        Alert.alert('Error', err instanceof Error ? err.message : 'Failed');
                    }
                },
            },
        ]);
    };

    const filtered = students.filter((s) => {
        const q = search.trim().toLowerCase();
        if (!q) return true;
        return (
            s.student_id.toLowerCase().includes(q) ||
            s.full_name.toLowerCase().includes(q) ||
            s.class_name.toLowerCase().includes(q)
        );
    });

    return (
        <View style={styles.container}>
            <View style={styles.topRow}>
                <TextInput
                    style={styles.searchInput}
                    placeholder="Search ID, name, class..."
                    placeholderTextColor={COLORS.textMuted}
                    value={search}
                    onChangeText={setSearch}
                />
                <TouchableOpacity style={styles.primaryBtn} onPress={() => setShowAdd(true)}>
                    <Text style={styles.btnText}>+ Add</Text>
                </TouchableOpacity>
                {students.length > 0 && (
                    <TouchableOpacity style={styles.dangerBtn} onPress={handleClearAll}>
                        <Text style={styles.btnText}>Clear</Text>
                    </TouchableOpacity>
                )}
            </View>

            {loading ? (
                <ActivityIndicator color={COLORS.accentPrimary} style={{ marginTop: 32 }} />
            ) : (
                <FlatList
                    data={filtered}
                    keyExtractor={(item) => item.id}
                    contentContainerStyle={{ paddingBottom: 24 }}
                    ListEmptyComponent={<Text style={styles.empty}>No students registered.</Text>}
                    renderItem={({ item }) => (
                        <View style={styles.card}>
                            <View style={styles.cardHead}>
                                <Text style={styles.idText}>{item.student_id}</Text>
                                <Text style={styles.pctText}>{item.attendance_percentage}%</Text>
                            </View>
                            <Text style={styles.nameText}>{item.full_name}</Text>
                            <Text style={styles.metaText}>
                                {item.course} · {item.department} · {item.class_name} / Div {item.division}
                            </Text>
                            <View style={styles.actionsRow}>
                                {item.has_face_id && (
                                    <TouchableOpacity style={styles.smallBtn} onPress={() => handleResetFace(item.student_id)}>
                                        <Text style={styles.smallBtnText}>Reset Face ID</Text>
                                    </TouchableOpacity>
                                )}
                                {item.has_account && (
                                    <TouchableOpacity style={styles.smallBtn} onPress={() => handleResetCode(item.student_id)}>
                                        <Text style={styles.smallBtnText}>Reset Code</Text>
                                    </TouchableOpacity>
                                )}
                            </View>
                        </View>
                    )}
                />
            )}

            <Modal visible={showAdd} transparent animationType="fade">
                <View style={styles.modalBackdrop}>
                    <View style={styles.modalCard}>
                        <Text style={styles.modalTitle}>Add Student</Text>
                        <TextInput style={styles.modalInput} placeholder="Student ID (e.g. STU2026001)" placeholderTextColor={COLORS.textMuted} value={studentId} onChangeText={setStudentId} autoCapitalize="characters" />
                        <TextInput style={styles.modalInput} placeholder="Full Name" placeholderTextColor={COLORS.textMuted} value={fullName} onChangeText={setFullName} />
                        <TextInput style={styles.modalInput} placeholder="Class (e.g. TY)" placeholderTextColor={COLORS.textMuted} value={className} onChangeText={setClassName} />
                        <TextInput style={styles.modalInput} placeholder="Division (e.g. A)" placeholderTextColor={COLORS.textMuted} value={division} onChangeText={setDivision} />
                        <TextInput style={styles.modalInput} placeholder="Department" placeholderTextColor={COLORS.textMuted} value={department} onChangeText={setDepartment} />
                        <TextInput style={styles.modalInput} placeholder="Course" placeholderTextColor={COLORS.textMuted} value={course} onChangeText={setCourse} />
                        <View style={styles.modalActions}>
                            <TouchableOpacity style={styles.smallBtn} onPress={() => setShowAdd(false)}>
                                <Text style={styles.smallBtnText}>Cancel</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={styles.primaryBtn} onPress={handleAddStudent}>
                                <Text style={styles.btnText}>Save</Text>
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
    topRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
    searchInput: {
        flex: 1,
        backgroundColor: COLORS.bgCard,
        color: COLORS.textPrimary,
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 10,
        borderWidth: 1,
        borderColor: COLORS.border,
    },
    primaryBtn: { backgroundColor: COLORS.brandNavy, borderRadius: 10, paddingHorizontal: 14, justifyContent: 'center', paddingVertical: 10 },
    dangerBtn: { backgroundColor: COLORS.dangerSolid, borderRadius: 10, paddingHorizontal: 12, justifyContent: 'center', paddingVertical: 10 },
    btnText: { color: '#fff', fontWeight: '600', fontSize: 13 },
    card: { backgroundColor: COLORS.bgCard, borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: COLORS.border },
    cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    idText: { color: COLORS.accentPrimary, fontWeight: '700', fontSize: 13 },
    pctText: { color: COLORS.textPrimary, fontWeight: '700', fontSize: 14 },
    nameText: { color: COLORS.textPrimary, fontSize: 16, fontWeight: '600', marginTop: 4 },
    metaText: { color: COLORS.textMuted, fontSize: 12, marginTop: 4 },
    actionsRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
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
