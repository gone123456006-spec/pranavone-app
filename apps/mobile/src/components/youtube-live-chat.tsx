import { Image } from 'expo-image';
import {
  ChevronDown,
  Hand,
  Heart,
  HelpCircle,
  Pin,
  Send,
  Smile,
  Users,
} from 'lucide-react-native';
import { type ComponentRef, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { type LiveChatMessage } from '@/store/courses.store';
import { useAppTheme } from '@/store/theme.store';

const AVATAR_PALETTE = [
  '#0A66C2',
  '#057642',
  '#B45309',
  '#7C3AED',
  '#BE123C',
  '#0F766E',
  '#4338CA',
];

const QUICK_REACTIONS = ['❤️', '🔥', '👏', '👍', '💯', '🎉'] as const;

interface FloatingEmoji {
  id: number;
  emoji: string;
  xOffset: number;
  progress: Animated.Value;
}

function getAvatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length] ?? '#0A66C2';
}

export function YouTubeLiveChat({
  instructorName,
  liveTitle,
  viewerCount,
  studentName,
  studentAvatarUri,
  messages,
  pinnedMessage,
  chatEnabled = true,
  isMuted = false,
  handRaised,
  isDoubtMode,
  chatDraft,
  watchingLabel,
  placeholderLabel,
  onChangeDraft,
  onToggleDoubt,
  onToggleRaiseHand,
  onSend,
  onSendReaction,
}: {
  instructorName: string;
  liveTitle: string;
  viewerCount: number;
  studentName: string;
  studentAvatarUri?: string | null;
  messages: LiveChatMessage[];
  pinnedMessage?: { sender: string; text: string } | null;
  chatEnabled?: boolean;
  isMuted?: boolean;
  handRaised: boolean;
  isDoubtMode: boolean;
  chatDraft: string;
  watchingLabel: string;
  placeholderLabel: string;
  onChangeDraft: (text: string) => void;
  onToggleDoubt: () => void;
  onToggleRaiseHand: () => void;
  onSend: () => void;
  onSendReaction?: (emoji: string) => void;
}) {
  const { isDark, colors } = useAppTheme();
  const [chatMode, setChatMode] = useState<'top' | 'live'>('live');
  const [showReactions, setShowReactions] = useState(false);
  const [floating, setFloating] = useState<FloatingEmoji[]>([]);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const nextIdRef = useRef(1);

  const visibleMessages = useMemo(() => {
    if (chatMode === 'live') return messages;
    return messages.filter(
      (m) => m.isTeacher || m.isSelf || m.type === 'doubt' || m.type === 'hand',
    );
  }, [chatMode, messages]);

  useEffect(() => {
    const timer = setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 60);
    return () => clearTimeout(timer);
  }, [visibleMessages.length]);

  const triggerReaction = (emoji: string) => {
    const id = nextIdRef.current++;
    const progress = new Animated.Value(0);
    const xOffset = (id % 5) * 10 - 20;

    setFloating((prev) => [...prev.slice(-10), { id, emoji, xOffset, progress }]);

    Animated.timing(progress, {
      toValue: 1,
      duration: 1450,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      setFloating((prev) => prev.filter((item) => item.id !== id));
    });
  };

  const ytSurface = isDark ? '#0F0F0F' : '#FFFFFF';
  const ytSubSurface = isDark ? '#212121' : '#F2F2F2';
  const ytBorder = isDark ? '#272727' : '#E5E5E5';
  const ytMuted = isDark ? '#AAAAAA' : '#606060';
  const hasDraft = chatDraft.trim().length > 0;

  return (
    <View style={[styles.container, { backgroundColor: ytSurface }]}>
      {/* YouTube Live Chat Header */}
      <View style={[styles.header, { borderBottomColor: ytBorder }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Switch chat filter"
          hitSlop={6}
          style={({ pressed }) => [styles.modeBtn, pressed && styles.pressed]}
          onPress={() => setChatMode((m) => (m === 'live' ? 'top' : 'live'))}>
          <Text style={[styles.headerTitle, { color: colors.text }]}>
            {chatMode === 'live' ? 'Live chat' : 'Top chat'}
          </Text>
          <ChevronDown size={16} color={colors.text} />
        </Pressable>

        <View style={styles.headerRight}>
          <View
            style={[
              styles.viewerPill,
              { backgroundColor: ytSubSurface },
            ]}>
            <View style={styles.liveDot} />
            <Users size={13} color={colors.text} />
            <Text style={[styles.viewerText, { color: colors.text }]}>
              {viewerCount} {watchingLabel}
            </Text>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={handRaised ? 'Lower hand' : 'Raise hand'}
            hitSlop={6}
            style={({ pressed }) => [
              styles.handIconBtn,
              {
                backgroundColor: handRaised
                  ? isDark
                    ? '#F1F1F1'
                    : '#000000'
                  : ytSubSurface,
              },
              pressed && styles.pressed,
            ]}
            onPress={onToggleRaiseHand}>
            <Hand
              size={16}
              color={
                handRaised ? (isDark ? '#0F0F0F' : '#FFFFFF') : colors.text
              }
            />
          </Pressable>
        </View>
      </View>

      {/* YouTube-style Pinned Message (Real-time Teacher Pin or Default Live Title) */}
      <View
        style={[
          styles.pinnedCard,
          {
            backgroundColor: isDark ? '#1A2634' : '#EEF5FF',
            borderBottomColor: ytBorder,
          },
        ]}>
        <Pin size={13} color={isDark ? '#3EA6FF' : '#0A66C2'} />
        <Text
          numberOfLines={2}
          style={[
            styles.pinnedText,
            { color: isDark ? '#E2EEFF' : '#0F2B46' },
          ]}>
          <Text style={styles.pinnedSender}>
            {pinnedMessage ? pinnedMessage.sender : instructorName}:{' '}
          </Text>
          {pinnedMessage ? pinnedMessage.text : liveTitle}
        </Text>
      </View>

      {/* High-Density YouTube Live Chat Feed */}
      <View style={styles.feedWrap}>
        <ScrollView
          ref={scrollRef}
          style={styles.feedScroll}
          contentContainerStyle={styles.feedContent}
          keyboardShouldPersistTaps="handled"
          nestedScrollEnabled
          showsVerticalScrollIndicator={false}>
          {visibleMessages.length === 0 ? (
            <View style={styles.emptyWrap}>
              <Text style={[styles.emptyTitle, { color: colors.text }]}>
                Welcome to live chat!
              </Text>
              <Text style={[styles.emptySub, { color: ytMuted }]}>
                Ask doubts, raise your hand, or say hi to {instructorName}.
              </Text>
            </View>
          ) : (
            visibleMessages.map((msg) => {
              const avatarBg = msg.isTeacher
                ? '#0A66C2'
                : getAvatarColor(msg.sender);
              const resolvedAvatar =
                msg.avatarUrl || (msg.isSelf ? studentAvatarUri : undefined);
              const isDoubt = msg.type === 'doubt';
              const isHand = msg.type === 'hand';

              return (
                <View
                  key={msg.id}
                  style={[
                    styles.ytMessageRow,
                    isDoubt && {
                      backgroundColor: isDark ? '#2B2412' : '#FFF8E1',
                      borderRadius: 8,
                      paddingHorizontal: 8,
                      paddingVertical: 6,
                    },
                    isHand && {
                      backgroundColor: isDark ? '#1F2937' : '#F3F4F6',
                      borderRadius: 8,
                      paddingHorizontal: 8,
                      paddingVertical: 5,
                    },
                  ]}>
                  {resolvedAvatar ? (
                    <Image
                      source={{ uri: resolvedAvatar }}
                      style={styles.ytAvatar}
                      contentFit="cover"
                    />
                  ) : (
                    <View style={[styles.ytAvatar, { backgroundColor: avatarBg }]}>
                      <Text style={styles.ytAvatarText}>
                        {msg.sender.charAt(0).toUpperCase()}
                      </Text>
                    </View>
                  )}

                  <Text style={[styles.ytInlineLine, { color: colors.text }]}>
                    <Text
                      style={[
                        styles.ytAuthor,
                        {
                          color: msg.isTeacher
                            ? isDark
                              ? '#3EA6FF'
                              : '#0A66C2'
                            : ytMuted,
                        },
                      ]}>
                      {msg.sender}
                    </Text>
                    {msg.isTeacher ? (
                      <Text style={styles.ytTeacherTag}> ✓ Teacher</Text>
                    ) : null}
                    {isDoubt ? (
                      <Text style={styles.ytDoubtTag}> · DOUBT</Text>
                    ) : null}
                    {'  '}
                    <Text style={[styles.ytMsgText, { color: colors.text }]}>
                      {msg.text}
                    </Text>
                  </Text>
                </View>
              );
            })
          )}
        </ScrollView>

        {/* Floating Reaction Hearts / Emojis */}
        <View pointerEvents="none" style={styles.floatingLayer}>
          {floating.map((item) => (
            <Animated.Text
              key={item.id}
              style={[
                styles.floatingEmoji,
                {
                  transform: [
                    { translateX: item.xOffset },
                    {
                      translateY: item.progress.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0, -150],
                      }),
                    },
                    {
                      scale: item.progress.interpolate({
                        inputRange: [0, 0.2, 1],
                        outputRange: [0.6, 1.25, 0.9],
                      }),
                    },
                  ],
                  opacity: item.progress.interpolate({
                    inputRange: [0, 0.75, 1],
                    outputRange: [1, 0.9, 0],
                  }),
                },
              ]}>
              {item.emoji}
            </Animated.Text>
          ))}
        </View>
      </View>

      {/* Expandable Quick Reaction Bar */}
      {showReactions ? (
        <View
          style={[
            styles.reactionBar,
            { backgroundColor: ytSubSurface, borderTopColor: ytBorder },
          ]}>
          {QUICK_REACTIONS.map((emoji) => (
            <Pressable
              key={emoji}
              accessibilityRole="button"
              accessibilityLabel={`React with ${emoji}`}
              hitSlop={6}
              style={({ pressed }) => [
                styles.reactionChip,
                pressed && styles.pressed,
              ]}
              onPress={() => {
                triggerReaction(emoji);
                onSendReaction?.(emoji);
              }}>
              <Text style={styles.reactionEmoji}>{emoji}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {/* YouTube Bottom Sticky Composer (Real DP + Pill Input + Emoji + Heart/Send) */}
      {!chatEnabled || isMuted ? (
        <View
          style={[
            styles.composer,
            {
              backgroundColor: ytSubSurface,
              borderTopColor: ytBorder,
              justifyContent: 'center',
              paddingVertical: 12,
            },
          ]}>
          <Text style={{ fontSize: 12.5, fontWeight: '600', color: ytMuted }}>
            {!chatEnabled
              ? 'Live chat is turned off by the instructor.'
              : 'Your chat has been disabled by the instructor.'}
          </Text>
        </View>
      ) : (
      <View
        style={[
          styles.composer,
          { backgroundColor: ytSurface, borderTopColor: ytBorder },
        ]}
        onTouchStart={(e) => e.stopPropagation()}>
        {studentAvatarUri ? (
          <Image
            source={{ uri: studentAvatarUri }}
            style={styles.composerAvatar}
            contentFit="cover"
          />
        ) : (
          <View
            style={[
              styles.composerAvatar,
              { backgroundColor: getAvatarColor(studentName) },
            ]}>
            <Text style={styles.composerAvatarText}>
              {studentName.charAt(0).toUpperCase()}
            </Text>
          </View>
        )}

        <View
          style={[
            styles.inputPill,
            {
              backgroundColor: ytSubSurface,
              borderColor: isDoubtMode ? '#F59E0B' : 'transparent',
              borderWidth: isDoubtMode ? 1.5 : 0,
            },
          ]}>
          <TextInput
            style={[styles.input, { color: colors.text }]}
            placeholder={isDoubtMode ? 'Ask a doubt...' : 'Chat...'}
            placeholderTextColor={ytMuted}
            value={chatDraft}
            onChangeText={onChangeDraft}
            returnKeyType="send"
            onSubmitEditing={onSend}
            maxLength={250}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Toggle emoji reactions"
            hitSlop={6}
            style={styles.emojiInsideBtn}
            onPress={() => setShowReactions((prev) => !prev)}>
            <Smile size={20} color={ytMuted} />
          </Pressable>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Toggle doubt mode"
          hitSlop={4}
          style={({ pressed }) => [
            styles.doubtPill,
            {
              backgroundColor: isDoubtMode ? '#F59E0B' : ytSubSurface,
            },
            pressed && styles.pressed,
          ]}
          onPress={onToggleDoubt}>
          <HelpCircle
            size={18}
            color={isDoubtMode ? '#111827' : colors.textSecondary}
          />
        </Pressable>

        {hasDraft ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send chat message"
            style={({ pressed }) => [
              styles.sendBtn,
              { backgroundColor: isDark ? '#F1F1F1' : '#000000' },
              pressed && styles.pressed,
            ]}
            onPress={onSend}>
            <Send size={16} color={isDark ? '#0F0F0F' : '#FFFFFF'} />
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send heart reaction"
            style={({ pressed }) => [
              styles.heartBtn,
              { backgroundColor: ytSubSurface },
              pressed && styles.pressed,
            ]}
            onPress={() => {
              triggerReaction('❤️');
              onSendReaction?.('❤️');
            }}>
            <Heart size={18} color="#DC2626" fill="#DC2626" />
          </Pressable>
        )}
      </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    minHeight: 48,
  },
  modeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingRight: 8,
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  viewerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#DC2626',
  },
  viewerText: {
    fontSize: 12,
    fontWeight: '700',
  },
  handIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  studentsDrawer: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 6,
    borderBottomWidth: 1,
  },
  studentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  miniAvatar: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniAvatarText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  studentName: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
  },
  studentStatus: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  modBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#0A66C2',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  modBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  pinnedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  pinnedText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 17,
  },
  pinnedSender: {
    fontWeight: '700',
  },
  feedWrap: {
    position: 'relative',
    flex: 1,
  },
  feedScroll: {
    flex: 1,
  },
  feedContent: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
    flexGrow: 1,
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    gap: 4,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  emptySub: {
    fontSize: 12.5,
    textAlign: 'center',
    paddingHorizontal: 20,
  },
  ytMessageRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
  },
  ytAvatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  ytAvatarText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  ytInlineLine: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 19,
  },
  ytAuthor: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  ytTeacherTag: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0A66C2',
  },
  ytDoubtTag: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#B45309',
  },
  ytMsgText: {
    fontSize: 13.5,
  },
  floatingLayer: {
    position: 'absolute',
    right: 26,
    bottom: 6,
    width: 44,
    height: 160,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  floatingEmoji: {
    position: 'absolute',
    fontSize: 22,
  },
  reactionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderTopWidth: 1,
  },
  reactionChip: {
    width: 40,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
  },
  reactionEmoji: {
    fontSize: 20,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
  },
  composerAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  composerAvatarText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  inputPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    height: 42,
    borderRadius: 21,
    paddingLeft: 14,
    paddingRight: 8,
  },
  emojiInsideBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doubtPill: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  input: {
    flex: 1,
    height: '100%',
    fontSize: 14.5,
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heartBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.8,
  },
});
