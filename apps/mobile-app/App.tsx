import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { BookOpen, CheckSquare, LogIn, LogOut } from 'lucide-react-native';
import { ParentAppShell } from './src/navigation/ParentAppShell';
import { DriverTripScreen } from './src/screens/DriverTripScreen';
import { TeacherAttendanceScreen } from './src/screens/TeacherAttendanceScreen';
import { TeacherHomeworkScreen } from './src/screens/TeacherHomeworkScreen';
import {
  apiFetch,
  getAuthToken,
  loginMobileUser,
  setAuthToken,
} from './src/services/apiClient';
import { AuthUser } from './src/types/models';

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [schoolColor, setSchoolColor] = useState('#1E40AF');
  const [booting, setBooting] = useState(true);

  // Login state
  const [schoolSlug, setSchoolSlug] = useState('stxavierjaipur');
  const [phone, setPhone] = useState('9829012345');
  const [password, setPassword] = useState('Password@123');
  const [signingIn, setSigningIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Teacher tab state
  const [teacherTab, setTeacherTab] = useState<'ATTENDANCE' | 'HOMEWORK'>('ATTENDANCE');

  useEffect(() => {
    getAuthToken()
      .then(async (token) => {
        if (!token) return;
        const me = await apiFetch<{
          user: AuthUser;
          school: { primaryColor?: string } | null;
        }>('/auth/me');
        setUser(me.user);
        if (me.school?.primaryColor) setSchoolColor(me.school.primaryColor);
      })
      .catch(async () => {
        await setAuthToken(null);
      })
      .finally(() => setBooting(false));
  }, []);

  async function handleLogin() {
    setSigningIn(true);
    setLoginError(null);
    try {
      const res = await loginMobileUser(phone, password, schoolSlug);
      setUser(res.user);
      if (res.school?.primaryColor) {
        setSchoolColor(res.school.primaryColor);
      }
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Sign in failed');
    } finally {
      setSigningIn(false);
    }
  }

  async function handleLogout() {
    await setAuthToken(null);
    setUser(null);
  }

  if (booting) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" color={schoolColor} />
      </SafeAreaView>
    );
  }

  if (!user) {
    return (
      <SafeAreaView style={styles.loginSafe}>
        <StatusBar style="dark" />
        <View style={styles.loginCard}>
          <Text style={[styles.brandTitle, { color: schoolColor }]}>VidyaSetu</Text>
          <Text style={styles.brandSub}>
            Parent, Teacher &amp; Driver Companion App
          </Text>

          <View style={styles.presetRow}>
            {[
              { label: 'Parent', phone: '9829012345' },
              { label: 'Teacher', phone: '9829011103' },
              { label: 'Driver', phone: '9829011105' },
            ].map((p) => (
              <TouchableOpacity
                key={p.phone}
                onPress={() => {
                  setPhone(p.phone);
                  setPassword('Password@123');
                }}
                style={styles.presetChip}
              >
                <Text style={styles.presetText}>
                  {p.label}: {p.phone}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>School Subdomain</Text>
          <TextInput
            value={schoolSlug}
            onChangeText={setSchoolSlug}
            autoCapitalize="none"
            style={styles.input}
          />

          <Text style={styles.label}>Mobile Number</Text>
          <TextInput
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            style={styles.input}
          />

          <Text style={styles.label}>Password</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            style={styles.input}
          />

          {loginError && <Text style={styles.errText}>{loginError}</Text>}

          <TouchableOpacity
            disabled={signingIn}
            onPress={() => void handleLogin()}
            style={[styles.loginBtn, { backgroundColor: schoolColor }]}
          >
            <LogIn size={16} color="#FFFFFF" />
            <Text style={styles.loginBtnText}>
              {signingIn ? 'Signing in...' : 'Sign In'}
            </Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  if (user.role === 'DRIVER') {
    return <DriverTripScreen user={user} onLogout={() => void handleLogout()} />;
  }

  if (user.role === 'TEACHER' || user.role === 'SCHOOL_ADMIN') {
    return (
      <SafeAreaView style={styles.teacherSafe}>
        <StatusBar style="light" />
        <View style={[styles.teacherHeader, { backgroundColor: schoolColor }]}>
          <View style={styles.flex1}>
            <Text style={styles.teacherTitle}>Teacher Operations</Text>
            <Text style={styles.teacherSub}>
              {user.fullName} &bull; {user.designation || user.role}
            </Text>
          </View>
          <TouchableOpacity onPress={() => void handleLogout()} style={styles.logoutBtn}>
            <LogOut size={16} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        <View style={styles.flex1}>
          {teacherTab === 'ATTENDANCE' ? (
            <TeacherAttendanceScreen primaryColor={schoolColor} />
          ) : (
            <TeacherHomeworkScreen primaryColor={schoolColor} />
          )}
        </View>

        <View style={styles.teacherTabBar}>
          <TouchableOpacity
            onPress={() => setTeacherTab('ATTENDANCE')}
            style={styles.teacherTab}
          >
            <CheckSquare
              size={18}
              color={teacherTab === 'ATTENDANCE' ? schoolColor : '#64748B'}
            />
            <Text
              style={[
                styles.teacherTabLabel,
                { color: teacherTab === 'ATTENDANCE' ? schoolColor : '#64748B' },
              ]}
            >
              Attendance
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setTeacherTab('HOMEWORK')}
            style={styles.teacherTab}
          >
            <BookOpen
              size={18}
              color={teacherTab === 'HOMEWORK' ? schoolColor : '#64748B'}
            />
            <Text
              style={[
                styles.teacherTabLabel,
                { color: teacherTab === 'HOMEWORK' ? schoolColor : '#64748B' },
              ]}
            >
              Homework Photo
            </Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return <ParentAppShell user={user} onLogout={() => void handleLogout()} />;
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  flex1: { flex: 1 },
  loginSafe: {
    flex: 1,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    padding: 20,
  },
  loginCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  brandTitle: { fontSize: 24, fontWeight: '800' },
  brandSub: { fontSize: 13, color: '#64748B', marginBottom: 8 },
  presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 6 },
  presetChip: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  presetText: { fontSize: 11, fontWeight: '600', color: '#334155' },
  label: { fontSize: 11, fontWeight: '600', color: '#475569', marginTop: 4 },
  input: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    backgroundColor: '#F8FAFC',
  },
  errText: { fontSize: 12, color: '#DC2626', marginTop: 4 },
  loginBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 10,
    marginTop: 10,
  },
  loginBtnText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  teacherSafe: { flex: 1, backgroundColor: '#F8FAFC' },
  teacherHeader: {
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  teacherTitle: { fontSize: 17, fontWeight: '700', color: '#FFFFFF' },
  teacherSub: { fontSize: 12, color: 'rgba(255,255,255,0.85)', marginTop: 2 },
  logoutBtn: {
    padding: 8,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  teacherTabBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    paddingVertical: 8,
  },
  teacherTab: { flex: 1, alignItems: 'center', gap: 3 },
  teacherTabLabel: { fontSize: 11, fontWeight: '700' },
});
