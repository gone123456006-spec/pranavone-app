import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as SecureStore from 'expo-secure-store';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  BookOpen,
  Bookmark,
  Camera,
  Home,
  PlaySquare,
  Settings,
  User,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuthStore } from '@/store/auth.store';
import { useTranslation } from '@/store/language.store';
import { useAppTheme } from '@/store/theme.store';

const BLUE = '#0A66C2';

export default function ProfileScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const { isDark, colors } = useAppTheme();
  const user = useAuthStore((s) => s.user);
  const storeProfile = useAuthStore((s) => s.profile);
  const avatarKey = user?.id
    ? `pranavone_profile_avatar_${user.id}`
    : 'pranavone_profile_avatar_guest';

  const [avatarUri, setAvatarUri] = useState<string | null>(null);

  useEffect(() => {
    setAvatarUri(null);
    SecureStore.getItemAsync(avatarKey)
      .then((savedUri) => {
        if (savedUri) setAvatarUri(savedUri);
      })
      .catch(() => {});
  }, [avatarKey]);

  const params = useLocalSearchParams<{
    name?: string;
    state?: string;
    educationLevel?: string;
    interests?: string;
  }>();

  const studentName =
    params.name?.trim() || user?.name || storeProfile?.name || 'Student';
  const educationLevel =
    params.educationLevel?.trim() ||
    storeProfile?.educationLevel ||
    '10+2 / Intermediate';
  const stateName = params.state?.trim() || storeProfile?.state || 'India';
  const interests = params.interests
    ? params.interests
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
    : storeProfile?.subjects?.length
      ? storeProfile.subjects
      : ['Physics', 'Mathematics', 'Mock Tests'];

  const saveAvatarUri = async (uri: string | null) => {
    setAvatarUri(uri);
    try {
      if (uri) {
        await SecureStore.setItemAsync(avatarKey, uri);
      } else {
        await SecureStore.deleteItemAsync(avatarKey);
      }
    } catch {
      // Ignore persistence errors on unsupported platforms
    }
  };

  const handlePickFromCamera = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert(t.cameraPermissionTitle, t.cameraPermissionMsg);
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (!result.canceled && result.assets[0]?.uri) {
      await saveAvatarUri(result.assets[0].uri);
    }
  };

  const handlePickFromGallery = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (!result.canceled && result.assets[0]?.uri) {
      await saveAvatarUri(result.assets[0].uri);
    }
  };

  const handleChangePhoto = () => {
    const options: Array<{
      text: string;
      style?: 'default' | 'cancel' | 'destructive';
      onPress?: () => void;
    }> = [
      { text: t.takePhoto, onPress: () => void handlePickFromCamera() },
      { text: t.chooseFromGallery, onPress: () => void handlePickFromGallery() },
    ];

    if (avatarUri) {
      options.push({
        text: t.removePhoto,
        style: 'destructive',
        onPress: () => void saveAvatarUri(null),
      });
    }

    options.push({ text: t.cancel, style: 'cancel' });
    Alert.alert(t.profilePhoto, t.manageDp, options);
  };

  const handleEditProfile = () => {
    router.push({
      pathname: '/create-profile',
      params: {
        identifier: studentName,
        name: studentName,
        state: stateName,
        educationLevel,
        interests: interests.join(', '),
        edit: 'true',
      },
    });
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.bg }]}
      edges={['top', 'bottom']}>
      <ScrollView
        style={[styles.scroll, { backgroundColor: colors.surfaceAlt }]}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {/* Top White/Dark Profile Card */}
        <View style={[styles.topCard, { backgroundColor: colors.surface }]}>
          <View style={styles.headerRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Go back"
              hitSlop={10}
              style={({ pressed }) => [styles.headerBtn, pressed && styles.pressed]}
              onPress={() => router.back()}>
              <ArrowLeft size={26} strokeWidth={2.2} color={colors.textSecondary} />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Settings"
              hitSlop={10}
              style={({ pressed }) => [styles.headerBtn, pressed && styles.pressed]}
              onPress={() =>
                router.push({
                  pathname: '/settings',
                  params: { name: studentName },
                })
              }>
              <Settings size={22} color={colors.textSecondary} />
            </Pressable>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Change profile photo"
            style={({ pressed }) => [styles.avatarWrap, pressed && styles.pressed]}
            onPress={handleChangePhoto}>
            <View
              style={[
                styles.avatarCircle,
                { backgroundColor: colors.chip, borderColor: colors.border },
              ]}>
              {avatarUri ? (
                <Image
                  source={{ uri: avatarUri }}
                  style={styles.avatarImage}
                  contentFit="cover"
                />
              ) : (
                <User size={44} color={colors.textMuted} />
              )}
            </View>
            <View
              style={[
                styles.cameraBadge,
                { backgroundColor: colors.accent, borderColor: colors.surface },
              ]}>
              <Camera size={14} color={isDark ? '#0F0F0F' : '#FFFFFF'} />
            </View>
          </Pressable>

          <Text style={[styles.name, { color: colors.text }]}>{studentName}</Text>
          <Text style={[styles.headline, { color: colors.textSecondary }]}>
            {educationLevel} | {stateName}
          </Text>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="View Pranavone Profile"
            android_ripple={{ color: 'rgba(62,166,255,0.16)' }}
            style={({ pressed }) => [
              styles.outlinePillButton,
              { borderColor: colors.accent },
              pressed && styles.pressedPill,
            ]}
            onPress={handleEditProfile}>
            <Text style={[styles.outlinePillText, { color: colors.accent }]}>
              {t.editPranavoneProfile}
            </Text>
          </Pressable>
        </View>

        <View style={[styles.sectionDivider, { backgroundColor: colors.bg }]} />

        {/* Skills / Interests Section */}
        <View style={[styles.skillsCard, { backgroundColor: colors.surface }]}>
          <View style={styles.skillsHeader}>
            <Text style={[styles.skillsTitle, { color: colors.text }]}>
              {t.skillsInterestedIn}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.edit}
              hitSlop={10}
              onPress={handleEditProfile}>
              <Text style={[styles.editLink, { color: colors.accent }]}>
                {t.edit}
              </Text>
            </Pressable>
          </View>

          <Text style={[styles.skillsSubtitle, { color: colors.textSecondary }]}>
            {t.skillsSubtitle}
          </Text>

          <View style={[styles.innerDivider, { backgroundColor: colors.divider }]} />

          <View style={styles.skillsList}>
            {interests.map((skill) => (
              <Pressable
                key={skill}
                accessibilityRole="button"
                accessibilityLabel={skill}
                onPress={handleEditProfile}>
                <Text style={[styles.skillItem, { color: colors.accent }]}>
                  {skill}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </ScrollView>

      {/* Bottom Tab Bar */}
      <View
        style={[
          styles.bottomNav,
          { backgroundColor: colors.tabBar, borderTopColor: colors.border },
        ]}>
        {[
          { key: 'Home', label: t.navHome, icon: Home },
          { key: 'Course', label: t.navCourse, icon: BookOpen },
          { key: 'Daily', label: t.navDaily, icon: PlaySquare, badge: t.newBadge },
          { key: 'My Batch', label: t.navMyBatch, icon: Bookmark },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = tab.key === 'My Batch';
          return (
            <Pressable
              key={tab.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={tab.label}
              style={styles.navItem}
              onPress={() => {
                if (tab.key === 'Home') {
                  router.replace({
                    pathname: '/home',
                    params: {
                      name: studentName,
                      state: stateName,
                      educationLevel,
                      interests: interests.join(', '),
                    },
                  });
                } else if (tab.key === 'Course') {
                  router.push('/courses');
                }
              }}>
              <View style={styles.navIconWrap}>
                <Icon
                  size={21}
                  color={active ? (isDark ? '#F1F1F1' : BLUE) : colors.textMuted}
                  strokeWidth={active ? 2.3 : 1.8}
                />
                {tab.badge ? (
                  <View style={[styles.navBadge, { backgroundColor: colors.accent }]}>
                    <Text style={[styles.navBadgeText, isDark && { color: '#0F0F0F' }]}>
                      {tab.badge}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text
                style={[
                  styles.navLabel,
                  { color: colors.textMuted },
                  active && { color: isDark ? '#F1F1F1' : BLUE, fontWeight: '700' },
                ]}>
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  scroll: {
    flex: 1,
    backgroundColor: '#F3F6F8',
  },
  scrollContent: {
    paddingBottom: 24,
  },
  topCard: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 22,
    alignItems: 'center',
  },
  headerRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  headerBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarWrap: {
    position: 'relative',
    marginBottom: 14,
  },
  avatarCircle: {
    width: 94,
    height: 94,
    borderRadius: 47,
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  cameraBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: BLUE,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: {
    fontSize: 23,
    fontWeight: '600',
    color: '#111827',
    textAlign: 'center',
  },
  headline: {
    marginTop: 6,
    fontSize: 14.5,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: 20,
  },
  outlinePillButton: {
    marginTop: 16,
    paddingHorizontal: 20,
    height: 38,
    borderRadius: 999,
    borderWidth: 1.2,
    borderColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outlinePillText: {
    fontSize: 14.5,
    fontWeight: '600',
    color: BLUE,
  },
  sectionDivider: {
    height: 8,
    backgroundColor: '#F3F6F8',
  },
  skillsCard: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 18,
  },
  skillsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  skillsTitle: {
    fontSize: 16.5,
    fontWeight: '700',
    color: '#111827',
  },
  editLink: {
    fontSize: 14.5,
    fontWeight: '600',
    color: BLUE,
  },
  skillsSubtitle: {
    fontSize: 14,
    color: '#6B7280',
    lineHeight: 20,
  },
  innerDivider: {
    height: 1,
    backgroundColor: '#E5E7EB',
    marginVertical: 16,
  },
  skillsList: {
    gap: 12,
  },
  skillItem: {
    fontSize: 15.5,
    fontWeight: '600',
    color: BLUE,
  },
  bottomNav: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
    paddingTop: 6,
    paddingBottom: 4,
  },
  navItem: {
    flex: 1,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  navIconWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navBadge: {
    position: 'absolute',
    top: -6,
    right: -24,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
    backgroundColor: BLUE,
  },
  navBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  navLabel: {
    fontSize: 11,
    fontWeight: '500',
    color: '#6B7280',
  },
  navLabelActive: {
    color: BLUE,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.75,
  },
  pressedPill: {
    backgroundColor: '#E8F1FA',
  },
});
