import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  Award,
  BookOpen,
  Bus,
  CreditCard,
  Home,
  LogOut,
  LucideIcon,
  ShoppingBag,
} from 'lucide-react-native';
import { BusTrackingScreen } from '../screens/BusTrackingScreen';
import { FeesScreen } from '../screens/FeesScreen';
import { HomeworkFeedScreen } from '../screens/HomeworkFeedScreen';
import { ParentHomeScreen, ParentTabKey } from '../screens/ParentHomeScreen';
import { ReportCardScreen } from '../screens/ReportCardScreen';
import { StoreScreen } from '../screens/StoreScreen';
import { apiFetch, getSchoolPrimaryColor } from '../services/apiClient';
import { AuthUser, ParentHomeResponse } from '../types/models';

interface Props {
  user: AuthUser;
  onLogout: () => void;
}

const TABS: Array<{
  key: ParentTabKey;
  label: string;
  Icon: LucideIcon;
}> = [
  { key: 'Home', label: 'Home', Icon: Home },
  { key: 'Homework', label: 'Homework', Icon: BookOpen },
  { key: 'Fees', label: 'Fees', Icon: CreditCard },
  { key: 'Bus', label: 'Bus', Icon: Bus },
  { key: 'Results', label: 'Results', Icon: Award },
  { key: 'Store', label: 'Store', Icon: ShoppingBag },
];

export function ParentAppShell({ user, onLogout }: Props) {
  const [homeData, setHomeData] = useState<ParentHomeResponse | null>(null);
  const [activeChildId, setActiveChildId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ParentTabKey>('Home');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadParentHome = useCallback(async () => {
    setError(null);
    try {
      const data = await apiFetch<ParentHomeResponse>('/parent/home');
      setHomeData(data);
      if (data.children.length > 0 && !activeChildId) {
        setActiveChildId(data.children[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load parent feed');
    } finally {
      setLoading(false);
    }
  }, [activeChildId]);

  useEffect(() => {
    void loadParentHome();
  }, [loadParentHome]);

  const primaryColor = getSchoolPrimaryColor(homeData?.school || null);
  const siblings = homeData?.children || [];
  const activeChild =
    siblings.find((c) => c.id === activeChildId) || siblings[0] || null;

  return (
    <SafeAreaView style={styles.safe}>
      {/* School-Branded Header */}
      <View style={[styles.header, { backgroundColor: primaryColor }]}>
        <View style={styles.headerTop}>
          <View style={styles.flex1}>
            <Text style={styles.schoolName} numberOfLines={1}>
              {homeData?.school?.short_name ||
                homeData?.school?.name ||
                "St. Xavier's Jaipur"}
            </Text>
            <Text style={styles.parentWelcome}>
              Welcome, {user.fullName} &bull; {homeData?.school?.academic_year || '2026-27'}
            </Text>
          </View>
          <TouchableOpacity onPress={onLogout} style={styles.logoutBtn}>
            <LogOut size={16} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        {/* Sibling Switcher (Aarav Class 5-A vs Ananya Class 8-B) */}
        {siblings.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.siblingRow}
          >
            {siblings.map((sib) => {
              const selected = activeChild?.id === sib.id;
              return (
                <TouchableOpacity
                  key={sib.id}
                  onPress={() => setActiveChildId(sib.id)}
                  style={[
                    styles.siblingChip,
                    selected ? styles.siblingChipActive : styles.siblingChipInactive,
                  ]}
                >
                  <Text
                    style={[
                      styles.siblingText,
                      { color: selected ? primaryColor : '#FFFFFF' },
                    ]}
                  >
                    {sib.full_name.split(' ')[0]} &bull; {sib.class_name || 'Class'}
                  </Text>
                  {sib.fees.overduePaise > 0 && <View style={styles.overdueDot} />}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}
      </View>

      {/* Main Content */}
      <View style={styles.body}>
        {loading && (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={primaryColor} />
          </View>
        )}

        {!loading && error && (
          <View style={styles.center}>
            <Text style={styles.errText}>{error}</Text>
            <TouchableOpacity
              onPress={() => void loadParentHome()}
              style={[styles.retryBtn, { backgroundColor: primaryColor }]}
            >
              <Text style={styles.retryText}>Retry</Text>
            </TouchableOpacity>
          </View>
        )}

        {!loading && !error && activeChild && (
          <>
            {activeTab === 'Home' && (
              <ParentHomeScreen
                primaryColor={primaryColor}
                child={activeChild}
                circulars={homeData?.circulars || []}
                tripsToday={homeData?.transportTripsToday || []}
                onNavigateTab={setActiveTab}
              />
            )}
            {activeTab === 'Homework' && (
              <HomeworkFeedScreen
                primaryColor={primaryColor}
                child={activeChild}
              />
            )}
            {activeTab === 'Fees' && (
              <FeesScreen
                primaryColor={primaryColor}
                child={activeChild}
                onRefreshHome={loadParentHome}
              />
            )}
            {activeTab === 'Bus' && (
              <BusTrackingScreen
                primaryColor={primaryColor}
                child={activeChild}
                tripsToday={homeData?.transportTripsToday || []}
              />
            )}
            {activeTab === 'Results' && (
              <ReportCardScreen
                primaryColor={primaryColor}
                child={activeChild}
                onRefreshHome={loadParentHome}
              />
            )}
            {activeTab === 'Store' && (
              <StoreScreen primaryColor={primaryColor} child={activeChild} />
            )}
          </>
        )}
      </View>

      {/* 6-Tab Bottom Bar */}
      <View style={styles.bottomBar}>
        {TABS.map(({ key, label, Icon }) => {
          const active = activeTab === key;
          const color = active ? primaryColor : '#64748B';
          return (
            <TouchableOpacity
              key={key}
              onPress={() => setActiveTab(key)}
              style={styles.tabItem}
            >
              <Icon size={19} color={color} />
              <Text style={[styles.tabLabel, { color, fontWeight: active ? '700' : '500' }]}>
                {label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    gap: 10,
  },
  headerTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  flex1: { flex: 1 },
  schoolName: { fontSize: 17, fontWeight: '700', color: '#FFFFFF' },
  parentWelcome: { fontSize: 12, color: 'rgba(255,255,255,0.85)', marginTop: 2 },
  logoutBtn: {
    padding: 8,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  siblingRow: { gap: 8, paddingTop: 2 },
  siblingChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  siblingChipActive: { backgroundColor: '#FFFFFF' },
  siblingChipInactive: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  siblingText: { fontSize: 12, fontWeight: '700' },
  overdueDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#EF4444',
  },
  body: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, gap: 10 },
  errText: { fontSize: 13, color: '#DC2626', textAlign: 'center' },
  retryBtn: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8 },
  retryText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  bottomBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  tabLabel: { fontSize: 10 },
});
