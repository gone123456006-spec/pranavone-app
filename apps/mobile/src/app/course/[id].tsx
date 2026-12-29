import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  CheckCircle2,
  Clock,
  Play,
  PlayCircle,
  User,
} from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EmptyStateIllustration } from '@/components/empty-state-illustration';
import { type CourseVideo } from '@/data/courses';
import { prefetchCourseMedia, prefetchLessonMedia, useCoursesStore } from '@/store/courses.store';
import {
  destroyParkedMiniPlayer,
  getParkedMiniVideoId,
  useMiniPlayerStore,
} from '@/store/mini-player.store';
import { useTranslation } from '@/store/language.store';
import { useAppTheme } from '@/store/theme.store';

const BLUE = '#000000';
const BLUE_LIGHT = '#F3F4F6';

export default function CourseDetailScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const { isDark, colors } = useAppTheme();
  const { width } = useWindowDimensions();
  const params = useLocalSearchParams<{ id?: string }>();
  const courses = useCoursesStore((s) => s.courses);

  const course = params.id
    ? courses.find((c) => c.id === params.id)
    : courses[0];

  const [activeVideo, setActiveVideo] = useState<CourseVideo | undefined>(
    course?.videos[0],
  );
  const [activeTab, setActiveTab] = useState<'contents' | 'overview'>(
    'contents',
  );
  const hadCourseRef = useRef(Boolean(course));
  const redirectedRef = useRef(false);

  // Navigate away cleanly if this course is deleted in real time
  useEffect(() => {
    if (course) {
      hadCourseRef.current = true;
      return;
    }
    if (params.id && hadCourseRef.current && !redirectedRef.current) {
      redirectedRef.current = true;
      if (useMiniPlayerStore.getState().session?.courseId === params.id) {
        destroyParkedMiniPlayer();
        useMiniPlayerStore.getState().closeMiniPlayer();
      }
      router.replace('/courses');
    }
  }, [course, params.id, router]);

  // Keep activeVideo valid when lessons are added or deleted
  useEffect(() => {
    if (!course) return;
    if (!course.videos.length) {
      if (activeVideo) setActiveVideo(undefined);
      return;
    }
    if (!activeVideo || !course.videos.some((v) => v.id === activeVideo.id)) {
      setActiveVideo(course.videos[0]);
    }
  }, [course, activeVideo]);

  // Prefetch lesson signed Firebase URLs while browsing the course
  useEffect(() => {
    if (course?.id && course?.videos?.length) {
      prefetchCourseMedia(course.id, course.videos);
    }
  }, [course?.id, course?.videos]);

  if (!course) {
    return (
      <SafeAreaView
        style={[styles.safeArea, { backgroundColor: colors.bg }]}
        edges={['top', 'bottom']}>
        <View
          style={[
            styles.header,
            { backgroundColor: colors.bg, borderBottomColor: colors.border },
          ]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            hitSlop={10}
            style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
            onPress={() => router.back()}>
            <ArrowLeft size={24} strokeWidth={2.2} color={colors.text} />
          </Pressable>
          <Text numberOfLines={1} style={[styles.headerTitle, { color: colors.text }]}>
            {t.coursesTitle}
          </Text>
          <View style={styles.headerSpacer} />
        </View>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 }}>
          <EmptyStateIllustration variant="courses" size={184} />
          <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>
            {t.noCoursesFound}
          </Text>
          <Text style={{ fontSize: 13.5, color: colors.textSecondary, textAlign: 'center' }}>
            {t.noCoursesSubtitle}
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const playerHeight = Math.round((width * 9) / 16);

  const handlePlayVideo = (video: CourseVideo) => {
    setActiveVideo(video);
    if (getParkedMiniVideoId() && getParkedMiniVideoId() !== video.id) {
      destroyParkedMiniPlayer();
    }
    if (course?.id && (!video.videoUrl || video.hasProtectedMedia)) {
      prefetchLessonMedia(course.id, video.id);
    }
    router.push({
      pathname: '/course/watch',
      params: { courseId: course.id, videoId: video.id },
    });
  };

  const handleJoinLive = () => {
    router.push({
      pathname: '/course/watch',
      params: { courseId: course.id, mode: 'live' },
    });
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.bg }]}
      edges={['top', 'bottom']}>
      {/* Clean LinkedIn Learning Top Bar */}
      <View
        style={[
          styles.header,
          { backgroundColor: colors.bg, borderBottomColor: colors.border },
        ]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={10}
          style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
          onPress={() => router.back()}>
          <ArrowLeft size={24} strokeWidth={2.2} color={colors.text} />
        </Pressable>
        <Text numberOfLines={1} style={[styles.headerTitle, { color: colors.text }]}>
          {course.category} · {course.targetClass}
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      {/* 16:9 Inline Video Player / Preview Poster */}
      <View style={[styles.playerWrap, { height: playerHeight }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            activeVideo ? `Play ${activeVideo.title}` : course.title
          }
          style={[styles.posterOverlay, { backgroundColor: course.bannerBg }]}
          onPress={() => {
            if (course.liveSession?.isLive) {
              handleJoinLive();
            } else if (activeVideo) {
              handlePlayVideo(activeVideo);
            }
          }}>
          {course.thumbnailUrl ? (
            <>
              <Image
                source={{ uri: course.thumbnailUrl }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                transition={150}
              />
              <View style={[StyleSheet.absoluteFill, styles.posterScrim]} />
            </>
          ) : null}
          <View
            style={[
              styles.posterPlayBtn,
              Boolean(course.thumbnailUrl) && styles.posterPlayBtnOverlay,
            ]}>
            <Play size={26} color="#FFFFFF" fill="#FFFFFF" />
          </View>
          {!course.thumbnailUrl ? (
            <>
              <Text numberOfLines={1} style={styles.posterTitle}>
                {course.liveSession?.isLive
                  ? course.liveSession.title
                  : activeVideo?.title ?? course.title}
              </Text>
              <Text style={styles.posterHint}>
                {course.liveSession?.isLive
                  ? t.joinLive
                  : activeVideo
                    ? t.tapToStartWatching
                    : 'Lessons will appear here once published'}
              </Text>
            </>
          ) : null}
        </Pressable>
      </View>

      <ScrollView
        style={[styles.scroll, { backgroundColor: colors.surfaceAlt }]}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {/* Course Summary Header */}
        <View
          style={[
            styles.summaryCard,
            { backgroundColor: colors.surface, borderBottomColor: colors.border },
          ]}>
          <View style={styles.metaTopRow}>
            <Text style={[styles.courseLabel, { color: colors.accent }]}>
              {course.targetClass} · {course.language}
            </Text>
            <View style={[styles.modePill, { backgroundColor: colors.chip }]}>
              <Text style={[styles.modeText, { color: colors.textSecondary }]}>
                {course.deliveryMode}
              </Text>
            </View>
          </View>

          <Text style={[styles.courseTitle, { color: colors.text }]}>
            {course.title}
          </Text>

          <View style={styles.metaRow}>
            <View style={styles.metaItem}>
              <User size={14} color={colors.textMuted} />
              <Text style={[styles.metaText, { color: colors.textSecondary }]}>
                {course.instructor}
              </Text>
            </View>
            <View style={styles.metaItem}>
              <Clock size={14} color={colors.textMuted} />
              <Text style={[styles.metaText, { color: colors.textSecondary }]}>
                {course.duration}
              </Text>
            </View>
            <View style={styles.metaItem}>
              <BookOpen size={14} color={colors.textMuted} />
              <Text style={[styles.metaText, { color: colors.textSecondary }]}>
                {course.videos.length} {t.videosCount}
              </Text>
            </View>
          </View>

          {/* LinkedIn-style Segmented Tabs */}
          <View style={[styles.tabsRow, { borderBottomColor: colors.border }]}>
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === 'contents' }}
              style={[
                styles.tabBtn,
                activeTab === 'contents' && { borderBottomColor: colors.accent },
              ]}
              onPress={() => setActiveTab('contents')}>
              <Text
                style={[
                  styles.tabText,
                  { color: colors.textMuted },
                  activeTab === 'contents' && { color: colors.accent },
                ]}>
                {t.contents}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === 'overview' }}
              style={[
                styles.tabBtn,
                activeTab === 'overview' && { borderBottomColor: colors.accent },
              ]}
              onPress={() => setActiveTab('overview')}>
              <Text
                style={[
                  styles.tabText,
                  { color: colors.textMuted },
                  activeTab === 'overview' && { color: colors.accent },
                ]}>
                {t.overview}
              </Text>
            </Pressable>
          </View>
        </View>

        {activeTab === 'contents' ? (
          <View style={[styles.contentsCard, { backgroundColor: colors.surface }]}>
            {course.liveSession?.isLive ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={course.liveSession.title}
                style={({ pressed }) => [
                  styles.liveBannerRow,
                  { backgroundColor: colors.accentSoft, borderColor: colors.border },
                  pressed && styles.pressed,
                ]}
                onPress={handleJoinLive}>
                <View style={[styles.liveBadge, { backgroundColor: '#DC2626' }]}>
                  <View
                    style={[
                      styles.liveDot,
                      { backgroundColor: '#FFFFFF' },
                    ]}
                  />
                  <Text
                    style={[
                      styles.liveBadgeText,
                      { color: '#FFFFFF' },
                    ]}>
                    {t.liveNow}
                  </Text>
                </View>
                <View style={styles.videoInfo}>
                  <Text style={[styles.videoChapter, { color: colors.accent }]}>
                    {course.liveSession.instructor} · {course.liveSession.viewerCount} {t.watching}
                  </Text>
                  <Text numberOfLines={2} style={[styles.videoTitle, { color: colors.text }]}>
                    {course.liveSession.title}
                  </Text>
                </View>
                <View style={[styles.liveJoinPill, { backgroundColor: colors.accent }]}>
                  <Text
                    style={[
                      styles.liveJoinPillText,
                      isDark && { color: '#0F0F0F' },
                    ]}>
                    {t.joinLive}
                  </Text>
                </View>
              </Pressable>
            ) : null}

            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              {t.contents} ({course.videos.length})
            </Text>

            {course.videos.map((video, index) => {
              const isActive = video.id === activeVideo?.id;
              return (
                <Pressable
                  key={video.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Play ${video.title}`}
                  android_ripple={{ color: 'rgba(62,166,255,0.1)' }}
                  style={({ pressed }) => [
                    styles.videoRow,
                    { borderBottomColor: colors.divider },
                    isActive && { backgroundColor: colors.accentSoft },
                    index === course.videos.length - 1 && styles.videoRowLast,
                    pressed && styles.pressed,
                  ]}
                  onPress={() => handlePlayVideo(video)}>
                  <View
                    style={[
                      styles.videoThumb,
                      { backgroundColor: video.thumbnailUrl ? '#111827' : '#18181B' },
                    ]}>
                    {video.thumbnailUrl ? (
                      <Image
                        source={{ uri: video.thumbnailUrl }}
                        style={StyleSheet.absoluteFill}
                        contentFit="cover"
                        transition={150}
                      />
                    ) : (
                      <View style={styles.videoFramePlaceholder}>
                        <Play size={22} color="#FFFFFF" fill="#FFFFFF" />
                      </View>
                    )}
                    {isActive ? (
                      <View style={styles.playingBadge}>
                        <Text style={styles.playingBadgeText}>Playing</Text>
                      </View>
                    ) : null}
                    {video.duration ? (
                      <View style={styles.thumbDurationBadge}>
                        <Text style={styles.thumbDurationText}>
                          {video.duration}
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  <View style={styles.videoInfo}>
                    <Text
                      numberOfLines={1}
                      style={[styles.videoChapter, { color: colors.textMuted }]}>
                      Video {index + 1}
                    </Text>
                    <Text
                      numberOfLines={2}
                      style={[
                        styles.videoTitle,
                        { color: colors.text },
                        isActive && { color: colors.accent },
                      ]}>
                      {video.title}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[styles.videoTeacher, { color: colors.textSecondary }]}>
                      {[video.teacherName || course.instructor, video.chapter]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  </View>

                  <Bookmark
                    size={20}
                    color={colors.textMuted}
                    strokeWidth={1.8}
                    style={styles.bookmarkIcon}
                  />
                </Pressable>
              );
            })}
          </View>
        ) : (
          <View style={[styles.overviewCard, { backgroundColor: colors.surface }]}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              {t.overview}
            </Text>
            <Text style={[styles.description, { color: colors.textSecondary }]}>
              {course.description?.trim() || 'No overview added for this course yet.'}
            </Text>

            <View style={[styles.divider, { backgroundColor: colors.divider }]} />

            <Text style={styles.sectionTitle}>What&apos;s included</Text>
            {[
              'HD Recorded & Live Video Lectures',
              'Chapter-wise PDF Notes & Formula Sheets',
              'Daily Practice Problems (DPP) & Solutions',
            ].map((point) => (
              <View key={point} style={styles.checkRow}>
                <CheckCircle2 size={17} color={BLUE} />
                <Text style={styles.checkText}>{point}</Text>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 6,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  backBtn: {
    width: 44,
    height: 44,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  headerTitle: {
    flex: 1,
    fontSize: 15.5,
    fontWeight: '700',
    color: '#1F2937',
    textAlign: 'center',
  },
  headerSpacer: {
    width: 44,
  },
  playerWrap: {
    width: '100%',
    backgroundColor: '#000000',
  },
  video: {
    width: '100%',
    height: '100%',
  },
  posterOverlay: {
    position: 'relative',
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 8,
    overflow: 'hidden',
  },
  posterScrim: {
    backgroundColor: 'rgba(0, 0, 0, 0.28)',
  },
  posterPlayBtn: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  posterPlayBtnOverlay: {
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.85)',
  },
  posterTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111827',
    textAlign: 'center',
  },
  posterHint: {
    fontSize: 12.5,
    fontWeight: '600',
    color: BLUE,
  },
  scroll: {
    flex: 1,
    backgroundColor: '#F3F6F8',
  },
  scrollContent: {
    paddingBottom: 28,
    gap: 8,
  },
  summaryCard: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingTop: 14,
    gap: 8,
  },
  metaTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  courseLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#6B7280',
  },
  modePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: BLUE_LIGHT,
  },
  modeText: {
    fontSize: 11,
    fontWeight: '700',
    color: BLUE,
  },
  courseTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: '#111827',
    lineHeight: 25,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  metaText: {
    fontSize: 13,
    color: '#6B7280',
  },
  tabsRow: {
    flexDirection: 'row',
    marginTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabBtnActive: {
    borderBottomColor: BLUE,
  },
  tabText: {
    fontSize: 14.5,
    fontWeight: '600',
    color: '#6B7280',
  },
  tabTextActive: {
    color: BLUE,
  },
  contentsCard: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 8,
  },
  sectionTitle: {
    fontSize: 15.5,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 8,
  },
  videoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
    borderRadius: 8,
  },
  videoThumb: {
    position: 'relative',
    width: 132,
    aspectRatio: 16 / 9,
    borderRadius: 8,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  playingBadge: {
    position: 'absolute',
    left: 6,
    top: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
  },
  playingBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#111827',
  },
  thumbDurationBadge: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: 'rgba(17, 24, 39, 0.85)',
  },
  thumbDurationText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  videoTeacher: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 2,
  },
  videoFramePlaceholder: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bookmarkIcon: {
    marginTop: 2,
    flexShrink: 0,
  },
  videoRowActive: {
    backgroundColor: BLUE_LIGHT,
  },
  videoRowLast: {
    borderBottomWidth: 0,
  },
  videoInfo: {
    flex: 1,
    gap: 2,
  },
  videoChapter: {
    fontSize: 12,
    fontWeight: '500',
    color: '#6B7280',
  },
  videoTitle: {
    fontSize: 14.5,
    fontWeight: '600',
    color: '#1F2937',
  },
  videoTitleActive: {
    color: BLUE,
  },
  videoRight: {
    alignItems: 'flex-end',
    gap: 2,
  },
  playingTag: {
    fontSize: 11,
    fontWeight: '700',
    color: BLUE,
  },
  videoDuration: {
    fontSize: 12.5,
    color: '#6B7280',
  },
  overviewCard: {
    backgroundColor: '#FFFFFF',
    padding: 16,
    gap: 10,
  },
  description: {
    fontSize: 14,
    color: '#4B5563',
    lineHeight: 21,
  },
  divider: {
    height: 1,
    backgroundColor: '#E5E7EB',
    marginVertical: 6,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  checkText: {
    fontSize: 14,
    color: '#1F2937',
  },
  pressed: {
    opacity: 0.85,
  },
  liveBannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 14,
  },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#DC2626',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
  },
  liveBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  liveJoinPill: {
    backgroundColor: BLUE,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  liveJoinPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
