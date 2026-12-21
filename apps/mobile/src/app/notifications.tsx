import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  Bell,
  CheckCheck,
  ChevronRight,
  Search,
  Sparkles,
  User,
  X,
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import {
  FlatList,
  Keyboard,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { useAuthStore } from '@/store/auth.store';
import { useTranslation } from '@/store/language.store';
import { useAppTheme } from '@/store/theme.store';

const BLUE = '#0A66C2';
const BLUE_LIGHT = '#E8F1FA';

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  time: string;
  read: boolean;
}

export default function NotificationsScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const { isDark, colors } = useAppTheme();
  const user = useAuthStore((s) => s.user);
  const params = useLocalSearchParams<{ name?: string }>();
  const studentName = params.name?.trim() || user?.name || 'Student';

  const [search, setSearch] = useState('');
  const [selectedItem, setSelectedItem] = useState<NotificationItem | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([
    {
      id: 'welcome-login',
      title: `Welcome, ${studentName}!`,
      message: `Hi ${studentName}, you have successfully signed in to Pranavone. Your personalized learning workspace, batches, and practice tests are ready.`,
      time: 'Just now',
      read: false,
    },
    {
      id: 'demo-2',
      title: 'Live Class Starting in 15 Mins',
      message: 'Physics Doubt Solving & Numericals with Pranav Sir starts at 6:00 PM. Tap to join the live classroom on time.',
      time: '15m ago',
      read: false,
    },
    {
      id: 'demo-3',
      title: 'Daily Practice Paper (DPP #14) Uploaded',
      message: 'New 20-question Mechanics & Laws of Motion DPP PDF is now available in your Physics batch.',
      time: '1h ago',
      read: false,
    },
    {
      id: 'demo-4',
      title: 'Mock Test #5 Result Published',
      message: 'Your All-India Practice Test #5 scorecard, accuracy breakdown, and step-by-step solutions are ready to review.',
      time: '3h ago',
      read: true,
    },
    {
      id: 'demo-5',
      title: 'New Lecture: Organic Chemistry',
      message: 'Chapter 4 Lecture 6: Reaction Mechanisms & Stereochemistry (48 mins) has been added to your course.',
      time: 'Yesterday',
      read: true,
    },
    {
      id: 'demo-6',
      title: 'Weekend Revision Marathon',
      message: 'Join the 3-hour Sunday Maha-Revision session covering Calculus, Vectors, and Coordinate Geometry.',
      time: 'Yesterday',
      read: true,
    },
    {
      id: 'demo-7',
      title: 'Assignment Due Tomorrow',
      message: 'Submit your Thermodynamics worksheet before 11:59 PM tomorrow to unlock the solution key.',
      time: '18/12/26',
      read: true,
    },
    {
      id: 'demo-8',
      title: 'Profile Setup Completed',
      message: `Your study goals and current education level have been saved. Recommendations are tailored for ${studentName}.`,
      time: '18/12/26',
      read: true,
    },
    {
      id: 'demo-9',
      title: 'Formula Sheet PDF Added',
      message: 'Download the quick-revision Electrostatics & Capacitors formula sheet from your My Batch notes section.',
      time: '17/12/26',
      read: true,
    },
    {
      id: 'demo-10',
      title: 'Attendance Marked: Live Batch',
      message: 'You attended 58/60 minutes of yesterday’s Mathematics Live Class. Keep up the consistency!',
      time: '16/12/26',
      read: true,
    },
    {
      id: 'demo-11',
      title: 'New Batch Enrollment Open',
      message: 'Pranavone Rankers Crash Course 2027 batch is now open with live classes, DPPs, and weekly tests.',
      time: '15/12/26',
      read: true,
    },
    {
      id: 'demo-12',
      title: 'Weekly Study Streak: 5 Days',
      message: 'Great job! You completed 5 consecutive days of lectures and practice quizzes this week.',
      time: '14/12/26',
      read: true,
    },
    {
      id: 'demo-13',
      title: 'Recorded Class Available',
      message: 'Missed yesterday’s Chemistry live session? Watch the HD recording anytime with 1.5x/2x speed.',
      time: '13/12/26',
      read: true,
    },
    {
      id: 'demo-14',
      title: 'OTP Login Security Alert',
      message: 'Your Pranavone account was verified via mobile OTP. Contact support if this wasn’t you.',
      time: '12/12/26',
      read: true,
    },
  ]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return notifications;
    return notifications.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.message.toLowerCase().includes(q),
    );
  }, [notifications, search]);

  const unreadCount = notifications.filter((item) => !item.read).length;

  const handleOpenMessage = (item: NotificationItem) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === item.id ? { ...n, read: true } : n)),
    );
    setSelectedItem({ ...item, read: true });
  };

  const handleMarkAllRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.bg }]}
      edges={['top', 'bottom']}
      onTouchStart={() => Keyboard.dismiss()}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            hitSlop={10}
            style={({ pressed }) => [
              styles.backButton,
              { backgroundColor: colors.chip, borderColor: colors.border },
              pressed && styles.pressed,
            ]}
            onPress={() => router.back()}>
            <ArrowLeft size={20} color={colors.text} />
          </Pressable>
          <Text style={[styles.headerTitle, { color: colors.text }]}>
            {t.notificationsTitle}
          </Text>
        </View>

        {unreadCount > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.markAllRead}
            hitSlop={8}
            style={({ pressed }) => [styles.markReadBtn, pressed && styles.pressed]}
            onPress={handleMarkAllRead}>
            <CheckCheck size={16} color={colors.accent} />
            <Text style={[styles.markReadText, { color: colors.accent }]}>
              {t.markAllRead}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {/* Same Pill Search Bar */}
      <View style={styles.searchWrap}>
        <View
          style={[
            styles.searchBar,
            { backgroundColor: colors.inputBg, borderColor: colors.border },
          ]}
          onTouchStart={(e) => e.stopPropagation()}>
          <Search size={19} color={colors.textMuted} />
          <TextInput
            style={[styles.searchInput, { color: colors.text }]}
            placeholder={t.searchNotificationsPlaceholder}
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
      </View>

      {/* Notification List (iOS Messages-style rows) */}
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={item.title}
            style={({ pressed }) => [
              styles.row,
              { borderBottomColor: colors.divider },
              pressed && { backgroundColor: colors.surfaceAlt },
            ]}
            onPress={() => handleOpenMessage(item)}>
            <View style={styles.dotSlot}>
              {!item.read ? (
                <View style={[styles.unreadDot, { backgroundColor: colors.accent }]} />
              ) : null}
            </View>

            <View style={[styles.avatarCircle, { backgroundColor: colors.chip }]}>
              <User size={24} color={colors.text} fill={colors.text} />
            </View>

            <View style={styles.rowBody}>
              <View style={styles.rowTop}>
                <Text numberOfLines={1} style={[styles.rowTitle, { color: colors.text }]}>
                  {item.title}
                </Text>
                <View style={styles.rowMeta}>
                  <Text style={[styles.rowTime, { color: colors.textMuted }]}>
                    {item.time}
                  </Text>
                  <ChevronRight size={16} color={colors.textMuted} />
                </View>
              </View>
              <Text numberOfLines={2} style={[styles.rowPreview, { color: colors.textSecondary }]}>
                {item.message}
              </Text>
            </View>
          </Pressable>
        )}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <View style={[styles.emptyIcon, { backgroundColor: colors.accentSoft }]}>
              <Bell size={24} color={colors.accent} />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              {t.noNotifications}
            </Text>
            <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
              Messages and updates will appear here.
            </Text>
          </View>
        }
      />

      {/* iOS Message Bubble Reader View */}
      <Modal
        visible={selectedItem !== null}
        animationType="slide"
        onRequestClose={() => setSelectedItem(null)}>
        <SafeAreaView
          style={[styles.readerScreen, { backgroundColor: colors.bg }]}
          edges={['top', 'bottom']}>
          <View
            style={[
              styles.readerHeader,
              { backgroundColor: colors.surface, borderBottomColor: colors.border },
            ]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back to notifications"
              hitSlop={10}
              style={({ pressed }) => [
                styles.backButton,
                { backgroundColor: colors.chip, borderColor: colors.border },
                pressed && styles.pressed,
              ]}
              onPress={() => setSelectedItem(null)}>
              <ArrowLeft size={20} color={colors.text} />
            </Pressable>

            <View style={styles.readerSender}>
              <View style={[styles.readerAvatar, { backgroundColor: colors.chip }]}>
                <User size={20} color={colors.text} fill={colors.text} />
              </View>
              <Text style={[styles.readerSenderName, { color: colors.text }]}>
                Pranavone
              </Text>
            </View>

            <View style={styles.readerSpacer} />
          </View>

          <View style={styles.readerBody}>
            <Text style={[styles.readerTimestamp, { color: colors.textMuted }]}>
              {selectedItem?.time}
            </Text>

            <View style={styles.iosBubbleRow}>
              <View
                style={[
                  styles.iosBubble,
                  { backgroundColor: isDark ? '#272727' : '#E9E9EB' },
                ]}>
                <Text style={[styles.iosBubbleTitle, { color: colors.text }]}>
                  {selectedItem?.title}
                </Text>
                <Text style={[styles.iosBubbleText, { color: colors.text }]}>
                  {selectedItem?.message}
                </Text>
              </View>
              <Svg
                width={16}
                height={18}
                viewBox="0 0 16 18"
                style={styles.iosBubbleTail}>
                <Path
                  d="M16 0C16 9 11 15 0 17C5 16 8 12 8 6V0H16Z"
                  fill={isDark ? '#272727' : '#E9E9EB'}
                />
              </Svg>
            </View>
          </View>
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 10,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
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
  headerTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#1F2937',
  },
  markReadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  markReadText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: BLUE,
  },
  searchWrap: {
    paddingHorizontal: 16,
    paddingBottom: 12,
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
  listContent: {
    paddingBottom: 24,
    flexGrow: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingRight: 16,
    paddingLeft: 6,
    backgroundColor: '#FFFFFF',
  },
  rowPressed: {
    backgroundColor: '#F9FAFB',
  },
  dotSlot: {
    width: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: BLUE,
  },
  avatarCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#8E9BBF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  rowBody: {
    flex: 1,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
    paddingBottom: 12,
    gap: 3,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rowTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
  },
  rowMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  rowTime: {
    fontSize: 13.5,
    color: '#8E8E93',
  },
  rowPreview: {
    fontSize: 14.5,
    color: '#6B7280',
    lineHeight: 20,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    gap: 8,
  },
  emptyIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: BLUE_LIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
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
  readerScreen: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  readerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  readerSender: {
    alignItems: 'center',
    gap: 4,
  },
  readerAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#8E9BBF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  readerSenderName: {
    fontSize: 13,
    fontWeight: '600',
    color: '#111827',
  },
  readerSpacer: {
    width: 44,
  },
  readerBody: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 20,
    gap: 14,
  },
  readerTimestamp: {
    alignSelf: 'center',
    fontSize: 12,
    fontWeight: '500',
    color: '#8E8E93',
  },
  iosBubbleRow: {
    position: 'relative',
    alignSelf: 'flex-start',
    maxWidth: '88%',
    paddingLeft: 6,
  },
  iosBubble: {
    backgroundColor: '#E9E9EB',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 4,
  },
  iosBubbleTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#000000',
  },
  iosBubbleText: {
    fontSize: 16,
    color: '#000000',
    lineHeight: 22,
  },
  iosBubbleTail: {
    position: 'absolute',
    left: 0,
    bottom: 0,
  },
  pressed: {
    opacity: 0.85,
  },
});
