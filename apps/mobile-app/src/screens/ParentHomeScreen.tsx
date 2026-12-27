import React from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  AlertCircle,
  Bell,
  BookOpen,
  Bus,
  CheckCircle2,
  CreditCard,
} from 'lucide-react-native';
import { formatInr } from '../services/apiClient';
import { CircularItem, SiblingChild, TransportTripItem } from '../types/models';

export type ParentTabKey = 'Home' | 'Homework' | 'Fees' | 'Bus' | 'Results' | 'Store';

interface Props {
  primaryColor: string;
  child: SiblingChild;
  circulars: CircularItem[];
  tripsToday: TransportTripItem[];
  onNavigateTab: (tab: ParentTabKey) => void;
}

export function ParentHomeScreen({
  primaryColor,
  child,
  circulars,
  tripsToday,
  onNavigateTab,
}: Props) {
  const activeTrip = tripsToday.find((t) => t.route_id === child.transport_route_id);
  const attendancePct =
    child.attendance.totalMarked > 0
      ? Math.round((child.attendance.presentDays / child.attendance.totalMarked) * 100)
      : 100;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Daily Child Summary Card */}
      <View style={[styles.heroCard, { borderLeftColor: primaryColor }]}>
        <View style={styles.rowBetween}>
          <View>
            <Text style={styles.heroTitle}>{child.full_name}</Text>
            <Text style={styles.heroSub}>
              {child.class_name || 'Class'} &bull; Adm {child.admission_no}
              {child.roll_no ? ` • Roll #${child.roll_no}` : ''}
            </Text>
          </View>
          <View
            style={[
              styles.statusBadge,
              {
                backgroundColor:
                  child.attendance.todayStatus === 'ABSENT' ? '#FEE2E2' : '#DCFCE7',
              },
            ]}
          >
            <Text
              style={[
                styles.statusText,
                {
                  color:
                    child.attendance.todayStatus === 'ABSENT' ? '#B91C1C' : '#15803D',
                },
              ]}
            >
              {child.attendance.todayStatus || 'PRESENT'} ({attendancePct}%)
            </Text>
          </View>
        </View>

        <View style={styles.quickGrid}>
          <TouchableOpacity
            style={styles.quickCard}
            onPress={() => onNavigateTab('Homework')}
          >
            <BookOpen size={18} color={primaryColor} />
            <Text style={styles.quickVal}>{child.unacknowledgedHomeworkCount}</Text>
            <Text style={styles.quickLabel}>Pending HW</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.quickCard}
            onPress={() => onNavigateTab('Fees')}
          >
            <CreditCard
              size={18}
              color={child.fees.overduePaise > 0 ? '#DC2626' : '#059669'}
            />
            <Text
              style={[
                styles.quickVal,
                { color: child.fees.overduePaise > 0 ? '#DC2626' : '#059669' },
              ]}
            >
              {child.fees.pendingPaise > 0
                ? formatInr(child.fees.pendingPaise)
                : 'Paid'}
            </Text>
            <Text style={styles.quickLabel}>
              {child.fees.overduePaise > 0 ? 'Fee Overdue' : 'Fee Status'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.quickCard}
            onPress={() => onNavigateTab('Bus')}
          >
            <Bus size={18} color={primaryColor} />
            <Text style={styles.quickVal}>{child.route_code || 'Walk'}</Text>
            <Text style={styles.quickLabel}>
              {activeTrip?.status === 'IN_PROGRESS' ? 'Bus Live' : 'Transport'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Overdue Alert Banner */}
      {child.fees.overduePaise > 0 ? (
        <TouchableOpacity
          style={styles.alertBanner}
          onPress={() => onNavigateTab('Fees')}
        >
          <AlertCircle size={20} color="#B91C1C" />
          <View style={styles.alertTextWrap}>
            <Text style={styles.alertTitle}>
              Overdue Fee Alert: {formatInr(child.fees.overduePaise)}
            </Text>
            <Text style={styles.alertSub}>
              Tap to pay via UPI and unlock Term 1 Report Card PDF.
            </Text>
          </View>
        </TouchableOpacity>
      ) : (
        <View style={styles.okBanner}>
          <CheckCircle2 size={18} color="#15803D" />
          <Text style={styles.okText}>
            All fee quarters cleared for {child.full_name}.
          </Text>
        </View>
      )}

      {/* School Circulars */}
      <View style={styles.sectionHeader}>
        <Bell size={16} color={primaryColor} />
        <Text style={styles.sectionTitle}>School Circulars &amp; Notices</Text>
      </View>

      {circulars.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>No new circulars published today.</Text>
        </View>
      ) : (
        circulars.map((c) => (
          <View key={c.id} style={styles.circularCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.circularTitle}>{c.title}</Text>
              {c.is_pinned && (
                <Text style={[styles.pinnedPill, { color: primaryColor }]}>
                  PINNED
                </Text>
              )}
            </View>
            <Text style={styles.circularBody}>{c.body}</Text>
            <Text style={styles.circularMeta}>
              Published {c.published_at.slice(0, 10)} &bull; {c.target_audience}
            </Text>
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  content: { padding: 16, gap: 12 },
  heroCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderLeftWidth: 5,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  heroTitle: { fontSize: 17, fontWeight: '700', color: '#0F172A' },
  heroSub: { fontSize: 12, color: '#64748B', marginTop: 2 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  statusText: { fontSize: 11, fontWeight: '700' },
  quickGrid: { flexDirection: 'row', gap: 10, marginTop: 14 },
  quickCard: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    gap: 4,
  },
  quickVal: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  quickLabel: { fontSize: 11, color: '#64748B' },
  alertBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 12,
  },
  alertTextWrap: { flex: 1 },
  alertTitle: { fontSize: 13, fontWeight: '700', color: '#991B1B' },
  alertSub: { fontSize: 11, color: '#B91C1C', marginTop: 2 },
  okBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 12,
    padding: 12,
  },
  okText: { fontSize: 12, fontWeight: '600', color: '#166534' },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyText: { fontSize: 12, color: '#64748B' },
  circularCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  circularTitle: { fontSize: 14, fontWeight: '700', color: '#0F172A', flex: 1 },
  pinnedPill: { fontSize: 10, fontWeight: '700' },
  circularBody: { fontSize: 12, color: '#334155', lineHeight: 18 },
  circularMeta: { fontSize: 11, color: '#94A3B8' },
});
