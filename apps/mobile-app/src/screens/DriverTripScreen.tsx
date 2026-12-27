import * as Location from 'expo-location';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Bus, CheckCircle2, LogOut, Navigation, Play, Square } from 'lucide-react-native';
import { apiFetch } from '../services/apiClient';
import {
  AuthUser,
  ClassStudentItem,
  TransportRouteItem,
  TransportTripItem,
} from '../types/models';

interface Props {
  user: AuthUser;
  onLogout: () => void;
}

export function DriverTripScreen({ user, onLogout }: Props) {
  const [route, setRoute] = useState<TransportRouteItem | null>(null);
  const [trip, setTrip] = useState<TransportTripItem | null>(null);
  const [students, setStudents] = useState<ClassStudentItem[]>([]);
  const [boardedMap, setBoardedMap] = useState<
    Record<string, 'BOARDED' | 'ALIGHTED' | 'ABSENT'>
  >({});
  const [broadcasting, setBroadcasting] = useState(false);
  const [lastPing, setLastPing] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadDriverData = useCallback(async () => {
    try {
      const [routesRes, stRes] = await Promise.all([
        apiFetch<{ routes: TransportRouteItem[] }>('/transport/routes'),
        apiFetch<{ students: ClassStudentItem[] }>('/students?limit=100'),
      ]);
      const r04 =
        routesRes.routes.find((r) => r.route_code === 'ROUTE-04') ||
        routesRes.routes[0] ||
        null;
      setRoute(r04);
      setStudents(stRes.students);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load route data');
    }
  }, []);

  useEffect(() => {
    void loadDriverData();
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [loadDriverData]);

  const sendGpsPing = useCallback(async (tripId: string) => {
    try {
      let lat = 26.9114 + (Math.random() - 0.5) * 0.002;
      let lon = 75.7445 + (Math.random() - 0.5) * 0.002;

      const perm = await Location.getForegroundPermissionsAsync();
      if (perm.granted) {
        const pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        lat = pos.coords.latitude;
        lon = pos.coords.longitude;
      }

      await apiFetch(`/transport/trips/${tripId}/location`, {
        method: 'POST',
        body: JSON.stringify({ latitude: lat, longitude: lon }),
      });

      setLastPing(`${lat.toFixed(5)}, ${lon.toFixed(5)} @ ${new Date().toLocaleTimeString()}`);
    } catch {
      // Non-fatal GPS tick error
    }
  }, []);

  async function handleStartTrip() {
    if (!route) return;
    setErrorMsg(null);
    try {
      await Location.requestForegroundPermissionsAsync();
      const res = await apiFetch<{ trip: TransportTripItem }>(
        `/transport/routes/${route.id}/trips/start`,
        {
          method: 'POST',
          body: JSON.stringify({ direction: 'MORNING_PICKUP' }),
        }
      );
      setTrip(res.trip);
      setBroadcasting(true);

      await sendGpsPing(res.trip.id);
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = setInterval(() => {
        void sendGpsPing(res.trip.id);
      }, 5000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not start trip');
    }
  }

  async function handleEndTrip() {
    if (!trip) return;
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setBroadcasting(false);
    try {
      const res = await apiFetch<{ trip: TransportTripItem }>(
        `/transport/trips/${trip.id}/complete`,
        { method: 'POST' }
      );
      setTrip(res.trip);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not complete trip');
    }
  }

  async function handleBoarding(
    studentId: string,
    eventType: 'BOARDED' | 'ALIGHTED' | 'ABSENT'
  ) {
    if (!trip) {
      setErrorMsg('Start trip before logging student boarding.');
      return;
    }
    setErrorMsg(null);
    try {
      await apiFetch(`/transport/trips/${trip.id}/boarding`, {
        method: 'POST',
        body: JSON.stringify({
          studentId,
          stopId: route?.stops[0]?.id,
          eventType,
        }),
      });
      setBoardedMap((prev) => ({ ...prev, [studentId]: eventType }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to log boarding');
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <View style={styles.flex1}>
          <Text style={styles.headerTitle}>
            Driver Console &bull; {route?.route_code || 'ROUTE-04'}
          </Text>
          <Text style={styles.headerSub}>
            {user.fullName} &bull; {route?.vehicle_number || 'RJ-14-PB-4024'}
          </Text>
        </View>
        <TouchableOpacity onPress={onLogout} style={styles.logoutBtn}>
          <LogOut size={16} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <View style={styles.rowGap}>
              <Bus size={20} color="#1E40AF" />
              <View>
                <Text style={styles.cardTitle}>
                  {route?.route_name || 'Morning Pickup Trip'}
                </Text>
                <Text style={styles.cardSub}>
                  5-Second Live GPS Broadcaster ({broadcasting ? 'LIVE' : 'IDLE'})
                </Text>
              </View>
            </View>
          </View>

          {lastPing && (
            <View style={styles.pingBanner}>
              <Navigation size={14} color="#15803D" />
              <Text style={styles.pingText}>Last GPS Ping: {lastPing}</Text>
            </View>
          )}

          {!broadcasting ? (
            <TouchableOpacity
              disabled={!route}
              onPress={() => void handleStartTrip()}
              style={styles.startBtn}
            >
              <Play size={16} color="#FFFFFF" />
              <Text style={styles.btnText}>Start Trip &amp; 5s GPS Broadcast</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity onPress={() => void handleEndTrip()} style={styles.stopBtn}>
              <Square size={16} color="#FFFFFF" />
              <Text style={styles.btnText}>Complete Trip &amp; Stop GPS</Text>
            </TouchableOpacity>
          )}
        </View>

        {errorMsg && <Text style={styles.errorText}>{errorMsg}</Text>}

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Student Boarding Checklist</Text>
          {students.map((st) => {
            const event = boardedMap[st.id];
            return (
              <View key={st.id} style={styles.studentRow}>
                <View style={styles.flex1}>
                  <Text style={styles.stName}>{st.full_name}</Text>
                  <Text style={styles.stMeta}>
                    {st.class_name} &bull; {st.admission_no}
                  </Text>
                </View>

                <View style={styles.actionRow}>
                  {(['BOARDED', 'ALIGHTED', 'ABSENT'] as const).map((ev) => {
                    const active = event === ev;
                    return (
                      <TouchableOpacity
                        key={ev}
                        onPress={() => void handleBoarding(st.id, ev)}
                        style={[
                          styles.evBtn,
                          active && styles.evBtnActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.evText,
                            active && styles.evTextActive,
                          ]}
                        >
                          {ev === 'BOARDED' ? 'Board' : ev === 'ALIGHTED' ? 'Drop' : 'Absent'}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            );
          })}
          {trip?.status === 'COMPLETED' && (
            <View style={styles.doneBanner}>
              <CheckCircle2 size={16} color="#15803D" />
              <Text style={styles.doneText}>Trip completed and logged.</Text>
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  flex1: { flex: 1 },
  header: {
    backgroundColor: '#1E40AF',
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerTitle: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
  headerSub: { fontSize: 12, color: 'rgba(255,255,255,0.85)', marginTop: 2 },
  logoutBtn: {
    padding: 8,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  content: { padding: 16, gap: 12 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  cardSub: { fontSize: 12, color: '#64748B', marginTop: 2 },
  pingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F0FDF4',
    padding: 8,
    borderRadius: 8,
  },
  pingText: { fontSize: 11, fontWeight: '600', color: '#166534' },
  startBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#1E40AF',
    paddingVertical: 12,
    borderRadius: 10,
  },
  stopBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#DC2626',
    paddingVertical: 12,
    borderRadius: 10,
  },
  btnText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  errorText: { fontSize: 12, color: '#DC2626' },
  studentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 8,
  },
  stName: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  stMeta: { fontSize: 11, color: '#64748B' },
  actionRow: { flexDirection: 'row', gap: 5 },
  evBtn: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
    backgroundColor: '#FFFFFF',
  },
  evBtnActive: { backgroundColor: '#1E40AF', borderColor: '#1E40AF' },
  evText: { fontSize: 11, fontWeight: '600', color: '#334155' },
  evTextActive: { color: '#FFFFFF' },
  doneBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#ECFDF5',
    padding: 10,
    borderRadius: 8,
  },
  doneText: { fontSize: 12, fontWeight: '600', color: '#065F46' },
});
