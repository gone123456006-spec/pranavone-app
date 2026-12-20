import axios from 'axios';
import { useRouter } from 'expo-router';
import { ArrowLeft, ChevronDown } from 'lucide-react-native';
import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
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
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { api } from '@/lib/api';
import { useTranslation } from '@/store/language.store';

const BLUE = '#0A66C2';
const BLUE_DISABLED = '#A8C9EA';

function StudyIllustration({ width }: { width: number }) {
  const svgWidth = Math.min(240, Math.round(width * 0.62));
  return (
    <Svg width={svgWidth} height={155} viewBox="0 0 240 155" fill="none">
      {/* Soft Welcome-blue backdrop */}
      <Path
        d="M36 0H240V125C205 148 135 152 75 135C35 123 18 72 36 0Z"
        fill="#E8F1FA"
      />
      {/* Open Book */}
      <Path
        d="M40 112L116 132L224 106L156 88L40 112Z"
        fill="#1E293B"
      />
      <Path
        d="M44 104C78 90 105 94 118 122C138 92 172 86 218 98L222 104L118 128L42 108L44 104Z"
        fill="#FFFFFF"
        stroke="#1E293B"
        strokeWidth="2"
      />
      <Path
        d="M48 96C82 82 106 88 118 114C138 86 172 80 214 90"
        stroke="#CBD5E1"
        strokeWidth="1.5"
      />
      {/* Left Student + Giant Pencil */}
      <Rect
        x="40"
        y="34"
        width="12"
        height="58"
        rx="2"
        transform="rotate(-16 40 34)"
        fill="#FBBF24"
        stroke="#1E293B"
        strokeWidth="1.5"
      />
      <Path d="M55 90L62 100L63 87Z" fill="#FDE68A" stroke="#1E293B" strokeWidth="1" />
      <Circle cx="76" cy="40" r="8" fill="#F2CFA0" />
      <Path d="M68 38C70 30 82 30 84 38Z" fill="#1F2937" />
      <Path d="M66 50H86L84 74H68L66 50Z" fill="#0A66C2" />
      <Path d="M68 74V90H74V74H78V90H84V74Z" fill="#1E3A8A" />
      {/* Right Student with Grad Cap */}
      <Circle cx="164" cy="36" r="8" fill="#F2CFA0" />
      <Path d="M150 28L164 22L178 28L164 34Z" fill="#1E293B" />
      <Path d="M154 46H176L182 66H158L154 46Z" fill="#F59E0B" />
      <Path d="M158 66L146 84L154 88L166 72L178 88L186 84L176 66Z" fill="#1E293B" />
    </Svg>
  );
}

export default function LoginScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [phone, setPhone] = useState('');
  const [focused, setFocused] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const digits = phone.replace(/\D/g, '');
  const isValid = digits.length === 10;

  const handleContinue = async () => {
    if (!isValid || loading) {
      if (!isValid) setError(t.invalidPhoneError);
      return;
    }

    const e164Phone = `+91${digits}`;
    setError('');
    setLoading(true);
    try {
      await api.post('/auth/send-otp', { phone: e164Phone });
      router.push({
        pathname: '/otp',
        params: { identifier: `+91 ${digits}`, phone: e164Phone },
      });
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? ((err.response?.data as { message?: string } | undefined)?.message ??
          t.sendOtpError)
        : t.sendOtpError;
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          {/* Top Section: Back + Illustration */}
          <View style={styles.topSection}>
            <View style={[styles.topLeftControls, { paddingTop: insets.top + 10 }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Go back"
                hitSlop={10}
                style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
                onPress={() => router.back()}>
                <ArrowLeft size={20} color="#1F2937" />
              </Pressable>
            </View>

            <View style={[styles.illustrationWrap, { paddingTop: insets.top }]}>
              <View style={[styles.illustrationTopFill, { height: insets.top }]} />
              <StudyIllustration width={width} />
            </View>
          </View>

          {/* Center Form Section */}
          <View style={styles.body}>
            <View style={styles.titleBlock}>
              <Text style={styles.welcomeText}>{t.welcome}</Text>
              <Text style={styles.brandTitle}>{t.toPranavone}</Text>
              <Text style={styles.tagline}>{t.loginTagline}</Text>
            </View>

            <View style={styles.inputContainer}>
              <View
                style={[
                  styles.inputBox,
                  focused && styles.inputBoxFocused,
                  error ? styles.inputBoxError : null,
                ]}>
                <Text style={[styles.floatingLabel, focused && styles.floatingLabelFocused]}>
                  {t.mobileNumber}
                </Text>

                <View style={styles.countryPrefix}>
                  <Text style={styles.countryText}>IN +91</Text>
                  <ChevronDown size={14} color="#4B5563" />
                </View>

                <TextInput
                  style={styles.input}
                  placeholder={t.mobilePlaceholder}
                  placeholderTextColor="#9CA3AF"
                  keyboardType="phone-pad"
                  returnKeyType="done"
                  maxLength={10}
                  value={phone}
                  onFocus={() => setFocused(true)}
                  onBlur={() => setFocused(false)}
                  onSubmitEditing={handleContinue}
                  onChangeText={(text) => {
                    setPhone(text.replace(/\D/g, ''));
                    if (error) setError('');
                  }}
                />
              </View>

              {error ? <Text style={styles.errorText}>{error}</Text> : null}
            </View>
          </View>

          {/* Bottom CTA & Legal */}
          <View style={styles.footer}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Continue"
              disabled={loading}
              android_ripple={{ color: 'rgba(255,255,255,0.2)' }}
              style={({ pressed }) => [
                styles.continueButton,
                (!isValid || loading) && styles.continueButtonDisabled,
                pressed && isValid && !loading && styles.pressed,
              ]}
              onPress={() => void handleContinue()}>
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.continueText}>Continue</Text>
              )}
            </Pressable>

            <Text style={styles.legalText}>
              By Continuing you agree to our{' '}
              <Text style={styles.legalLink}>Terms of Use &amp; Privacy Policy</Text>
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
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
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingLeft: 20,
  },
  topLeftControls: {
    paddingTop: 10,
    gap: 14,
    zIndex: 2,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  illustrationWrap: {
    position: 'relative',
    alignItems: 'flex-end',
  },
  illustrationTopFill: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: '85%',
    backgroundColor: '#E8F1FA',
  },
  body: {
    paddingHorizontal: 24,
    marginTop: 20,
    gap: 28,
  },
  titleBlock: {
    alignItems: 'center',
    gap: 4,
  },
  welcomeText: {
    fontFamily: Platform.select({
      ios: 'Bradley Hand',
      android: 'cursive',
      default: 'cursive',
    }),
    fontStyle: Platform.OS === 'ios' ? 'normal' : 'italic',
    fontSize: 30,
    lineHeight: 38,
    fontWeight: '700',
    color: BLUE,
  },
  brandTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: '#1F2937',
    letterSpacing: -0.3,
  },
  tagline: {
    marginTop: 6,
    fontSize: 12,
    color: '#6B7280',
    textAlign: 'center',
  },
  inputContainer: {
    gap: 8,
  },
  inputBox: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    height: 56,
    borderRadius: 8,
    borderWidth: 1.2,
    borderColor: '#D1D5DB',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
  },
  inputBoxFocused: {
    borderColor: BLUE,
  },
  inputBoxError: {
    borderColor: '#EF4444',
  },
  floatingLabel: {
    position: 'absolute',
    top: -10,
    left: 12,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 6,
    fontSize: 12,
    fontWeight: '500',
    color: '#6B7280',
  },
  floatingLabelFocused: {
    color: BLUE,
  },
  countryPrefix: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingRight: 12,
  },
  countryText: {
    fontSize: 15,
    fontWeight: '500',
    color: '#1F2937',
  },
  input: {
    flex: 1,
    height: '100%',
    fontSize: 16,
    color: '#1F2937',
  },
  errorText: {
    fontSize: 12.5,
    color: '#EF4444',
  },
  footer: {
    paddingHorizontal: 24,
    marginTop: 'auto',
    paddingTop: 28,
    gap: 16,
  },
  continueButton: {
    height: 50,
    borderRadius: 999,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  continueButtonDisabled: {
    backgroundColor: BLUE_DISABLED,
  },
  continueText: {
    fontSize: 17,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  legalText: {
    fontSize: 12,
    color: '#6B7280',
    textAlign: 'center',
  },
  legalLink: {
    color: BLUE,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.85,
  },
});
