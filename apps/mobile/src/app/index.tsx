import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowRight,
  CheckCircle2,
  KeyRound,
  LogIn,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function HomeScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ verified?: string; identifier?: string }>();
  const isVerified = params.verified === 'true';

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {/* Top Header */}
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <View style={styles.logoBadge}>
              <Sparkles size={18} color="#FFFFFF" />
            </View>
            <Text style={styles.brandName}>PranavOne</Text>
          </View>

          <Pressable
            style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}
            onPress={() => router.push('/login')}>
            <User size={16} color="#111827" />
            <Text style={styles.headerButtonText}>
              {isVerified ? 'Account' : 'Sign In'}
            </Text>
          </Pressable>
        </View>

        {/* Verified Banner */}
        {isVerified && (
          <View style={styles.verifiedBanner}>
            <CheckCircle2 size={20} color="#059669" />
            <View style={styles.verifiedTextGroup}>
              <Text style={styles.verifiedTitle}>Signed in successfully</Text>
              {params.identifier ? (
                <Text style={styles.verifiedSubtitle}>{params.identifier}</Text>
              ) : null}
            </View>
          </View>
        )}

        {/* Hero Section */}
        <View style={styles.heroCard}>
          <View style={styles.pill}>
            <Text style={styles.pillText}>WELCOME</Text>
          </View>
          <Text style={styles.heroTitle}>
            Simple, fast, and secure access to your workspace.
          </Text>
          <Text style={styles.heroSubtitle}>
            Sign in with your phone number or email using one-time verification.
          </Text>

          <View style={styles.heroActions}>
            <Pressable
              style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
              onPress={() => router.push('/login')}>
              <LogIn size={18} color="#FFFFFF" />
              <Text style={styles.primaryButtonText}>Continue to Login</Text>
              <ArrowRight size={16} color="#FFFFFF" />
            </Pressable>
          </View>
        </View>

        {/* Feature / Navigation Cards */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Quick Access</Text>

          <Pressable
            style={({ pressed }) => [styles.menuCard, pressed && styles.pressedCard]}
            onPress={() => router.push('/login')}>
            <View style={styles.menuIconWrap}>
              <LogIn size={20} color="#111827" />
            </View>
            <View style={styles.menuTextWrap}>
              <Text style={styles.menuTitle}>Login Page</Text>
              <Text style={styles.menuSubtitle}>
                Enter your mobile number or email address
              </Text>
            </View>
            <ArrowRight size={18} color="#9CA3AF" />
          </Pressable>

          <Pressable
            style={({ pressed }) => [styles.menuCard, pressed && styles.pressedCard]}
            onPress={() =>
              router.push({
                pathname: '/otp',
                params: { identifier: '+91 98765 43210' },
              })
            }>
            <View style={styles.menuIconWrap}>
              <KeyRound size={20} color="#111827" />
            </View>
            <View style={styles.menuTextWrap}>
              <Text style={styles.menuTitle}>OTP Verification</Text>
              <Text style={styles.menuSubtitle}>
                Enter the 6-digit verification code
              </Text>
            </View>
            <ArrowRight size={18} color="#9CA3AF" />
          </Pressable>

          <View style={styles.infoCard}>
            <ShieldCheck size={20} color="#111827" />
            <View style={styles.menuTextWrap}>
              <Text style={styles.menuTitle}>Protected Session</Text>
              <Text style={styles.menuSubtitle}>
                End-to-end encrypted authentication flow
              </Text>
            </View>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 32,
    gap: 24,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logoBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#111827',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandName: {
    fontSize: 18,
    fontWeight: '700',
    color: '#111827',
    letterSpacing: -0.3,
  },
  headerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
  },
  headerButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#111827',
  },
  verifiedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  verifiedTextGroup: {
    flex: 1,
    gap: 2,
  },
  verifiedTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#065F46',
  },
  verifiedSubtitle: {
    fontSize: 13,
    color: '#047857',
  },
  heroCard: {
    padding: 22,
    borderRadius: 20,
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    gap: 12,
  },
  pill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  pillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4B5563',
    letterSpacing: 0.8,
  },
  heroTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: '#111827',
    lineHeight: 30,
    letterSpacing: -0.4,
  },
  heroSubtitle: {
    fontSize: 15,
    color: '#6B7280',
    lineHeight: 22,
  },
  heroActions: {
    marginTop: 6,
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#111827',
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 14,
  },
  primaryButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  section: {
    gap: 12,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#374151',
    marginBottom: 2,
  },
  menuCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  infoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    borderRadius: 16,
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#F3F4F6',
  },
  menuIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuTextWrap: {
    flex: 1,
    gap: 2,
  },
  menuTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#111827',
  },
  menuSubtitle: {
    fontSize: 13,
    color: '#6B7280',
  },
  pressed: {
    opacity: 0.85,
  },
  pressedCard: {
    backgroundColor: '#F9FAFB',
  },
});
