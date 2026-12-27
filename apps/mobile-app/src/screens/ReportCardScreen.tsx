import React, { useState } from 'react';
import {
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  Award,
  Download,
  Lock,
  ShieldAlert,
  Unlock,
} from 'lucide-react-native';
import { API_URL, apiFetch, formatInr } from '../services/apiClient';
import { SiblingChild } from '../types/models';

interface Props {
  primaryColor: string;
  child: SiblingChild;
  onRefreshHome: () => Promise<void>;
}

export function ReportCardScreen({ primaryColor, child, onRefreshHome }: Props) {
  const [unlocking, setUnlocking] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isLocked = child.fees.overduePaise > 0 && !child.fee_lock_override;
  const overdueInvoice = child.fees.invoices.find((i) => i.status === 'OVERDUE');
  const termId =
    child.recentMarks[0]?.term_id || '88888888-8888-4888-8888-888888880001';

  const totalMax = child.recentMarks.reduce((acc, m) => acc + Number(m.max_marks), 0);
  const totalObt = child.recentMarks.reduce(
    (acc, m) => acc + Number(m.marks_obtained),
    0
  );
  const aggregatePct =
    totalMax > 0 ? ((totalObt / totalMax) * 100).toFixed(1) : '0.0';

  async function handleOneTapUpiUnlock() {
    if (!overdueInvoice) return;
    setUnlocking(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const order = await apiFetch<{
        orderId: string;
        amountPaise: number;
        invoiceNo: string;
      }>(`/fees/invoices/${overdueInvoice.id}/create-order`, {
        method: 'POST',
      });
      const rupees = (order.amountPaise / 100).toFixed(2);
      const upiUrl = `upi://pay?pa=vidyasetu@icici&pn=VidyaSetu%20School&tr=${encodeURIComponent(
        order.orderId
      )}&tn=${encodeURIComponent(`Unlock HPC ${order.invoiceNo}`)}&am=${rupees}&cu=INR`;

      setStatusMsg(
        `UPI Order ${order.orderId} created for ${formatInr(
          order.amountPaise
        )}. Complete payment to unlock Report Card.`
      );
      if (await Linking.canOpenURL(upiUrl)) {
        await Linking.openURL(upiUrl);
      }
      await onRefreshHome();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start UPI unlock');
    } finally {
      setUnlocking(false);
    }
  }

  async function handleDownloadPdf() {
    setErrorMsg(null);
    const pdfUrl = `${API_URL}/exams/report-card/${child.id}/${termId}/pdf`;
    setStatusMsg(`Opening NEP 2020 Holistic Progress Card PDF: ${pdfUrl}`);
    if (await Linking.canOpenURL(pdfUrl)) {
      await Linking.openURL(pdfUrl);
    }
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <Text style={styles.heading}>
        NEP 2020 Holistic Progress Card &bull; {child.full_name}
      </Text>

      {statusMsg && <Text style={styles.statusBanner}>{statusMsg}</Text>}
      {errorMsg && <Text style={styles.errorBanner}>{errorMsg}</Text>}

      {isLocked ? (
        <View style={styles.paywallCard}>
          <View style={styles.lockIconCircle}>
            <Lock size={28} color="#B91C1C" />
          </View>
          <Text style={styles.paywallTitle}>Report Card Locked (402 Payment Required)</Text>
          <Text style={styles.paywallDesc}>
            {child.full_name} ({child.class_name}) has an overdue fee balance of{' '}
            <Text style={styles.bold}>{formatInr(child.fees.overduePaise)}</Text>
            {overdueInvoice ? ` (${overdueInvoice.term_label} • ${overdueInvoice.invoice_no})` : ''}.
            Clear overdue fees to unlock Term 1 grades and download the official A4 HPC PDF.
          </Text>

          <TouchableOpacity
            disabled={unlocking || !overdueInvoice}
            onPress={() => void handleOneTapUpiUnlock()}
            style={styles.unlockBtn}
          >
            <Unlock size={16} color="#FFFFFF" />
            <Text style={styles.unlockBtnText}>
              {unlocking
                ? 'Creating UPI Order...'
                : `1-Tap UPI Unlock (${formatInr(child.fees.overduePaise)})`}
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          <View style={[styles.aggregateCard, { borderLeftColor: primaryColor }]}>
            <View style={styles.rowBetween}>
              <View>
                <Text style={styles.aggLabel}>
                  {child.recentMarks[0]?.term_name || 'Term 1 Examination'}
                </Text>
                <Text style={[styles.aggPct, { color: primaryColor }]}>
                  {aggregatePct}% Aggregate
                </Text>
                <Text style={styles.aggSub}>
                  {totalObt} / {totalMax} marks across {child.recentMarks.length} subjects
                </Text>
              </View>
              <Award size={32} color={primaryColor} />
            </View>

            <TouchableOpacity
              onPress={() => void handleDownloadPdf()}
              style={[styles.pdfBtn, { backgroundColor: primaryColor }]}
            >
              <Download size={15} color="#FFFFFF" />
              <Text style={styles.pdfBtnText}>Download NEP 2020 HPC PDF</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.tableCard}>
            <Text style={styles.sectionTitle}>Subject-Wise NEP Performance</Text>
            {child.recentMarks.map((mark, idx) => (
              <View key={`${mark.subject_name}-${idx}`} style={styles.markRow}>
                <View style={styles.flex1}>
                  <Text style={styles.subjectName}>{mark.subject_name}</Text>
                  <Text style={styles.maxText}>Max Marks: {mark.max_marks}</Text>
                </View>
                <View style={styles.scoreCol}>
                  <Text style={styles.scoreVal}>{mark.marks_obtained}</Text>
                  <Text style={[styles.gradePill, { color: primaryColor }]}>
                    {mark.grade || 'A1'}
                  </Text>
                </View>
              </View>
            ))}
            {child.recentMarks.length === 0 && (
              <View style={styles.emptyRow}>
                <ShieldAlert size={16} color="#64748B" />
                <Text style={styles.emptyText}>No published Term 1 marks yet.</Text>
              </View>
            )}
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F8FAFC' },
  content: { padding: 16, gap: 12 },
  heading: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  statusBanner: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    fontSize: 12,
    color: '#065F46',
  },
  errorBanner: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    fontSize: 12,
    color: '#991B1B',
  },
  paywallCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    borderWidth: 1.5,
    borderColor: '#FECACA',
    alignItems: 'center',
    gap: 12,
  },
  lockIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  paywallTitle: { fontSize: 16, fontWeight: '700', color: '#991B1B', textAlign: 'center' },
  paywallDesc: { fontSize: 13, color: '#475569', textAlign: 'center', lineHeight: 19 },
  bold: { fontWeight: '700', color: '#B91C1C' },
  unlockBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#DC2626',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 10,
    marginTop: 4,
  },
  unlockBtnText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  aggregateCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderLeftWidth: 5,
    gap: 12,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  aggLabel: { fontSize: 12, color: '#64748B', fontWeight: '600' },
  aggPct: { fontSize: 22, fontWeight: '700', marginTop: 2 },
  aggSub: { fontSize: 12, color: '#475569', marginTop: 2 },
  pdfBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    borderRadius: 10,
  },
  pdfBtnText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  tableCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: '#0F172A', marginBottom: 8 },
  markRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  flex1: { flex: 1 },
  subjectName: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  maxText: { fontSize: 11, color: '#64748B', marginTop: 2 },
  scoreCol: { alignItems: 'flex-end' },
  scoreVal: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  gradePill: { fontSize: 11, fontWeight: '700', marginTop: 2 },
  emptyRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 12 },
  emptyText: { fontSize: 12, color: '#64748B' },
});
