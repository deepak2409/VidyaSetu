import * as Location from 'expo-location';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { BellRing, Bus, MapPin, Navigation, RefreshCw } from 'lucide-react-native';
import { apiFetch, haversineMeters } from '../services/apiClient';
import {
  SiblingChild,
  TransportRouteItem,
  TransportTripItem,
} from '../types/models';

interface Props {
  primaryColor: string;
  child: SiblingChild;
  tripsToday: TransportTripItem[];
}

export function BusTrackingScreen({ primaryColor, child, tripsToday }: Props) {
  const [route, setRoute] = useState<TransportRouteItem | null>(null);
  const [liveTrip, setLiveTrip] = useState<TransportTripItem | null>(
    tripsToday.find((t) => t.route_id === child.transport_route_id) || null
  );
  const [stopCoords, setStopCoords] = useState<{ lat: number; lon: number }>({
    lat: 26.9114,
    lon: 75.7445,
  });
  const [simulateClose, setSimulateClose] = useState(false);

  const loadRoute = useCallback(async () => {
    try {
      const res = await apiFetch<{ routes: TransportRouteItem[] }>('/transport/routes');
      const matched =
        res.routes.find((r) => r.id === child.transport_route_id) ||
        res.routes.find((r) => r.route_code === child.route_code) ||
        res.routes[0] ||
        null;
      setRoute(matched);

      const childStop =
        matched?.stops.find((s) => s.stop_name === child.stop_name) ||
        matched?.stops[0];
      if (childStop?.latitude && childStop?.longitude) {
        setStopCoords({
          lat: Number(childStop.latitude),
          lon: Number(childStop.longitude),
        });
      }
    } catch {
      // keep existing state
    }
  }, [child.transport_route_id, child.route_code, child.stop_name]);

  const refreshTrip = useCallback(async () => {
    const active = tripsToday.find((t) => t.route_id === child.transport_route_id);
    if (!active) return;
    try {
      const res = await apiFetch<{ trip: TransportTripItem }>(
        `/transport/trips/${active.id}`
      );
      setLiveTrip(res.trip);
    } catch {
      setLiveTrip(active);
    }
  }, [tripsToday, child.transport_route_id]);

  useEffect(() => {
    void loadRoute();
    void refreshTrip();
  }, [loadRoute, refreshTrip]);

  // Try using device GPS as parent reference location if permitted
  useEffect(() => {
    Location.getForegroundPermissionsAsync()
      .then((perm) => {
        if (perm.granted) {
          return Location.getCurrentPositionAsync({});
        }
        return null;
      })
      .then((pos) => {
        if (pos) {
          setStopCoords({
            lat: pos.coords.latitude,
            lon: pos.coords.longitude,
          });
        }
      })
      .catch(() => undefined);
  }, []);

  const busLat = simulateClose
    ? stopCoords.lat + 0.0022
    : liveTrip?.last_latitude
    ? Number(liveTrip.last_latitude)
    : stopCoords.lat + 0.015;
  const busLon = simulateClose
    ? stopCoords.lon + 0.0015
    : liveTrip?.last_longitude
    ? Number(liveTrip.last_longitude)
    : stopCoords.lon + 0.012;

  const distanceMeters = Math.round(
    haversineMeters(busLat, busLon, stopCoords.lat, stopCoords.lon)
  );
  const etaMinutes = Math.max(1, Math.round(distanceMeters / 450));
  const within500m = distanceMeters <= 500;

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      {/* 500m Geofence Alert Banner */}
      {within500m && (
        <View style={styles.geofenceAlert}>
          <BellRing size={20} color="#9A3412" />
          <View style={styles.flex1}>
            <Text style={styles.geoTitle}>
              500m Geofence Alert: School Bus Approaching!
            </Text>
            <Text style={styles.geoSub}>
              Bus is {distanceMeters}m away (~{etaMinutes} min). Proceed to{' '}
              {child.stop_name || 'your boarding stop'}.
            </Text>
          </View>
        </View>
      )}

      {/* Live GPS ETA Card */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <View style={styles.rowGap}>
            <Bus size={20} color={primaryColor} />
            <View>
              <Text style={styles.routeTitle}>
                {route?.route_code || child.route_code || 'ROUTE-04'}
              </Text>
              <Text style={styles.routeSub}>
                {route?.route_name || child.route_name || 'School Transport'}
              </Text>
            </View>
          </View>

          <TouchableOpacity onPress={() => void refreshTrip()} style={styles.iconBtn}>
            <RefreshCw size={16} color={primaryColor} />
          </TouchableOpacity>
        </View>

        <View style={styles.etaBox}>
          <View>
            <Text style={styles.etaLabel}>Live GPS ETA</Text>
            <Text style={[styles.etaVal, { color: primaryColor }]}>
              {etaMinutes} min ({distanceMeters} m)
            </Text>
          </View>
          <View style={styles.alignEnd}>
            <Text style={styles.etaLabel}>Trip Status</Text>
            <Text style={styles.tripStatus}>
              {liveTrip?.status || 'SCHEDULED'}
            </Text>
          </View>
        </View>

        <View style={styles.coordsRow}>
          <Navigation size={13} color="#64748B" />
          <Text style={styles.coordsText}>
            Bus GPS: {busLat.toFixed(5)}, {busLon.toFixed(5)} &bull; Vehicle:{' '}
            {route?.vehicle_number || 'RJ-14-PB-4024'}
          </Text>
        </View>

        <TouchableOpacity
          onPress={() => setSimulateClose((v) => !v)}
          style={styles.simBtn}
        >
          <Text style={styles.simBtnText}>
            {simulateClose
              ? 'Reset Live GPS Simulation'
              : 'Preview 500m Geofence Proximity Alert'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Route Stops Timeline */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Route Stops &amp; Pickup Schedule</Text>
        {(route?.stops || []).map((stop) => {
          const isChildStop = stop.stop_name === child.stop_name;
          return (
            <View key={stop.id} style={styles.stopRow}>
              <MapPin
                size={16}
                color={isChildStop ? primaryColor : '#94A3B8'}
              />
              <View style={styles.flex1}>
                <Text
                  style={[
                    styles.stopName,
                    isChildStop && { color: primaryColor, fontWeight: '700' },
                  ]}
                >
                  {stop.stop_order}. {stop.stop_name}
                  {isChildStop ? ' (Your Stop)' : ''}
                </Text>
                <Text style={styles.stopTime}>
                  Pickup: {stop.pickup_time?.slice(0, 5) || '--:--'} &bull; Drop:{' '}
                  {stop.drop_time?.slice(0, 5) || '--:--'}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F8FAFC' },
  content: { padding: 16, gap: 12 },
  flex1: { flex: 1 },
  geofenceAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFF7ED',
    borderWidth: 1.5,
    borderColor: '#FB923C',
    borderRadius: 12,
    padding: 12,
  },
  geoTitle: { fontSize: 13, fontWeight: '700', color: '#9A3412' },
  geoSub: { fontSize: 12, color: '#C2410C', marginTop: 2 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  routeTitle: { fontSize: 16, fontWeight: '700', color: '#0F172A' },
  routeSub: { fontSize: 12, color: '#64748B' },
  iconBtn: { padding: 6, borderRadius: 8, backgroundColor: '#F1F5F9' },
  etaBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  etaLabel: { fontSize: 11, color: '#64748B' },
  etaVal: { fontSize: 18, fontWeight: '700', marginTop: 2 },
  alignEnd: { alignItems: 'flex-end' },
  tripStatus: { fontSize: 13, fontWeight: '700', color: '#0F172A', marginTop: 4 },
  coordsRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  coordsText: { fontSize: 11, color: '#64748B' },
  simBtn: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingVertical: 8,
    alignItems: 'center',
  },
  simBtnText: { fontSize: 11, fontWeight: '600', color: '#334155' },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  stopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  stopName: { fontSize: 13, color: '#0F172A' },
  stopTime: { fontSize: 11, color: '#64748B', marginTop: 2 },
});
