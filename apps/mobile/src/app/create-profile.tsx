import axios from 'axios';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, Check, ChevronDown, Search, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { type AuthProfile, useAuthStore } from '@/store/auth.store';
import { useTranslation } from '@/store/language.store';

const BLUE = '#0A66C2';
const BLUE_LIGHT = '#E8F1FA';
const BLUE_DISABLED = '#A8C9EA';

const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Delhi (NCT)',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu & Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Other / Outside India',
];

const EDUCATION_LEVELS = [
  'Class 8 or Below',
  'Class 9',
  '10th / Matriculation',
  '10+2 / Intermediate (Class 11–12)',
  'Diploma / Polytechnic',
  'ITI / Vocational',
  'Undergraduate / Graduation (B.Tech, B.Sc, B.Com, B.A, BBA, BCA)',
  'Postgraduate (M.Tech, M.Sc, MBA, MCA, M.A)',
  'PhD / Doctorate',
  'Competitive Exam Aspirant / Dropper',
  'Working Professional',
];

const INTEREST_FIELDS = [
  'JEE (Engineering)',
  'NEET (Medical)',
  'Board Exams (9th–12th)',
  'UPSC / Civil Services',
  'SSC / Railways',
  'Banking & Insurance',
  'GATE / PSU',
  'CUET / University Entrance',
  'Coding & Software',
  'Commerce / CA / CS',
  'Defence (NDA / CDS)',
  'Research & Higher Studies',
];

export default function CreateProfileScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const params = useLocalSearchParams<{
    identifier?: string;
    name?: string;
    state?: string;
    educationLevel?: string;
    interests?: string;
    edit?: string;
  }>();
  const identifier = params.identifier || '';
  const isEditing = params.edit === 'true';

  const [name, setName] = useState(params.name?.trim() || '');
  const [nameFocused, setNameFocused] = useState(false);
  const [stateName, setStateName] = useState(params.state?.trim() || '');
  const [educationLevel, setEducationLevel] = useState(
    params.educationLevel?.trim() || '',
  );
  const [selectedInterests, setSelectedInterests] = useState<string[]>(() =>
    params.interests
      ? params.interests
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean)
      : [],
  );
  const [error, setError] = useState('');

  const [pickerType, setPickerType] = useState<'state' | 'education' | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const setStoreProfile = useAuthStore((s) => s.setProfile);

  const isCompact = width < 375;
  const horizontalPadding = isCompact ? 18 : 24;

  const trimmedName = name.trim();
  const isValid =
    trimmedName.length >= 2 &&
    Boolean(stateName) &&
    Boolean(educationLevel) &&
    selectedInterests.length > 0;

  const pickerItems = useMemo(() => {
    const source = pickerType === 'state' ? INDIAN_STATES : EDUCATION_LEVELS;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return source;
    return source.filter((item) => item.toLowerCase().includes(q));
  }, [pickerType, searchQuery]);

  const toggleInterest = (field: string) => {
    if (error) setError('');
    setSelectedInterests((prev) =>
      prev.includes(field) ? prev.filter((item) => item !== field) : [...prev, field],
    );
  };

  const handleSelectPicker = (value: string) => {
    if (pickerType === 'state') {
      setStateName(value);
    } else if (pickerType === 'education') {
      setEducationLevel(value);
    }
    if (error) setError('');
    setPickerType(null);
    setSearchQuery('');
  };

  const handleSubmit = async () => {
    if (saving) return;
    if (trimmedName.length < 2) {
      setError(t.nameError);
      return;
    }
    if (!stateName) {
      setError(t.stateError);
      return;
    }
    if (!educationLevel) {
      setError(t.educationError);
      return;
    }
    if (selectedInterests.length === 0) {
      setError(t.interestsError);
      return;
    }

    setError('');
    setSaving(true);
    try {
      const payload = {
        name: trimmedName,
        state: stateName,
        educationLevel,
        subjects: selectedInterests,
      };
      const res = isEditing
        ? await api.put('/profile', payload)
        : await api.post('/profile', payload);

      const savedProfile = (res.data.data as { profile: AuthProfile }).profile;
      setStoreProfile(savedProfile, trimmedName);

      router.replace({
        pathname: isEditing ? '/profile' : '/home',
        params: {
          verified: 'true',
          identifier: identifier || trimmedName,
          name: trimmedName,
          state: stateName,
          educationLevel,
          interests: selectedInterests.join(', '),
        },
      });
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? ((err.response?.data as { message?: string } | undefined)?.message ??
          'Could not save profile. Please try again.')
        : 'Could not save profile. Please try again.';
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingHorizontal: horizontalPadding },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          {/* Header */}
          <View style={styles.topBar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Go back"
              hitSlop={10}
              style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
              onPress={() => router.back()}>
              <ArrowLeft size={20} color="#1F2937" />
            </Pressable>
          </View>

          <View style={styles.headerBlock}>
            <Text style={[styles.title, isCompact && styles.titleCompact]}>
              {isEditing ? t.editProfileTitle : t.createProfileTitle}
            </Text>
            <Text style={styles.subtitle}>
              {isEditing ? t.editProfileSubtitle : t.createProfileSubtitle}
            </Text>
          </View>

          {/* Form Fields */}
          <View style={styles.form}>
            {/* Name */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>{t.fullNameLabel}</Text>
              <TextInput
                style={[styles.textInput, nameFocused && styles.inputFocused]}
                placeholder={t.fullNamePlaceholder}
                placeholderTextColor="#9CA3AF"
                autoCapitalize="words"
                returnKeyType="done"
                maxLength={80}
                value={name}
                onFocus={() => setNameFocused(true)}
                onBlur={() => setNameFocused(false)}
                onChangeText={(text) => {
                  setName(text);
                  if (error) setError('');
                }}
              />
            </View>

            {/* State */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>{t.stateLabel}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Select state"
                style={({ pressed }) => [styles.selectInput, pressed && styles.pressed]}
                onPress={() => {
                  setSearchQuery('');
                  setPickerType('state');
                }}>
                <Text
                  numberOfLines={1}
                  style={[styles.selectText, !stateName && styles.placeholderText]}>
                  {stateName || t.selectStatePlaceholder}
                </Text>
                <ChevronDown size={18} color="#6B7280" />
              </Pressable>
            </View>

            {/* Current Education Level */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>{t.educationLabel}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Select current education level"
                style={({ pressed }) => [styles.selectInput, pressed && styles.pressed]}
                onPress={() => {
                  setSearchQuery('');
                  setPickerType('education');
                }}>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.selectText,
                    !educationLevel && styles.placeholderText,
                  ]}>
                  {educationLevel || t.selectEducationPlaceholder}
                </Text>
                <ChevronDown size={18} color="#6B7280" />
              </Pressable>
            </View>

            {/* Interesting Fields */}
            <View style={styles.fieldGroup}>
              <View style={styles.labelRow}>
                <Text style={styles.label}>{t.interestsLabel}</Text>
                <Text style={styles.helperCount}>
                  {selectedInterests.length} selected
                </Text>
              </View>

              <View style={styles.chipsWrap}>
                {INTEREST_FIELDS.map((field) => {
                  const active = selectedInterests.includes(field);
                  return (
                    <Pressable
                      key={field}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={field}
                      style={[styles.chip, active && styles.chipActive]}
                      onPress={() => toggleInterest(field)}>
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {field}
                      </Text>
                      {active ? <Check size={14} color={BLUE} /> : null}
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {error ? <Text style={styles.errorText}>{error}</Text> : null}
          </View>

          {/* Submit CTA */}
          <View style={styles.footer}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Save and continue"
              disabled={saving}
              android_ripple={{ color: 'rgba(255,255,255,0.2)' }}
              style={({ pressed }) => [
                styles.primaryButton,
                (!isValid || saving) && styles.primaryButtonDisabled,
                pressed && isValid && !saving && styles.pressed,
              ]}
              onPress={() => void handleSubmit()}>
              {saving ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryButtonText}>
                  {isEditing ? t.saveChanges : t.completeProfile}
                </Text>
              )}
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Responsive LinkedIn-style Picker Modal for State / Education Level */}
      <Modal
        visible={pickerType !== null}
        animationType="slide"
        onRequestClose={() => setPickerType(null)}>
        <SafeAreaView
          style={styles.modalContainer}
          edges={['top', 'bottom']}
          onTouchStart={() => Keyboard.dismiss()}>
          <KeyboardAvoidingView
            style={styles.flex}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View style={styles.modalHeader}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close picker"
                hitSlop={10}
                style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
                onPress={() => setPickerType(null)}>
                <ArrowLeft size={20} color="#1F2937" />
              </Pressable>
              <Text style={styles.modalTitle}>
                {pickerType === 'state'
                  ? 'Select State / Region'
                  : 'Select Education Level'}
              </Text>
              <View style={styles.modalHeaderSpacer} />
            </View>

            <View
              style={styles.searchBox}
              onTouchStart={(e) => e.stopPropagation()}>
              <Search size={16} color="#6B7280" />
              <TextInput
                style={styles.searchInput}
                placeholder={
                  pickerType === 'state'
                    ? 'Search state...'
                    : 'Search education level...'
                }
                placeholderTextColor="#9CA3AF"
                autoFocus={false}
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
              {searchQuery ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  hitSlop={8}
                  onPress={() => setSearchQuery('')}>
                  <X size={16} color="#6B7280" />
                </Pressable>
              ) : null}
            </View>

            <FlatList
              style={styles.flex}
              data={pickerItems}
              keyExtractor={(item) => item}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item }) => {
                const selected =
                  pickerType === 'state'
                    ? item === stateName
                    : item === educationLevel;
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    style={({ pressed }) => [
                      styles.modalItem,
                      selected && styles.modalItemSelected,
                      pressed && styles.pressed,
                    ]}
                    onPress={() => handleSelectPicker(item)}>
                    <Text
                      style={[
                        styles.modalItemText,
                        selected && styles.modalItemTextSelected,
                      ]}>
                      {item}
                    </Text>
                    {selected ? <Check size={18} color={BLUE} /> : null}
                  </Pressable>
                );
              }}
              ListEmptyComponent={
                <Text style={styles.emptyText}>No matching options found.</Text>
              }
            />
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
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
    paddingTop: 12,
    paddingBottom: 24,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 18,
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
  headerBlock: {
    gap: 6,
    marginBottom: 24,
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    color: '#1F2937',
    letterSpacing: -0.4,
  },
  titleCompact: {
    fontSize: 23,
  },
  subtitle: {
    fontSize: 14.5,
    color: '#6B7280',
    lineHeight: 20,
  },
  form: {
    gap: 18,
  },
  fieldGroup: {
    gap: 6,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: {
    fontSize: 13.5,
    fontWeight: '500',
    color: '#4B5563',
  },
  helperCount: {
    fontSize: 12.5,
    fontWeight: '600',
    color: BLUE,
  },
  textInput: {
    height: 48,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#6B7280',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    fontSize: 15.5,
    color: '#1F2937',
  },
  inputFocused: {
    borderWidth: 1.5,
    borderColor: BLUE,
  },
  selectInput: {
    minHeight: 48,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#6B7280',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  selectText: {
    flex: 1,
    fontSize: 15.5,
    color: '#1F2937',
  },
  placeholderText: {
    color: '#9CA3AF',
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1.2,
    borderColor: '#D1D5DB',
    backgroundColor: '#FFFFFF',
  },
  chipActive: {
    borderColor: BLUE,
    backgroundColor: BLUE_LIGHT,
  },
  chipText: {
    fontSize: 13.5,
    fontWeight: '500',
    color: '#374151',
  },
  chipTextActive: {
    color: BLUE,
    fontWeight: '600',
  },
  errorText: {
    fontSize: 13,
    color: '#EF4444',
  },
  footer: {
    marginTop: 'auto',
    paddingTop: 28,
  },
  primaryButton: {
    height: 50,
    borderRadius: 999,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonDisabled: {
    backgroundColor: BLUE_DISABLED,
  },
  primaryButtonText: {
    fontSize: 17,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  pressed: {
    opacity: 0.85,
  },
  modalContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  modalHeaderSpacer: {
    width: 44,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#1F2937',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 46,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#6B7280',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    height: '100%',
    fontSize: 15,
    color: '#1F2937',
  },
  modalItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 15,
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
    gap: 10,
  },
  modalItemSelected: {
    backgroundColor: BLUE_LIGHT,
  },
  modalItemText: {
    flex: 1,
    fontSize: 15,
    color: '#1F2937',
  },
  modalItemTextSelected: {
    color: BLUE,
    fontWeight: '600',
  },
  emptyText: {
    textAlign: 'center',
    paddingVertical: 24,
    fontSize: 14,
    color: '#6B7280',
  },
});
