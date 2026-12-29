import { usePathname, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomNavIcon, type BottomNavTabKey } from '@/components/bottom-nav-icon';
import { useTranslation } from '@/store/language.store';
import { useAppTheme } from '@/store/theme.store';

interface FloatingBottomNavProps {
  activeTab: BottomNavTabKey;
  onSelectTab: (tab: BottomNavTabKey) => void;
  badgeColor?: string;
}

export function FloatingBottomNav({
  activeTab,
  onSelectTab,
  badgeColor,
}: FloatingBottomNavProps) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const { isDark, colors } = useAppTheme();

  const tabs: Array<{ key: BottomNavTabKey; label: string; badge?: string }> = [
    { key: 'Home', label: t.navHome },
    { key: 'Course', label: t.navCourse },
    { key: 'Daily', label: t.navDaily, badge: t.newBadge },
    { key: 'My Batch', label: t.navMyBatch },
  ];

  const resolvedBadgeBg = badgeColor ?? colors.accent;

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.outer,
        { bottom: Math.max(insets.bottom, 12) },
      ]}>
      <View
        style={[
          styles.pill,
          {
            backgroundColor: isDark
              ? 'rgba(32, 32, 32, 0.96)'
              : 'rgba(255, 255, 255, 0.97)',
            borderColor: isDark
              ? 'rgba(255, 255, 255, 0.12)'
              : 'rgba(0, 0, 0, 0.06)',
          },
        ]}>
        {tabs.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={tab.label}
              style={({ pressed }) => [
                styles.item,
                active && {
                  backgroundColor: isDark
                    ? 'rgba(255, 255, 255, 0.14)'
                    : '#EBEBEC',
                },
                pressed && !active && {
                  backgroundColor: isDark
                    ? 'rgba(255, 255, 255, 0.07)'
                    : 'rgba(0, 0, 0, 0.04)',
                },
              ]}
              onPress={() => onSelectTab(tab.key)}>
              <View style={styles.iconWrap}>
                <BottomNavIcon
                  tab={tab.key}
                  active={active}
                  isDark={isDark}
                  size={23}
                />
                {tab.badge ? (
                  <View
                    style={[
                      styles.badge,
                      { backgroundColor: resolvedBadgeBg },
                    ]}>
                    <Text
                      style={[
                        styles.badgeText,
                        isDark && { color: '#0F0F0F' },
                      ]}>
                      {tab.badge}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text
                numberOfLines={1}
                style={[
                  styles.label,
                  { color: isDark ? '#FFFFFF' : '#000000' },
                  active && styles.labelActive,
                ]}>
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function PersistentBottomNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { isDark } = useAppTheme();
  const [selectedOverride, setSelectedOverride] = useState<BottomNavTabKey | null>(null);

  const isHome = pathname === '/home';
  const isCourses = pathname === '/courses';
  const isProfile = pathname === '/profile';

  if (!isHome && !isCourses && !isProfile) {
    return null;
  }

  const routeTab: BottomNavTabKey = isCourses
    ? 'Course'
    : isProfile
      ? 'My Batch'
      : 'Home';

  const activeTab: BottomNavTabKey =
    selectedOverride === 'Daily' || (isHome && selectedOverride === 'My Batch')
      ? selectedOverride
      : routeTab;

  const badgeColor = isProfile
    ? isDark
      ? '#3EA6FF'
      : '#0A66C2'
    : undefined;

  return (
    <FloatingBottomNav
      activeTab={activeTab}
      badgeColor={badgeColor}
      onSelectTab={(tab) => {
        if (tab === 'Home') {
          setSelectedOverride(null);
          if (!isHome) {
            router.replace('/home');
          }
        } else if (tab === 'Course') {
          setSelectedOverride(null);
          if (!isCourses) {
            router.replace('/courses');
          }
        } else {
          setSelectedOverride(tab);
        }
      }}
    />
  );
}

const styles = StyleSheet.create({
  outer: {
    position: 'absolute',
    left: 14,
    right: 14,
    zIndex: 30,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 10,
  },
  item: {
    flex: 1,
    minHeight: 54,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 4,
  },
  iconWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -22,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  label: {
    fontSize: 11,
    fontWeight: '500',
  },
  labelActive: {
    fontWeight: '700',
  },
});
