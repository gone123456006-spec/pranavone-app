import { useRouter } from 'expo-router';
import {
  BookOpen,
  Bookmark,
  ChevronRight,
  Home,
  PlaySquare,
  Search,
  Sparkles,
  X,
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { COURSES_DATA, type CourseItem } from '@/data/courses';
import { useTranslation } from '@/store/language.store';
import { useAppTheme } from '@/store/theme.store';

const BLUE = '#0A66C2';
const BLUE_LIGHT = '#E8F1FA';
const GREEN = '#057642';

const CATEGORIES = ['All', 'Physics', 'Mathematics', 'Chemistry', 'Biology'];

function CourseBanner({ course }: { course: CourseItem }) {
  return (
    <View style={[styles.banner, { backgroundColor: course.bannerBg }]}>
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 320 180"
        preserveAspectRatio="xMidYMid slice"
        style={StyleSheet.absoluteFill}>
        <Rect width="320" height="180" fill={course.bannerBg} />
        <Circle cx="265" cy="40" r="64" fill={course.bannerAccent} fillOpacity={0.12} />
        <Circle cx="52" cy="150" r="52" fill={course.bannerAccent} fillOpacity={0.1} />
        <Path
          d="M210 180C210 142 235 122 260 122C285 122 310 142 310 180Z"
          fill={course.bannerAccent}
          fillOpacity={0.18}
        />
      </Svg>

      <View style={styles.bannerContent}>
        <View style={styles.bannerTopTag}>
          <Sparkles size={12} color={course.bannerAccent} />
          <Text style={[styles.bannerTopText, { color: course.bannerAccent }]}>
            {course.category.toUpperCase()} · {course.language}
          </Text>
        </View>

        <Text
          numberOfLines={2}
          style={[styles.bannerHeadline, { color: '#111827' }]}>
          {course.title}
        </Text>

        <Text style={styles.bannerSubtext}>
          {course.instructor} · {course.videos.length}
        </Text>
      </View>

      <View style={styles.durationBadge}>
        <Text style={styles.durationBadgeText}>{course.duration}</Text>
      </View>
    </View>
  );
}

export default function CoursesScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const { isDark, colors } = useAppTheme();
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');

  const categoryLabels: Record<string, string> = {
    All: t.catAll,
    Physics: t.catPhysics,
    Mathematics: t.catMaths,
    Chemistry: t.catChemistry,
    Biology: t.catBiology,
  };

  const filteredCourses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return COURSES_DATA.filter((course) => {
      const matchesCat =
        selectedCategory === 'All' || course.category === selectedCategory;
      const matchesQuery =
        !q ||
        course.title.toLowerCase().includes(q) ||
        course.category.toLowerCase().includes(q) ||
        course.instructor.toLowerCase().includes(q);
      return matchesCat && matchesQuery;
    });
  }, [search, selectedCategory]);

  const openCourse = (courseId: string) => {
    router.push({
      pathname: '/course/[id]',
      params: { id: courseId },
    });
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.bg }]}
      edges={['top', 'bottom']}>
      {/* Header + Pill Search */}
      <View
        style={[
          styles.topHeader,
          { backgroundColor: colors.bg, borderBottomColor: colors.border },
        ]}>
        <Text style={[styles.headerTitle, { color: colors.text }]}>
          {t.coursesTitle}
        </Text>

        <View
          style={[
            styles.searchBar,
            { backgroundColor: colors.inputBg, borderColor: colors.border },
          ]}>
          <Search size={19} color={colors.textMuted} />
          <TextInput
            style={[styles.searchInput, { color: colors.text }]}
            placeholder={t.searchCoursesPlaceholder}
            placeholderTextColor={colors.textMuted}
            value={search}
            onChangeText={setSearch}
          />
          {search ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              hitSlop={8}
              onPress={() => setSearch('')}>
              <X size={16} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoriesRow}>
          {CATEGORIES.map((category) => {
            const active = category === selectedCategory;
            return (
              <Pressable
                key={category}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[
                  styles.catPill,
                  { backgroundColor: colors.chip, borderColor: colors.border },
                  active && {
                    backgroundColor: isDark ? '#F1F1F1' : BLUE,
                    borderColor: isDark ? '#F1F1F1' : BLUE,
                  },
                ]}
                onPress={() => setSelectedCategory(category)}>
                <Text
                  style={[
                    styles.catText,
                    { color: colors.text },
                    active && { color: isDark ? '#0F0F0F' : '#FFFFFF' },
                  ]}>
                  {categoryLabels[category] ?? category}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Full-Width Batch/Course Cards */}
      <FlatList
        data={filteredCourses}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[
          styles.listContent,
          { backgroundColor: colors.bg },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        renderItem={({ item, index }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={item.title}
            style={({ pressed }) => [
              styles.courseCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
              pressed && styles.pressed,
            ]}
            onPress={() => openCourse(item.id)}>
            <CourseBanner course={item} />

            <View style={styles.cardBody}>
              <View style={styles.metaHeader}>
                <Text style={[styles.courseLabel, { color: colors.accent }]}>
                  {item.targetClass}
                </Text>
                <View
                  style={[
                    styles.langPill,
                    { backgroundColor: colors.chip, borderColor: colors.border },
                  ]}>
                  <Text style={[styles.langText, { color: colors.textSecondary }]}>
                    {item.language}
                  </Text>
                </View>
              </View>

              <Text numberOfLines={2} style={[styles.courseTitle, { color: colors.text }]}>
                {item.title}
              </Text>

              <View style={styles.statusRow}>
                <View
                  style={[
                    styles.statusDot,
                    item.deliveryMode === 'Recorded' && styles.statusDotRecorded,
                  ]}
                />
                <Text style={[styles.statusText, { color: colors.textSecondary }]}>
                  <Text style={[styles.statusMode, { color: colors.text }]}>
                    {item.deliveryMode}
                  </Text>
                  {'  |  '}
                  {t.startedOn} {item.startedOn}
                </Text>
              </View>

              <View style={[styles.footerRow, { borderTopColor: colors.divider }]}>
                {index === 0 ? (
                  <View style={styles.priceGroup}>
                    <Text style={[styles.priceCut, { color: colors.textMuted }]}>
                      {item.price}
                    </Text>
                    <View style={styles.freeBadge}>
                      <Text style={styles.freeBadgeText}>{t.free}</Text>
                    </View>
                  </View>
                ) : (
                  <Text style={[styles.priceText, { color: colors.text }]}>
                    {item.price}
                  </Text>
                )}

                <View style={styles.actionGroup}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Watch ${item.title}`}
                    android_ripple={{ color: 'rgba(62,166,255,0.16)' }}
                    style={({ pressed }) => [
                      styles.exploreBtn,
                      {
                        backgroundColor: colors.accentSoft,
                        borderColor: colors.border,
                      },
                      pressed && styles.pressed,
                    ]}
                    onPress={() => openCourse(item.id)}>
                    <Text style={[styles.exploreBtnText, { color: colors.accent }]}>
                      {t.watchVideos}
                    </Text>
                    <ChevronRight size={16} color={colors.accent} />
                  </Pressable>
                </View>
              </View>
            </View>
          </Pressable>
        )}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <BookOpen size={28} color={colors.accent} />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              {t.noCoursesFound}
            </Text>
            <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
              {t.noCoursesSubtitle}
            </Text>
          </View>
        }
      />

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
          const active = tab.key === 'Course';
          return (
            <Pressable
              key={tab.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={tab.label}
              style={styles.navItem}
              onPress={() => {
                if (tab.key === 'Home') {
                  router.replace('/home');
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
  topHeader: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#1F2937',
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
  categoriesRow: {
    gap: 8,
  },
  catPill: {
    minHeight: 36,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#6B7280',
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
  },
  catPillActive: {
    borderColor: GREEN,
    backgroundColor: GREEN,
  },
  catText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#374151',
  },
  catTextActive: {
    color: '#FFFFFF',
  },
  listContent: {
    padding: 16,
    gap: 16,
    flexGrow: 1,
    backgroundColor: '#F3F6F8',
  },
  courseCard: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  banner: {
    position: 'relative',
    width: '100%',
    aspectRatio: 16 / 9,
    justifyContent: 'center',
    paddingHorizontal: 18,
    overflow: 'hidden',
  },
  bannerContent: {
    gap: 6,
    paddingRight: 28,
  },
  bannerTopTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  bannerTopText: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  bannerHeadline: {
    fontSize: 20,
    fontWeight: '700',
    lineHeight: 26,
    letterSpacing: -0.3,
  },
  bannerSubtext: {
    fontSize: 13,
    fontWeight: '500',
    color: '#4B5563',
  },
  durationBadge: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
    backgroundColor: 'rgba(17, 24, 39, 0.85)',
  },
  durationBadgeText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  cardBody: {
    padding: 14,
    gap: 6,
  },
  metaHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  courseLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#6B7280',
  },
  langPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: BLUE_LIGHT,
  },
  langText: {
    fontSize: 11,
    fontWeight: '700',
    color: BLUE,
  },
  courseTitle: {
    fontSize: 16.5,
    fontWeight: '700',
    color: '#1F2937',
    lineHeight: 22,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 2,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#DC2626',
  },
  statusDotRecorded: {
    backgroundColor: BLUE,
  },
  statusMode: {
    fontWeight: '700',
    color: '#1F2937',
  },
  statusText: {
    fontSize: 13,
    color: '#4B5563',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  priceText: {
    fontSize: 16.5,
    fontWeight: '700',
    color: '#111827',
  },
  priceGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  priceCut: {
    fontSize: 14.5,
    fontWeight: '600',
    color: '#9CA3AF',
    textDecorationLine: 'line-through',
  },
  freeBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: GREEN,
  },
  freeBadgeText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  actionGroup: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  exploreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1.2,
    borderColor: BLUE,
    backgroundColor: '#FFFFFF',
  },
  exploreBtnText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: BLUE,
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1F2937',
  },
  emptySubtitle: {
    fontSize: 13.5,
    color: '#6B7280',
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
    opacity: 0.85,
  },
});
