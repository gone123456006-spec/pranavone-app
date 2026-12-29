import { useRouter } from 'expo-router';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
import { useAuthStore } from '@/store/auth.store';
import { useTranslation } from '@/store/language.store';

const BLUE = '#000000';

function DeskIllustration() {
  return (
    <Svg width={250} height={210} viewBox="0 0 250 210" fill="none">
      {/* Soft sky backdrop */}
      <Path
        d="M52 24C52 15 59 8 68 8H206C213 8 218 13 218 20V148H72C59 148 52 138 52 124V24Z"
        fill="#F3F4F6"
      />
      {/* Clouds */}
      <Path
        d="M105 34C105 29 109 25 114 25C116 25 118 26 120 27C122 22 127 19 133 19C141 19 147 25 147 33H105Z"
        fill="#FFFFFF"
      />
      <Path
        d="M164 46C164 42 167 39 171 39C173 39 175 40 176 41C178 37 182 34 187 34C193 34 198 39 198 45H164Z"
        fill="#FFFFFF"
      />
      {/* Shelf */}
      <Rect x="24" y="88" width="60" height="5" rx="2.5" fill="#DCE4EC" />
      {/* Plant pot & leaves */}
      <Path d="M35 74H49L47 88H37L35 74Z" fill="#1F2937" />
      <Path d="M42 74C38 66 32 60 28 56C35 58 40 65 42 74Z" fill="#5F8D4E" />
      <Path d="M42 74C42 63 42 54 43 48C46 55 46 65 42 74Z" fill="#4E7A3E" />
      <Path d="M42 74C46 66 51 60 55 57C51 63 47 68 42 74Z" fill="#6E9E5C" />
      {/* Books */}
      <Rect x="56" y="65" width="7" height="23" rx="1" fill="#D9534F" />
      <Rect x="64" y="69" width="7" height="19" rx="1" fill="#5F8D4E" />
      {/* Monitor */}
      <Path d="M122 108H137L131 94H127L122 108Z" fill="#6B7280" />
      <Path d="M128 54L142 96L134 99L122 57Z" fill="#6B7280" />
      <Ellipse cx="129" cy="76" rx="5" ry="20" fill="#9CA3AF" />
      {/* Desk */}
      <Rect x="56" y="114" width="14" height="72" fill="#6B7280" />
      <Rect x="44" y="108" width="114" height="7" rx="3.5" fill="#D4A359" />
      {/* Backpack */}
      <Rect x="42" y="138" width="44" height="50" rx="16" fill="#E9ECEF" />
      <Path d="M42 164H86V174C86 182 80 188 72 188H56C48 188 42 182 42 174V164Z" fill="#1E293B" />
      <Rect x="58" y="152" width="12" height="5" rx="2" fill="#FFFFFF" />
      {/* Chair */}
      <Path d="M174 148L165 186M196 148L204 186" stroke="#374151" strokeWidth="3" strokeLinecap="round" />
      <Path d="M164 146H198C203 146 206 142 207 137L214 96C215 92 211 90 208 93L196 132H164V146Z" fill="#84A93C" />
      {/* Person */}
      {/* Legs */}
      <Path d="M150 132L138 174H150L164 142H186L170 174H182L198 134C199 128 194 124 188 124H158C153 124 151 127 150 132Z" fill="#8C4A32" />
      {/* Shoes */}
      <Path d="M132 174H151V184H126C126 179 128 174 132 174Z" fill="#6D4C7D" />
      <Path d="M164 174H183V184H158C158 179 160 174 164 174Z" fill="#6D4C7D" />
      {/* Torso */}
      <Path d="M172 80C172 72 179 66 187 66C195 66 202 73 202 83L199 126H172V80Z" fill="#4B4E53" />
      {/* Arm */}
      <Path d="M180 86L164 104H138V110H168L188 92Z" fill="#F2CFA0" />
      {/* Head & Hair */}
      <Circle cx="182" cy="52" r="13" fill="#F2CFA0" />
      <Path
        d="M174 42C178 36 189 37 194 43C197 47 197 56 193 62C190 55 186 52 182 50C178 48 174 46 174 42Z"
        fill="#1F2937"
      />
    </Svg>
  );
}

export default function WelcomeScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const { width: screenWidth } = useWindowDimensions();
  const isHydrated = useAuthStore((s) => s.isHydrated);
  const hasStoredSession = useAuthStore((s) =>
    Boolean(s.accessToken || s.refreshToken),
  );
  const [activeIndex, setActiveIndex] = useState(0);
  const scrollRef = useRef<ComponentRef<typeof ScrollView> | null>(null);

  const slides = [
    { id: '1', title: t.slide1 },
    { id: '2', title: t.slide2 },
    { id: '3', title: t.slide3 },
  ];

  useEffect(() => {
    const timer = setInterval(() => {
      setActiveIndex((prev) => {
        const next = (prev + 1) % slides.length;
        scrollRef.current?.scrollTo({ x: next * screenWidth, animated: true });
        return next;
      });
    }, 3000);
    return () => clearInterval(timer);
  }, [screenWidth, slides.length]);

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const index = Math.round(e.nativeEvent.contentOffset.x / screenWidth);
    if (index !== activeIndex) {
      setActiveIndex(index);
    }
  };

  if (!isHydrated || hasStoredSession) {
    return <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']} />;
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.container}>
        {/* Carousel Section */}
        <View style={styles.carouselSection}>
          <ScrollView
            ref={scrollRef}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={handleScroll}
            scrollEventThrottle={16}>
            {slides.map((slide) => (
              <View key={slide.id} style={[styles.slide, { width: screenWidth }]}>
                <DeskIllustration />
                <Text style={styles.headline}>{slide.title}</Text>
              </View>
            ))}
          </ScrollView>

          {/* Pagination Dots */}
          <View style={styles.dotsRow}>
            {slides.map((slide, index) => (
              <View
                key={slide.id}
                style={[
                  styles.dot,
                  index === activeIndex ? styles.dotActive : styles.dotInactive,
                ]}
              />
            ))}
          </View>
        </View>

        {/* Bottom Actions Section */}
        <View style={styles.bottomSection}>
          <Text style={styles.legalText}>
            By clicking Get started, you agree to Pranavone&apos;s{' '}
            <Text style={styles.legalLink}>User Agreement</Text>,{' '}
            <Text style={styles.legalLink}>Privacy Policy</Text> and{' '}
            <Text style={styles.legalLink}>Cookie Policy</Text>.
          </Text>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Get started"
            android_ripple={{ color: 'rgba(255,255,255,0.2)' }}
            style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
            onPress={() => router.push('/login')}>
            <Text style={styles.primaryButtonText}>{t.getStarted}</Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  container: {
    flex: 1,
    justifyContent: 'space-between',
    paddingBottom: 20,
  },
  carouselSection: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  slide: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 24,
  },
  headline: {
    fontSize: 22,
    fontWeight: '700',
    color: '#1F2937',
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
    marginBottom: 16,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  dotActive: {
    backgroundColor: '#1F2937',
  },
  dotInactive: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1.2,
    borderColor: '#6B7280',
  },
  bottomSection: {
    paddingHorizontal: 24,
    gap: 12,
  },
  legalText: {
    fontSize: 12.5,
    color: '#6B7280',
    lineHeight: 18,
    marginBottom: 4,
  },
  legalLink: {
    color: BLUE,
    fontWeight: '500',
  },
  primaryButton: {
    height: 50,
    borderRadius: 999,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: {
    fontSize: 17,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  pressed: {
    opacity: 0.85,
  },
});
