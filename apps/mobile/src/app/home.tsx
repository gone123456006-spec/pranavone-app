import { Image } from 'expo-image';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  Bell,
  BookOpen,
  Search,
  User,
} from 'lucide-react-native';
import { useCallback, useState } from 'react';
import {
  Keyboard,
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
import { EmptyStateIllustration } from '@/components/empty-state-illustration';
import { useAuthStore } from '@/store/auth.store';
import { useCoursesStore } from '@/store/courses.store';
import { useTranslation } from '@/store/language.store';
import { useAppTheme } from '@/store/theme.store';

const BLUE = '#000000';
const GREEN = '#000000';

const DEFAULT_SKILLS = [
  'Physics',
  'Mathematics',
  'Chemistry',
  'Biology',
];

function FeaturedThumb({ accent }: { accent: string }) {
  return (
    <Svg width={115} height={130} viewBox="0 0 115 130" fill="none">
      <Rect width="115" height="130" fill={accent} fillOpacity={0.25} />
      <Path d="M15 95C35 70 65 110 95 75" stroke="#8B5CF6" strokeWidth="6" strokeOpacity={0.35} strokeLinecap="round" />
      <Path d="M22 72L48 60L70 72L44 84Z" fill="#A3E635" />
      <Path d="M56 50L82 38L104 50L78 62Z" fill="#84CC16" />
      <Path d="M84 26L106 16L115 22V34L102 40Z" fill="#65A30D" />
    </Svg>
  );
}

function CourseThumb({
  bg,
  variant,
}: {
  bg: string;
  variant: 'lab' | 'blocks';
}) {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 210 112" fill="none">
      <Rect width="210" height="112" fill={bg} />
      {variant === 'lab' ? (
        <>
          <Circle cx="105" cy="48" r="24" fill="#FEF3C7" />
          <Circle cx="105" cy="48" r="13" fill="#F59E0B" />
          <Circle cx="65" cy="64" r="10" fill="#B45309" />
          <Rect x="57" y="74" width="16" height="22" rx="4" fill="#92400E" />
          <Circle cx="145" cy="54" r="8" fill="#F2CFA0" />
          <Path d="M135 64H155L158 96H132L135 64Z" fill="#4B5563" />
        </>
      ) : (
        <>
          <Rect x="22" y="42" width="68" height="36" rx="4" fill="#FFFFFF" />
          <Rect x="108" y="24" width="76" height="62" rx="6" fill="#6D28D9" />
          <Rect x="122" y="38" width="48" height="10" rx="3" fill="#DDD6FE" />
          <Circle cx="146" cy="66" r="10" fill="#A78BFA" />
        </>
      )}
    </Svg>
  );
}

function getTimeGreeting(t: { goodMorning: string; goodAfternoon: string; goodEvening: string }): string {
  const hour = new Date().getHours();
  if (hour < 12) return t.goodMorning;
  if (hour < 17) return t.goodAfternoon;
  return t.goodEvening;
}

export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const { isDark, colors } = useAppTheme();
  const courses = useCoursesStore((s) => s.courses);
  const syncCoursesFromBackend = useCoursesStore((s) => s.syncCoursesFromBackend);
  const { width } = useWindowDimensions();

  useFocusEffect(
    useCallback(() => {
      void syncCoursesFromBackend(true);
    }, [syncCoursesFromBackend]),
  );
  const user = useAuthStore((s) => s.user);
  const storeProfile = useAuthStore((s) => s.profile);
  const params = useLocalSearchParams<{
    name?: string;
    state?: string;
    educationLevel?: string;
    interests?: string;
  }>();

  const [search, setSearch] = useState('');

  const skills = params.interests
    ? params.interests
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : storeProfile?.subjects?.length
      ? storeProfile.subjects
      : DEFAULT_SKILLS;
  const [selectedSkill, setSelectedSkill] = useState(skills[0] ?? 'Physics');

  const studentName =
    params.name?.trim() || user?.name || storeProfile?.name || 'Student';
  const featuredCardWidth = Math.min(310, Math.round(width * 0.8));
  const pickCardWidth = Math.min(220, Math.round(width * 0.56));

  const filteredCourses = courses.filter((item) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      item.title.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      item.instructor.toLowerCase().includes(q)
    );
  });

  const featuredCourses = [...courses]
    .sort((a, b) => Number(Boolean(b.liveSession?.isLive)) - Number(Boolean(a.liveSession?.isLive)))
    .slice(0, 5);

  const skillCourses = courses.filter(
    (c) =>
      c.category.toLowerCase() === selectedSkill.toLowerCase() ||
      c.title.toLowerCase().includes(selectedSkill.toLowerCase()),
  );

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.bg }]}
      edges={['top']}
      onTouchStart={() => Keyboard.dismiss()}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}>
        {/* Top Greeting + Profile & Notification Icons + Pill Search */}
        <View style={[styles.topControls, { backgroundColor: colors.bg }]}>
          <View style={styles.headerRow}>
            <View style={styles.greetingBlock}>
              <Text style={[styles.timeGreeting, { color: colors.textSecondary }]}>
                {getTimeGreeting(t)}
              </Text>
              <Text numberOfLines={1} style={[styles.userName, { color: colors.text }]}>
                {studentName}
              </Text>
            </View>

            <View style={styles.headerActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Notifications"
                hitSlop={8}
                style={({ pressed }) => [
                  styles.iconButton,
                  { backgroundColor: colors.chip },
                  pressed && styles.pressed,
                ]}
                onPress={() =>
                  router.push({
                    pathname: '/notifications',
                    params: { name: studentName },
                  })
                }>
                <Bell size={20} color={colors.text} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Profile"
                hitSlop={8}
                style={({ pressed }) => [
                  styles.iconButton,
                  { backgroundColor: colors.chip },
                  pressed && styles.pressed,
                ]}
                onPress={() =>
                  router.push({
                    pathname: '/profile',
                    params: {
                      name: studentName,
                      state: params.state,
                      educationLevel: params.educationLevel,
                      interests: skills.join(', '),
                    },
                  })
                }>
                <User size={20} color={colors.accent} />
              </Pressable>
            </View>
          </View>

          <View
            style={[
              styles.searchBar,
              { backgroundColor: colors.inputBg, borderColor: colors.border },
            ]}
            onTouchStart={(e) => e.stopPropagation()}>
            <Search size={19} color={colors.textMuted} />
            <TextInput
              style={[styles.searchInput, { color: colors.text }]}
              placeholder={t.searchHomePlaceholder}
              placeholderTextColor={colors.textMuted}
              value={search}
              onChangeText={setSearch}
            />
          </View>
        </View>

        {/* Featured Horizontal Cards Band (Real Backend Courses Only) */}
        {featuredCourses.length > 0 ? (
          <View style={[styles.featuredBand, { backgroundColor: colors.surfaceAlt }]}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.featuredList}>
              {featuredCourses.map((course) => {
                const isLive = Boolean(course.liveSession?.isLive);
                return (
                  <Pressable
                    key={course.id}
                    accessibilityRole="button"
                    accessibilityLabel={course.title}
                    style={({ pressed }) => [
                      styles.featuredCard,
                      {
                        width: featuredCardWidth,
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                      },
                      pressed && styles.pressed,
                    ]}
                    onPress={() =>
                      isLive
                        ? router.push({
                            pathname: '/course/watch',
                            params: { courseId: course.id, mode: 'live' },
                          })
                        : router.push({
                            pathname: '/course/[id]',
                            params: { id: course.id },
                          })
                    }>
                    <View style={styles.featuredLeft}>
                      <View
                        style={[
                          styles.newBadge,
                          {
                            backgroundColor: isLive ? '#DC2626' : colors.accentSoft,
                          },
                        ]}>
                        <Text
                          style={[
                            styles.newBadgeText,
                            {
                              color: isLive ? '#FFFFFF' : colors.accent,
                            },
                          ]}>
                          {isLive ? t.liveNow : course.deliveryMode}
                        </Text>
                      </View>
                      <Text numberOfLines={3} style={[styles.featuredTitle, { color: colors.text }]}>
                        {course.title}
                      </Text>
                      <Text style={[styles.featuredMeta, { color: colors.textSecondary }]}>
                        {course.instructor} · {course.targetClass}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.featuredArt,
                        Boolean(course.thumbnailUrl) && styles.featuredArtThumb,
                      ]}>
                      {course.thumbnailUrl ? (
                        <View
                          style={[
                            styles.featuredThumbBox,
                            { backgroundColor: course.bannerBg },
                          ]}>
                          <Image
                            source={{ uri: course.thumbnailUrl }}
                            style={StyleSheet.absoluteFill}
                            contentFit="cover"
                            transition={150}
                          />
                        </View>
                      ) : (
                        <FeaturedThumb accent={course.bannerAccent} />
                      )}
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        {/* Top Picks for Student */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            {t.topPicksFor} {studentName}
          </Text>

          {filteredCourses.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.picksList}>
              {filteredCourses.map((course, idx) => {
                const isLive = Boolean(course.liveSession?.isLive);
                return (
                  <Pressable
                    key={course.id}
                    accessibilityRole="button"
                    accessibilityLabel={course.title}
                    style={({ pressed }) => [
                      styles.pickCard,
                      { width: pickCardWidth },
                      pressed && styles.pressed,
                    ]}
                    onPress={() =>
                      isLive
                        ? router.push({
                            pathname: '/course/watch',
                            params: { courseId: course.id, mode: 'live' },
                          })
                        : router.push({
                            pathname: '/course/[id]',
                            params: { id: course.id },
                          })
                    }>
                    <View
                      style={[
                        styles.thumbBox,
                        { backgroundColor: course.bannerBg },
                      ]}>
                      {course.thumbnailUrl ? (
                        <Image
                          source={{ uri: course.thumbnailUrl }}
                          style={StyleSheet.absoluteFill}
                          contentFit="cover"
                          transition={150}
                        />
                      ) : (
                        <CourseThumb
                          bg={course.bannerBg}
                          variant={idx % 2 === 0 ? 'lab' : 'blocks'}
                        />
                      )}
                      <View
                        style={[
                          styles.durationBadge,
                          isLive && { backgroundColor: '#DC2626' },
                        ]}>
                        <Text style={styles.durationText}>
                          {isLive ? t.liveNow : course.duration}
                        </Text>
                      </View>
                    </View>

                    <Text
                      style={[
                        styles.courseLabel,
                        { color: isLive ? '#DC2626' : colors.textSecondary },
                      ]}>
                      {isLive ? `${t.courseLabel} · ${t.liveNow}` : course.targetClass}
                    </Text>
                    <Text numberOfLines={2} style={[styles.courseTitle, { color: colors.text }]}>
                      {course.title}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : (
            <View style={{ paddingHorizontal: 16, paddingVertical: 18, alignItems: 'center', gap: 8 }}>
              <EmptyStateIllustration variant="courses" size={156} />
              <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>
                {t.noCoursesFound}
              </Text>
              <Text style={{ fontSize: 13.5, color: colors.textSecondary, textAlign: 'center' }}>
                {t.noCoursesSubtitle}
              </Text>
            </View>
          )}
        </View>

        {/* Learn top skills for people like you */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            {t.learnTopSkills}
          </Text>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.skillsRow}>
            {skills.map((skill) => {
              const active = skill === selectedSkill;
              return (
                <Pressable
                  key={skill}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={[
                    styles.skillPill,
                    { backgroundColor: colors.chip, borderColor: colors.border },
                    active && {
                      backgroundColor: isDark ? '#F1F1F1' : BLUE,
                      borderColor: isDark ? '#F1F1F1' : BLUE,
                    },
                  ]}
                  onPress={() => setSelectedSkill(skill)}>
                  <Text
                    style={[
                      styles.skillPillText,
                      { color: colors.text },
                      active && { color: isDark ? '#0F0F0F' : '#FFFFFF' },
                    ]}>
                    {skill}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {skillCourses.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.picksList}>
              {skillCourses.map((course, idx) => (
                <Pressable
                  key={course.id}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.pickCard,
                    { width: pickCardWidth },
                    pressed && styles.pressed,
                  ]}
                  onPress={() =>
                    router.push({
                      pathname: '/course/[id]',
                      params: { id: course.id },
                    })
                  }>
                  <View
                    style={[
                      styles.thumbBox,
                      { backgroundColor: course.bannerBg },
                    ]}>
                    {course.thumbnailUrl ? (
                      <Image
                        source={{ uri: course.thumbnailUrl }}
                        style={StyleSheet.absoluteFill}
                        contentFit="cover"
                        transition={150}
                      />
                    ) : (
                      <CourseThumb
                        bg={course.bannerBg}
                        variant={idx % 2 === 0 ? 'blocks' : 'lab'}
                      />
                    )}
                    <View style={styles.durationBadge}>
                      <Text style={styles.durationText}>{course.duration}</Text>
                    </View>
                  </View>
                  <Text style={[styles.courseLabel, { color: colors.textSecondary }]}>
                    {course.category}
                  </Text>
                  <Text numberOfLines={2} style={[styles.courseTitle, { color: colors.text }]}>
                    {course.title}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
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
    paddingBottom: 100,
  },
  topControls: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
    gap: 12,
    backgroundColor: '#FFFFFF',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  greetingBlock: {
    flex: 1,
    gap: 1,
  },
  timeGreeting: {
    fontSize: 12.5,
    fontWeight: '500',
    color: '#6B7280',
  },
  userName: {
    fontSize: 19,
    fontWeight: '700',
    color: '#1F2937',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#F2F3F5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 46,
    borderRadius: 999,
    backgroundColor: '#F2F3F5',
    paddingHorizontal: 16,
  },
  searchInput: {
    flex: 1,
    height: '100%',
    fontSize: 15,
    color: '#1F2937',
  },
  featuredBand: {
    backgroundColor: '#F3F6F8',
    paddingVertical: 14,
  },
  featuredList: {
    paddingHorizontal: 16,
    gap: 12,
  },
  featuredCard: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    minHeight: 130,
  },
  featuredLeft: {
    flex: 1,
    padding: 14,
    justifyContent: 'space-between',
    gap: 6,
  },
  newBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: '#E5E7EB',
  },
  newBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#374151',
  },
  featuredTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1F2937',
    lineHeight: 20,
  },
  featuredMeta: {
    fontSize: 12,
    color: '#6B7280',
  },
  featuredArt: {
    width: 105,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  featuredArtThumb: {
    width: 144,
    paddingVertical: 12,
    paddingRight: 12,
    alignItems: 'center',
  },
  featuredThumbBox: {
    position: 'relative',
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 8,
    overflow: 'hidden',
  },
  section: {
    paddingTop: 22,
    gap: 12,
  },
  sectionTitle: {
    paddingHorizontal: 16,
    fontSize: 18,
    fontWeight: '700',
    color: '#1F2937',
  },
  picksList: {
    paddingHorizontal: 16,
    gap: 12,
  },
  pickCard: {
    gap: 6,
  },
  thumbBox: {
    position: 'relative',
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  durationBadge: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: 'rgba(17, 24, 39, 0.85)',
  },
  durationText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  courseLabel: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
  },
  courseTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#1F2937',
    lineHeight: 19,
  },
  skillsRow: {
    paddingHorizontal: 16,
    gap: 8,
  },
  skillPill: {
    minHeight: 36,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#6B7280',
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
  },
  skillPillActive: {
    borderColor: GREEN,
    backgroundColor: GREEN,
  },
  skillPillText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#374151',
  },
  skillPillTextActive: {
    color: '#FFFFFF',
  },
  bottomNav: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
    paddingTop: 8,
    paddingBottom: 8,
  },
  navItem: {
    flex: 1,
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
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
    opacity: 0.85,
  },
});
