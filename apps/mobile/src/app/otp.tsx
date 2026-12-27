import axios from 'axios';
import * as Device from 'expo-device';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { HelpCircle, SquarePen } from 'lucide-react-native';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { api } from '@/lib/api';
import {
  hasPendingFirebaseConfirmation,
  isDemoPhoneNumber,
  sendFirebasePhoneOtp,
  verifyFirebasePhoneOtp,
} from '@/lib/firebase-auth';
import { type AuthProfile, type AuthUser, useAuthStore } from '@/store/auth.store';
import { useTranslation } from '@/store/language.store';

const BLUE = '#000000';
const BLUE_DISABLED = '#9CA3AF';
const OTP_LENGTH = 6;
const RESEND_SECONDS = 30;

function ExperimentIllustration({ width }: { width: number }) {
  const svgWidth = Math.min(250, Math.round(width * 0.65));
  return (
    <Svg width={svgWidth} height={155} viewBox="0 0 250 155" fill="none">
      {/* Soft Welcome-blue backdrop */}
      <Path
        d="M28 0H250V132C210 152 125 154 68 134C26 119 10 66 28 0Z"
        fill="#F3F4F6"
      />
      {/* Table */}
      <Rect x="44" y="106" width="184" height="8" rx="2" fill="#FFFFFF" stroke="#1F293B" strokeWidth="1.8" />
      <Rect x="56" y="114" width="160" height="30" fill="#F8FAFC" stroke="#1F293B" strokeWidth="1.5" />
      {/* Newton's Cradle */}
      <Rect x="116" y="96" width="44" height="10" rx="2" fill="#F59E0B" stroke="#1F293B" strokeWidth="1.5" />
      <Path d="M120 96V56H156V96" stroke="#1F293B" strokeWidth="2" />
      <Line x1="127" y1="56" x2="127" y2="85" stroke="#475569" strokeWidth="1.2" />
      <Line x1="134" y1="56" x2="134" y2="85" stroke="#475569" strokeWidth="1.2" />
      <Line x1="141" y1="56" x2="141" y2="85" stroke="#475569" strokeWidth="1.2" />
      <Line x1="148" y1="56" x2="155" y2="79" stroke="#475569" strokeWidth="1.2" />
      <Circle cx="127" cy="87" r="3.5" fill="#1E293B" />
      <Circle cx="134" cy="87" r="3.5" fill="#1E293B" />
      <Circle cx="141" cy="87" r="3.5" fill="#1E293B" />
      <Circle cx="156" cy="81" r="3.5" fill="#1E293B" />
      {/* Tuning fork */}
      <Rect x="170" y="98" width="16" height="8" rx="1.5" fill="#F59E0B" stroke="#1F293B" strokeWidth="1.2" />
      <Path d="M178 98V86M174 72V82C174 85 182 85 182 82V72" stroke="#1F293B" strokeWidth="1.8" strokeLinecap="round" />
      {/* Left Student */}
      <Circle cx="82" cy="40" r="10" fill="#F2CFA0" stroke="#1F293B" strokeWidth="1.2" />
      <Path d="M72 37C72 31 92 31 92 37H72Z" fill="#FFFFFF" stroke="#1F293B" strokeWidth="1.2" />
      <Path d="M68 54C68 49 74 47 82 47C90 47 96 50 96 56V96H68V54Z" fill="#F59E0B" stroke="#1F293B" strokeWidth="1.5" />
      <Rect x="78" y="64" width="22" height="26" rx="2" transform="rotate(-12 78 64)" fill="#FFFFFF" stroke="#1F293B" strokeWidth="1.4" />
      <Path d="M72 96V144H84V96M84 96V144H95V96" fill="#000000" stroke="#1F293B" strokeWidth="1.4" />
      {/* Right Student */}
      <Circle cx="204" cy="42" r="10" fill="#F2CFA0" stroke="#1F293B" strokeWidth="1.2" />
      <Path d="M195 38C197 30 212 31 214 40C208 38 202 38 195 38Z" fill="#1F293B" />
      <Path d="M190 54C190 49 196 47 205 47C214 47 220 51 220 58V96H190V54Z" fill="#F59E0B" stroke="#1F293B" strokeWidth="1.5" />
      <Path d="M194 96V144H205V96M205 96V144H217V96" fill="#000000" stroke="#1F293B" strokeWidth="1.4" />
    </Svg>
  );
}

export default function OtpScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ identifier?: string; phone?: string }>();
  const identifier = params.identifier || '';
  const phone = params.phone || identifier.replace(/\s+/g, '');

  const setSession = useAuthStore((s) => s.setSession);
  const getOrCreateDeviceId = useAuthStore((s) => s.getOrCreateDeviceId);

  const [digits, setDigits] = useState<string[]>(Array(OTP_LENGTH).fill(''));
  const [focusedIndex, setFocusedIndex] = useState<number>(0);
  const [secondsLeft, setSecondsLeft] = useState(RESEND_SECONDS);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const inputRefs = useRef<Array<ComponentRef<typeof TextInput> | null>>([]);
  const verifyingRef = useRef(false);
  const enterAnim = useRef(new Animated.Value(0)).current;
  const exitAnim = useRef(new Animated.Value(1)).current;
  const shakeAnim = useRef(new Animated.Value(0)).current;
  const boxScaleAnims = useRef(
    Array.from({ length: OTP_LENGTH }, () => new Animated.Value(1)),
  ).current;

  useEffect(() => {
    Animated.timing(enterAnim, {
      toValue: 1,
      duration: 280,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [enterAnim]);

  const pulseBox = (idx: number) => {
    const anim = boxScaleAnims[idx];
    if (!anim) return;
    anim.setValue(0.92);
    Animated.spring(anim, {
      toValue: 1,
      useNativeDriver: true,
      damping: 14,
      stiffness: 320,
      mass: 0.6,
    }).start();
  };

  const triggerShake = () => {
    shakeAnim.setValue(0);
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: -8, duration: 50, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 8, duration: 50, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -6, duration: 50, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 6, duration: 50, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 50, useNativeDriver: true }),
    ]).start();
  };

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [secondsLeft]);

  const handleChangeDigit = (value: string, index: number) => {
    const cleaned = value.replace(/\D/g, '');
    if (error) setError('');

    if (cleaned.length > 1) {
      const next = [...digits];
      for (let i = 0; i < OTP_LENGTH - index; i++) {
        const char = cleaned[i];
        if (char !== undefined) {
          next[index + i] = char;
          pulseBox(index + i);
        }
      }
      setDigits(next);
      const nextFocusIndex = Math.min(index + cleaned.length, OTP_LENGTH - 1);
      inputRefs.current[nextFocusIndex]?.focus();
      const joined = next.join('');
      if (joined.length === OTP_LENGTH && next.every(Boolean)) {
        void verifyOtpCode(joined);
      }
      return;
    }

    const next = [...digits];
    next[index] = cleaned;
    setDigits(next);
    if (cleaned) {
      pulseBox(index);
    }

    if (cleaned && index < OTP_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
    const joined = next.join('');
    if (cleaned && joined.length === OTP_LENGTH && next.every(Boolean)) {
      void verifyOtpCode(joined);
    }
  };

  const handleKeyPress = (key: string, index: number) => {
    if (key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const otpCode = digits.join('');
  const isComplete = otpCode.length === OTP_LENGTH;
  const formattedTimer = `00:${String(secondsLeft).padStart(2, '0')}s`;

  const verifyOtpCode = async (targetCode: string) => {
    if (targetCode.length !== OTP_LENGTH) {
      setError(t.enterCompleteOtp);
      return;
    }
    if (verifyingRef.current || loading) return;

    verifyingRef.current = true;
    Keyboard.dismiss();
    setError('');
    setLoading(true);
    try {
      const deviceId = await getOrCreateDeviceId();
      let data: {
        accessToken: string;
        refreshToken: string;
        profileCompleted: boolean;
        user: AuthUser;
      };

      if (
        !isDemoPhoneNumber(phone) &&
        Platform.OS !== 'web' &&
        hasPendingFirebaseConfirmation(phone)
      ) {
        data = await verifyFirebasePhoneOtp(targetCode, deviceId);
      } else {
        const res = await api.post('/auth/verify-otp', {
          phone,
          code: targetCode,
          deviceId,
          deviceName: Device.modelName ?? Platform.OS,
        });
        data = res.data.data as typeof data;
      }

      await setSession({
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
        user: data.user,
      });

      if (data.profileCompleted) {
        const meRes = await api.get('/me');
        const meData = meRes.data.data as {
          user: AuthUser;
          profile?: AuthProfile | null;
        };
        if (meData.profile) {
          useAuthStore
            .getState()
            .setProfile(meData.profile, meData.user.name ?? meData.profile.name);
        }
        Animated.timing(exitAnim, {
          toValue: 0,
          duration: 180,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }).start(() => {
          router.replace({
            pathname: '/home',
            params: {
              name: meData.user.name ?? meData.profile?.name ?? 'Student',
              state: meData.profile?.state ?? '',
              educationLevel: meData.profile?.educationLevel ?? '',
              interests: meData.profile?.subjects?.join(', ') ?? '',
            },
          });
        });
      } else {
        Animated.timing(exitAnim, {
          toValue: 0,
          duration: 180,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }).start(() => {
          router.replace({
            pathname: '/create-profile',
            params: { identifier },
          });
        });
      }
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? ((err.response?.data as { message?: string } | undefined)?.message ??
          t.invalidOtp)
        : err instanceof Error
          ? err.message
          : t.invalidOtp;
      setError(msg);
      triggerShake();
    } finally {
      setLoading(false);
      verifyingRef.current = false;
    }
  };

  const handleVerify = () => void verifyOtpCode(otpCode);

  const handleResend = async () => {
    if (secondsLeft > 0 || loading) return;
    setError('');
    try {
      if (isDemoPhoneNumber(phone) || Platform.OS === 'web') {
        await api.post('/auth/send-otp', { phone });
      } else {
        await sendFirebasePhoneOtp(phone);
      }
      setDigits(Array(OTP_LENGTH).fill(''));
      setSecondsLeft(RESEND_SECONDS);
      inputRefs.current[0]?.focus();
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? ((err.response?.data as { message?: string } | undefined)?.message ??
          'Please wait before resending OTP.')
        : err instanceof Error
          ? err.message
          : 'Please wait before resending OTP.';
      setError(msg);
    }
  };

  return (
    <SafeAreaView
      style={styles.safeArea}
      edges={['bottom']}
      onTouchStart={() => Keyboard.dismiss()}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { minHeight: Math.max(540, height - insets.bottom) },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
          {/* Top Section: Help (Left) + Illustration (Right) */}
          <View style={styles.topSection}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Help"
              hitSlop={10}
              style={({ pressed }) => [
                styles.helpButton,
                { top: insets.top + 14 },
                pressed && styles.pressed,
              ]}
              onPress={() =>
                Alert.alert(
                  'OTP Help',
                  'Enter the 6-digit verification code sent to your mobile number.',
                )
              }>
              <HelpCircle size={15} color={BLUE} />
              <Text style={styles.helpText}>Help</Text>
            </Pressable>

            <View style={[styles.illustrationWrap, { paddingTop: insets.top }]}>
              <View style={[styles.illustrationTopFill, { height: insets.top }]} />
              <ExperimentIllustration width={width} />
            </View>
          </View>

          {/* Center OTP Content */}
          <Animated.View
            style={[
              styles.body,
              {
                opacity: Animated.multiply(enterAnim, exitAnim),
                transform: [
                  {
                    translateY: enterAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [14, 0],
                    }),
                  },
                ],
              },
            ]}>
            <Text style={styles.title}>
              <Text style={styles.titleAccent}>OTP </Text>
              <Text style={styles.titleVerification}>{t.verification}</Text>
            </Text>

            <View style={styles.subtitleRow}>
              <Text style={styles.subtitle}>
                {t.otpSubtitle} <Text style={styles.identifierText}>{identifier}</Text>
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Edit phone number"
                hitSlop={10}
                style={({ pressed }) => [styles.editButton, pressed && styles.pressed]}
                onPress={() => router.back()}>
                <SquarePen size={16} color={BLUE} />
              </Pressable>
            </View>

            {/* 6-digit OTP Boxes */}
            <Animated.View
              style={[styles.otpRow, { transform: [{ translateX: shakeAnim }] }]}
              onTouchStart={(e) => e.stopPropagation()}>
              {digits.map((digit, index) => (
                <Animated.View
                  key={index}
                  style={{ transform: [{ scale: boxScaleAnims[index] ?? 1 }] }}>
                  <TextInput
                    ref={(ref) => {
                      inputRefs.current[index] = ref;
                    }}
                    style={[
                      styles.otpBox,
                      focusedIndex === index && styles.otpBoxFocused,
                      digit ? styles.otpBoxFilled : null,
                      error ? styles.otpBoxError : null,
                    ]}
                    value={digit}
                    onFocus={() => setFocusedIndex(index)}
                    onChangeText={(text) => handleChangeDigit(text, index)}
                    onKeyPress={({ nativeEvent }) =>
                      handleKeyPress(nativeEvent.key, index)
                    }
                    keyboardType="number-pad"
                    returnKeyType="done"
                    onSubmitEditing={handleVerify}
                    maxLength={OTP_LENGTH}
                    autoComplete="sms-otp"
                    textContentType="oneTimeCode"
                    accessibilityLabel={`OTP digit ${index + 1} of ${OTP_LENGTH}`}
                    selectionColor={BLUE}
                    selectTextOnFocus
                  />
                </Animated.View>
              ))}
            </Animated.View>

            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            {/* Timer / Resend */}
            <View style={styles.timerWrap}>
              {secondsLeft > 0 ? (
                <Text style={styles.timerText}>{formattedTimer}</Text>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Resend OTP"
                  hitSlop={10}
                  onPress={handleResend}>
                  <Text style={styles.resendText}>Resend OTP</Text>
                </Pressable>
              )}
            </View>
          </Animated.View>

          {/* Bottom Pill Button */}
          <View style={styles.footer}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Verify and continue"
              disabled={loading}
              android_ripple={{ color: 'rgba(255,255,255,0.2)' }}
              style={({ pressed }) => [
                styles.verifyButton,
                (!isComplete || loading) && styles.verifyButtonDisabled,
                pressed && isComplete && !loading && styles.pressed,
              ]}
              onPress={() => void handleVerify()}>
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.verifyButtonText}>Verify &amp; Continue</Text>
              )}
            </Pressable>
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
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingBottom: 24,
  },
  topSection: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'flex-start',
    position: 'relative',
  },
  illustrationWrap: {
    position: 'relative',
    alignItems: 'flex-end',
  },
  illustrationTopFill: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: '89%',
    backgroundColor: '#F3F4F6',
  },
  helpButton: {
    position: 'absolute',
    top: 10,
    left: 20,
    zIndex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  helpText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: BLUE,
  },
  body: {
    paddingHorizontal: 24,
    alignItems: 'center',
    marginTop: 16,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: '#1F2937',
    textAlign: 'center',
    marginBottom: 10,
  },
  titleAccent: {
    color: BLUE,
  },
  titleVerification: {
    fontFamily: Platform.select({
      ios: 'Bradley Hand',
      android: 'cursive',
      default: 'cursive',
    }),
    fontStyle: Platform.OS === 'ios' ? 'normal' : 'italic',
    fontSize: 26,
  },
  subtitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 28,
  },
  subtitle: {
    fontSize: 14,
    color: '#6B7280',
  },
  identifierText: {
    fontWeight: '700',
    color: '#1F2937',
  },
  editButton: {
    padding: 4,
  },
  otpRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 18,
  },
  otpBox: {
    width: 46,
    height: 52,
    borderRadius: 12,
    borderWidth: 0,
    backgroundColor: '#F3F4F6',
    textAlign: 'center',
    fontSize: 20,
    fontWeight: '700',
    color: '#1F2937',
  },
  otpBoxFocused: {
    backgroundColor: '#E5E7EB',
  },
  otpBoxFilled: {
    backgroundColor: '#EFEFEF',
  },
  otpBoxError: {
    backgroundColor: '#FEE2E2',
  },
  errorText: {
    fontSize: 12.5,
    color: '#EF4444',
    marginBottom: 10,
  },
  timerWrap: {
    marginTop: 4,
    alignItems: 'center',
  },
  timerText: {
    fontSize: 14,
    fontWeight: '700',
    color: BLUE,
  },
  resendText: {
    fontSize: 14,
    fontWeight: '700',
    color: BLUE,
  },
  footer: {
    paddingHorizontal: 24,
    marginTop: 'auto',
    paddingTop: 28,
  },
  verifyButton: {
    height: 50,
    borderRadius: 999,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verifyButtonDisabled: {
    backgroundColor: BLUE_DISABLED,
  },
  verifyButtonText: {
    fontSize: 17,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  pressed: {
    opacity: 0.85,
  },
});
