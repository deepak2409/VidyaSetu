import React, { useState } from 'react';
import {
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { CheckCircle2, CreditCard, ShieldAlert } from 'lucide-react-native';
import { apiFetch, formatInr } from '../services/apiClient';
import { FeeInvoiceItem, SiblingChild } from '../types/models';

interface Props {
  primaryColor: string;
  child: SiblingChild;
  onRefreshHome: () => Promise<void>;
}

export function FeesScreen({ primaryColor, child, onRefreshHome }: Props) {
  const [payingId, setPayingId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleUpiCheckout(invoice: FeeInvoiceItem) {
    setPayingId(invoice.id);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const order = await apiFetch<{
        orderId: string;
        amountPaise: number;
        currency: string;
        invoiceNo: string;
      }>(`/fees/invoices/${invoice.id}/create-order`, {
        method: 'POST',
      });

      const rupees = (order.amountPaise / 100).toFixed(2);
      const upiUrl = `upi://pay?pa=vidyasetu@icici&pn=VidyaSetu%20School&tr=${encodeURIComponent(
        order.orderId
      )}&tn=${encodeURIComponent(`Fee ${order.invoiceNo}`)}&am=${rupees}&cu=INR`;

      setStatusMsg(
        `Razorpay Order ${order.orderId} ready (${formatInr(order.amountPaise)}). Launching UPI checkout...`
      );
      const canOpen = await Linking.canOpenURL(upiUrl);
      if (canOpen) {
        await Linking.openURL(upiUrl);
      }
      await onRefreshHome();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to initiate UPI checkout');
    } finally {
      setPayingId(null);
    }
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.summaryCard}>
        <Text style={styles.title}>
          Fee Ledger &bull; {child.full_name} ({child.class_name})
        </Text>
        <View style={styles.summaryRow}>
          <View>
            <Text style={styles.metaLabel}>Total Pending</Text>
            <Text
              style={[
                styles.metaVal,
                { color: child.fees.pendingPaise > 0 ? '#DC2626' : '#15803D' },
              ]}
            >
              {formatInr(child.fees.pendingPaise)}
            </Text>
          </View>
          <View>
            <Text style={styles.metaLabel}>Overdue Amount</Text>
            <Text style={styles.metaVal}>{formatInr(child.fees.overduePaise)}</Text>
          </View>
        </View>
      </View>

      {statusMsg && <Text style={styles.statusBanner}>{statusMsg}</Text>}
      {errorMsg && <Text style={styles.errorBanner}>{errorMsg}</Text>}

      {child.fees.invoices.map((inv) => {
        const isPaid = inv.status === 'PAID';
        const isOverdue = inv.status === 'OVERDUE';

        return (
          <View key={inv.id} style={styles.invoiceCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.invNo}>
                {inv.term_label} &bull; {inv.invoice_no}
              </Text>
              <View
                style={[
                  styles.badge,
                  {
                    backgroundColor: isPaid
                      ? '#DCFCE7'
                      : isOverdue
                      ? '#FEE2E2'
                      : '#FEF3C7',
                  },
                ]}
              >
                <Text
                  style={[
                    styles.badgeText,
                    {
                      color: isPaid
                        ? '#15803D'
                        : isOverdue
                        ? '#B91C1C'
                        : '#92400E',
                    },
                  ]}
                >
                  {inv.status}
                </Text>
              </View>
            </View>

            <Text style={styles.invDesc}>{inv.description}</Text>

            <View style={styles.lineBreakdown}>
              <View style={styles.rowBetween}>
                <Text style={styles.lineText}>Base Fee</Text>
                <Text style={styles.lineVal}>{formatInr(inv.amount_paise)}</Text>
              </View>
              {inv.late_fee_paise > 0 && (
                <View style={styles.rowBetween}>
                  <Text style={styles.lineText}>Late Fee</Text>
                  <Text style={[styles.lineVal, { color: '#DC2626' }]}>
                    +{formatInr(inv.late_fee_paise)}
                  </Text>
                </View>
              )}
              <View style={styles.rowBetween}>
                <Text style={styles.lineText}>Due Date</Text>
                <Text style={styles.lineVal}>{inv.due_date.slice(0, 10)}</Text>
              </View>
            </View>

            <View style={[styles.rowBetween, styles.footer]}>
              <Text style={styles.balanceText}>
                {isPaid
                  ? `Paid ${formatInr(inv.paid_paise)}`
                  : `Payable: ${formatInr(inv.balance_paise)}`}
              </Text>

              {isPaid ? (
                <View style={styles.paidRow}>
                  <CheckCircle2 size={15} color="#15803D" />
                  <Text style={styles.paidLabel}>Receipt Ready</Text>
                </View>
              ) : (
                <TouchableOpacity
                  disabled={payingId === inv.id}
                  onPress={() => void handleUpiCheckout(inv)}
                  style={[
                    styles.payBtn,
                    {
                      backgroundColor: isOverdue ? '#DC2626' : primaryColor,
                    },
                  ]}
                >
                  {isOverdue ? (
                    <ShieldAlert size={14} color="#FFFFFF" />
                  ) : (
                    <CreditCard size={14} color="#FFFFFF" />
                  )}
                  <Text style={styles.payBtnText}>
                    {payingId === inv.id ? 'Creating Order...' : 'Pay via UPI'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F8FAFC' },
  content: { padding: 16, gap: 12 },
  summaryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  title: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  summaryRow: { flexDirection: 'row', gap: 28, marginTop: 10 },
  metaLabel: { fontSize: 11, color: '#64748B' },
  metaVal: { fontSize: 17, fontWeight: '700', color: '#0F172A', marginTop: 2 },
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
  invoiceCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  invNo: { fontSize: 12, fontWeight: '700', color: '#334155' },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  badgeText: { fontSize: 10, fontWeight: '700' },
  invDesc: { fontSize: 13, fontWeight: '600', color: '#0F172A' },
  lineBreakdown: {
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    padding: 10,
    gap: 4,
  },
  lineText: { fontSize: 12, color: '#64748B' },
  lineVal: { fontSize: 12, fontWeight: '600', color: '#0F172A' },
  footer: {
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 10,
  },
  balanceText: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  paidRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  paidLabel: { fontSize: 12, fontWeight: '600', color: '#15803D' },
  payBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  payBtnText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
});
