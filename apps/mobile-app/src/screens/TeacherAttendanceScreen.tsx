import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { CheckCircle2, MessageSquare, Send } from 'lucide-react-native';
import { apiFetch } from '../services/apiClient';
import { ClassStudentItem } from '../types/models';

type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'LATE';

interface Props {
  primaryColor: string;
}

const NEXT_STATUS: Record<AttendanceStatus, AttendanceStatus> = {
  PRESENT: 'ABSENT',
  ABSENT: 'LATE',
  LATE: 'PRESENT',
};

const STATUS_STYLE: Record<
  AttendanceStatus,
  { bg: string; fg: string; label: string }
> = {
  PRESENT: { bg: '#DCFCE7', fg: '#15803D', label: 'PRESENT' },
  ABSENT: { bg: '#FEE2E2', fg: '#B91C1C', label: 'ABSENT' },
  LATE: { bg: '#FEF3C7', fg: '#92400E', label: 'LATE' },
};

export function TeacherAttendanceScreen({ primaryColor }: Props) {
  const [students, setStudents] = useState<ClassStudentItem[]>([]);
  const [statusMap, setStatusMap] = useState<Record<string, AttendanceStatus>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const today = new Date().toISOString().slice(0, 10);

  const loadStudents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ students: ClassStudentItem[] }>(
        '/students?limit=100'
      );
      setStudents(res.students);
      const defaults: Record<string, AttendanceStatus> = {};
      for (const st of res.students) {
        defaults[st.id] = 'PRESENT';
      }
      setStatusMap(defaults);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch students');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStudents();
  }, [loadStudents]);

  function cycleStudentStatus(studentId: string) {
    setStatusMap((prev) => {
      const current = prev[studentId] || 'PRESENT';
      return { ...prev, [studentId]: NEXT_STATUS[current] };
    });
  }

  async function handleSubmitAttendance() {
    if (students.length === 0) return;
    const classId = students.find((s) => s.class_id)?.class_id;
    if (!classId) {
      setError('No classId assigned to students');
      return;
    }

    setSubmitting(true);
    setError(null);
    setConfirmation(null);
    try {
      const records = students
        .filter((s) => s.class_id === classId)
        .map((s) => ({
          studentId: s.id,
          status: statusMap[s.id] || 'PRESENT',
        }));

      const res = await apiFetch<{
        markedCount: number;
        absentAlertsQueued: number;
      }>('/attendance/mark', {
        method: 'POST',
        body: JSON.stringify({
          classId,
          date: today,
          records,
        }),
      });

      setConfirmation(
        `Saved attendance for ${res.markedCount} students (${today}). WhatsApp Cloud API utility alerts queued: ${res.absentAlertsQueued}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit attendance');
    } finally {
      setSubmitting(false);
    }
  }

  const absentCount = Object.values(statusMap).filter((s) => s === 'ABSENT').length;

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.topCard}>
        <Text style={styles.title}>Roll Call &bull; {today}</Text>
        <Text style={styles.sub}>
          All students default to Present. Tap a student to cycle Present &rarr; Absent &rarr; Late.
        </Text>
      </View>

      {confirmation && (
        <View style={styles.whatsappBanner}>
          <MessageSquare size={18} color="#15803D" />
          <View style={styles.flex1}>
            <Text style={styles.waTitle}>WhatsApp Alert Dispatch Confirmed</Text>
            <Text style={styles.waSub}>{confirmation}</Text>
          </View>
        </View>
      )}
      {error && <Text style={styles.errorText}>{error}</Text>}

      {loading && <ActivityIndicator size="small" color={primaryColor} />}

      {students.map((st) => {
        const stStatus = statusMap[st.id] || 'PRESENT';
        const badge = STATUS_STYLE[stStatus];
        return (
          <TouchableOpacity
            key={st.id}
            onPress={() => cycleStudentStatus(st.id)}
            style={styles.studentRow}
          >
            <View style={styles.flex1}>
              <Text style={styles.studentName}>
                {st.roll_no ? `#${st.roll_no} ` : ''}
                {st.full_name}
              </Text>
              <Text style={styles.studentMeta}>
                {st.class_name || '-'} &bull; Parent: {st.parent_phone}
              </Text>
            </View>
            <View style={[styles.statusPill, { backgroundColor: badge.bg }]}>
              <Text style={[styles.statusLabel, { color: badge.fg }]}>
                {badge.label}
              </Text>
            </View>
          </TouchableOpacity>
        );
      })}

      <TouchableOpacity
        disabled={submitting || students.length === 0}
        onPress={() => void handleSubmitAttendance()}
        style={[styles.submitBtn, { backgroundColor: primaryColor }]}
      >
        {submitting ? (
          <ActivityIndicator size="small" color="#FFFFFF" />
        ) : (
          <Send size={16} color="#FFFFFF" />
        )}
        <Text style={styles.submitText}>
          {submitting
            ? 'Submitting & Queuing WhatsApp...'
            : `Submit Attendance (${absentCount} Absent Alerts)`}
        </Text>
      </TouchableOpacity>

      <View style={styles.hintRow}>
        <CheckCircle2 size={14} color="#64748B" />
        <Text style={styles.hintText}>
          Absent marks automatically trigger Meta WhatsApp Cloud API parent alerts.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F8FAFC' },
  content: { padding: 16, gap: 10 },
  flex1: { flex: 1 },
  topCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  title: { fontSize: 16, fontWeight: '700', color: '#0F172A' },
  sub: { fontSize: 12, color: '#64748B', marginTop: 2 },
  whatsappBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#86EFAC',
    borderRadius: 12,
    padding: 12,
  },
  waTitle: { fontSize: 13, fontWeight: '700', color: '#166534' },
  waSub: { fontSize: 12, color: '#15803D', marginTop: 2 },
  errorText: { fontSize: 12, color: '#DC2626' },
  studentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  studentName: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  studentMeta: { fontSize: 11, color: '#64748B', marginTop: 2 },
  statusPill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  statusLabel: { fontSize: 11, fontWeight: '700' },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 12,
    marginTop: 4,
  },
  submitText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  hintRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  hintText: { fontSize: 11, color: '#64748B', flex: 1 },
});
