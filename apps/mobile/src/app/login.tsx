import { useRouter } from 'expo-router';
import { ArrowLeft, ArrowRight, Mail, Phone } from 'lucide-react-native';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

type LoginMethod = 'phone' | 'email';

export default function LoginScreen() {
  const router = useRouter();
  const [method, setMethod] = useState<LoginMethod>('phone');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');

  const handleMethodChange = (nextMethod: LoginMethod) => {
    setMethod(nextMethod);
    setError('');
  };

  const handleSendOtp = () => {
    if (method === 'phone') {
      const digits = phone.replace(/\D/g, '');
      if (digits.length < 10) {
        setError('Please enter a valid 10-digit phone number.');
        return;
      }
      setError('');
      router.push({
        pathname: '/otp',
        params: { identifier: `+91 ${digits}` },
      });
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    setError('');
    router.push({
      pathname: '/otp',
      params: { identifier: trimmedEmail },
    });
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          {/* Top Bar */}
          <Pressable
            style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
            onPress={() => router.back()}>
            <ArrowLeft size={20} color="#111827" />
          </Pressable>

          {/* Heading */}
          <View style={styles.headerBlock}>
            <Text style={styles.title}>Welcome back</Text>
            <Text style={styles.subtitle}>
              Sign in with your phone number or email to receive a one-time verification code.
            </Text>
          </View>

          {/* Method Switcher */}
          <View style={styles.segmentContainer}>
            <Pressable
              style={[
                styles.segmentButton,
                method === 'phone' && styles.segmentButtonActive,
              ]}
              onPress={() => handleMethodChange('phone')}>
              <Phone
                size={16}
                color={method === 'phone' ? '#111827' : '#6B7280'}
              />
              <Text
                style={[
                  styles.segmentText,
                  method === 'phone' && styles.segmentTextActive,
                ]}>
                Phone
              </Text>
            </Pressable>

            <Pressable
              style={[
                styles.segmentButton,
                method === 'email' && styles.segmentButtonActive,
              ]}
              onPress={() => handleMethodChange('email')}>
              <Mail
                size={16}
                color={method === 'email' ? '#111827' : '#6B7280'}
              />
              <Text
                style={[
                  styles.segmentText,
                  method === 'email' && styles.segmentTextActive,
                ]}>
                Email
              </Text>
            </Pressable>
          </View>

          {/* Input Field */}
          <View style={styles.formGroup}>
            <Text style={styles.label}>
              {method === 'phone' ? 'Mobile Number' : 'Email Address'}
            </Text>

            {method === 'phone' ? (
              <View style={[styles.inputWrapper, error ? styles.inputError : null]}>
                <View style={styles.countryCode}>
                  <Text style={styles.countryCodeText}>+91</Text>
                </View>
                <TextInput
                  style={styles.input}
                  placeholder="98765 43210"
                  placeholderTextColor="#9CA3AF"
                  keyboardType="phone-pad"
                  maxLength={10}
                  value={phone}
                  onChangeText={(text) => {
                    setPhone(text);
                    if (error) setError('');
                  }}
                />
              </View>
            ) : (
              <View style={[styles.inputWrapper, error ? styles.inputError : null]}>
                <TextInput
                  style={[styles.input, styles.emailInput]}
                  placeholder="you@example.com"
                  placeholderTextColor="#9CA3AF"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={email}
                  onChangeText={(text) => {
                    setEmail(text);
                    if (error) setError('');
                  }}
                />
              </View>
            )}

            {error ? <Text style={styles.errorText}>{error}</Text> : null}
          </View>

          {/* Submit */}
          <Pressable
            style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
            onPress={handleSendOtp}>
            <Text style={styles.primaryButtonText}>Send OTP</Text>
            <ArrowRight size={18} color="#FFFFFF" />
          </Pressable>

          <Text style={styles.footerNote}>
            By continuing, you agree to receive a one-time passcode for verification.
          </Text>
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
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 32,
  },
  backButton: {
    width: 42,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 28,
  },
  headerBlock: {
    gap: 8,
    marginBottom: 28,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: '#111827',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 15,
    color: '#6B7280',
    lineHeight: 22,
  },
  segmentContainer: {
    flexDirection: 'row',
    backgroundColor: '#F3F4F6',
    borderRadius: 14,
    padding: 4,
    marginBottom: 24,
  },
  segmentButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
    borderRadius: 10,
  },
  segmentButtonActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
    elevation: 1,
  },
  segmentText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#6B7280',
  },
  segmentTextActive: {
    color: '#111827',
  },
  formGroup: {
    gap: 8,
    marginBottom: 24,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 54,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  inputError: {
    borderColor: '#EF4444',
  },
  countryCode: {
    paddingHorizontal: 16,
    height: '100%',
    justifyContent: 'center',
    borderRightWidth: 1,
    borderRightColor: '#E5E7EB',
    backgroundColor: '#F9FAFB',
  },
  countryCodeText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#111827',
  },
  input: {
    flex: 1,
    height: '100%',
    paddingHorizontal: 14,
    fontSize: 16,
    color: '#111827',
  },
  emailInput: {
    paddingHorizontal: 16,
  },
  errorText: {
    fontSize: 13,
    color: '#EF4444',
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    height: 54,
    borderRadius: 14,
    backgroundColor: '#111827',
  },
  primaryButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  footerNote: {
    marginTop: 18,
    fontSize: 13,
    color: '#9CA3AF',
    textAlign: 'center',
    lineHeight: 19,
  },
  pressed: {
    opacity: 0.85,
  },
});
