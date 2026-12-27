import { View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect } from 'react-native-svg';
import { useAppTheme } from '@/store/theme.store';

export type EmptyIllustrationVariant =
  | 'notifications'
  | 'courses'
  | 'server-error';

export function EmptyStateIllustration({
  variant,
  size = 180,
}: {
  variant: EmptyIllustrationVariant;
  size?: number;
}) {
  const { isDark } = useAppTheme();
  const blobBg = isDark ? '#1F2937' : '#EEF4FF';
  const cardFill = isDark ? '#272727' : '#FFFFFF';
  const stroke = isDark ? '#9CA3AF' : '#3C4043';
  const muted = isDark ? '#4B5563' : '#DADCE0';

  if (variant === 'notifications') {
    return (
      <View style={{ alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={size} height={Math.round(size * 0.78)} viewBox="0 0 220 172" fill="none">
          {/* Soft Google pastel backdrop */}
          <Circle cx="110" cy="88" r="64" fill={blobBg} />
          <Circle cx="48" cy="54" r="10" fill="#FBBC04" fillOpacity={0.28} />
          <Circle cx="176" cy="116" r="12" fill="#34A853" fillOpacity={0.22} />
          <Circle cx="170" cy="48" r="6" fill="#4285F4" fillOpacity={0.35} />

          {/* Soft cloud */}
          <Path
            d="M44 128H176"
            stroke={muted}
            strokeWidth="2.5"
            strokeLinecap="round"
          />

          {/* Bell body (Google blue/yellow clean flat vector) */}
          <G>
            <Path
              d="M110 38C91 38 76 53 76 72V96L66 108C64 110 66 114 69 114H151C154 114 156 110 154 108L144 96V72C144 53 129 38 110 38Z"
              fill={cardFill}
              stroke={stroke}
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <Path
              d="M110 38C96 38 86 49 86 64V96H134V64C134 49 124 38 110 38Z"
              fill="#4285F4"
              fillOpacity={0.14}
            />
            {/* Bell clapper */}
            <Path
              d="M99 114C99 120 104 125 110 125C116 125 121 120 121 114"
              fill="#FBBC04"
              stroke={stroke}
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            {/* Top ring */}
            <Circle cx="110" cy="33" r="5" fill="#4285F4" />
            {/* Peaceful check badge */}
            <Circle cx="144" cy="60" r="15" fill="#34A853" />
            <Path
              d="M137.5 60.5L142 65L151 55.5"
              stroke="#FFFFFF"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </G>
        </Svg>
      </View>
    );
  }

  if (variant === 'server-error') {
    return (
      <View style={{ alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={size} height={Math.round(size * 0.78)} viewBox="0 0 220 172" fill="none">
          {/* Pastel coral/blue backdrop */}
          <Circle cx="110" cy="86" r="64" fill={isDark ? '#2B1D1D' : '#FEF2F2'} />
          <Circle cx="168" cy="48" r="8" fill="#EA4335" fillOpacity={0.28} />
          <Circle cx="50" cy="118" r="10" fill="#FBBC04" fillOpacity={0.28} />

          {/* Disconnected Cloud */}
          <Path
            d="M72 106H148C160 106 168 97 168 86C168 76 160 68 150 67C147 50 132 38 114 38C98 38 85 48 80 62C66 64 56 75 56 88C56 98 63 106 72 106Z"
            fill={cardFill}
            stroke={stroke}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />

          {/* Alert circle inside cloud */}
          <Circle cx="112" cy="74" r="16" fill="#EA4335" fillOpacity={0.14} />
          <Line
            x1="112"
            y1="65"
            x2="112"
            y2="76"
            stroke="#EA4335"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <Circle cx="112" cy="83" r="2" fill="#EA4335" />

          {/* Unplugged cable ends */}
          <Path
            d="M52 134H88"
            stroke={stroke}
            strokeWidth="3"
            strokeLinecap="round"
          />
          <Rect x="88" y="126" width="14" height="16" rx="3" fill="#4285F4" />
          <Line x1="102" y1="130" x2="108" y2="130" stroke={stroke} strokeWidth="2.5" strokeLinecap="round" />
          <Line x1="102" y1="138" x2="108" y2="138" stroke={stroke} strokeWidth="2.5" strokeLinecap="round" />

          <Path
            d="M132 134H168"
            stroke={stroke}
            strokeWidth="3"
            strokeLinecap="round"
          />
          <Rect x="118" y="126" width="14" height="16" rx="3" fill="#FBBC04" />

          {/* Spark between plugs */}
          <Line x1="113" y1="119" x2="113" y2="124" stroke="#EA4335" strokeWidth="2" strokeLinecap="round" />
          <Line x1="113" y1="144" x2="113" y2="149" stroke="#EA4335" strokeWidth="2" strokeLinecap="round" />
        </Svg>
      </View>
    );
  }

  // 'courses' variant
  return (
    <View style={{ alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={Math.round(size * 0.78)} viewBox="0 0 220 172" fill="none">
        {/* Pastel Google backdrop */}
        <Circle cx="110" cy="88" r="64" fill={blobBg} />
        <Circle cx="52" cy="52" r="9" fill="#34A853" fillOpacity={0.24} />
        <Circle cx="174" cy="112" r="11" fill="#FBBC04" fillOpacity={0.28} />

        {/* Baseline */}
        <Path
          d="M42 132H178"
          stroke={muted}
          strokeWidth="2.5"
          strokeLinecap="round"
        />

        {/* Open Notebook / Course Book */}
        <Path
          d="M54 58C54 54 57 51 61 51H106C108 51 110 53 110 55V122C110 120 108 118 106 118H61C57 118 54 115 54 111V58Z"
          fill={cardFill}
          stroke={stroke}
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <Path
          d="M166 58C166 54 163 51 159 51H114C112 51 110 53 110 55V122C110 120 112 118 114 118H159C163 118 166 115 166 111V58Z"
          fill={cardFill}
          stroke={stroke}
          strokeWidth="2.4"
          strokeLinejoin="round"
        />

        {/* Page lines */}
        <Line x1="66" y1="70" x2="98" y2="70" stroke="#4285F4" strokeWidth="3" strokeLinecap="round" />
        <Line x1="66" y1="84" x2="94" y2="84" stroke={muted} strokeWidth="2.5" strokeLinecap="round" />
        <Line x1="66" y1="96" x2="90" y2="96" stroke={muted} strokeWidth="2.5" strokeLinecap="round" />

        <Line x1="122" y1="70" x2="154" y2="70" stroke={muted} strokeWidth="2.5" strokeLinecap="round" />
        <Line x1="122" y1="84" x2="148" y2="84" stroke={muted} strokeWidth="2.5" strokeLinecap="round" />

        {/* Magnifying glass overlay */}
        <Circle
          cx="144"
          cy="98"
          r="18"
          fill={cardFill}
          stroke="#4285F4"
          strokeWidth="3.2"
        />
        <Circle cx="144" cy="98" r="10" fill="#4285F4" fillOpacity={0.14} />
        <Line
          x1="157"
          y1="111"
          x2="170"
          y2="124"
          stroke="#4285F4"
          strokeWidth="4"
          strokeLinecap="round"
        />
      </Svg>
    </View>
  );
}

/** Google-style illustrated Notification Bell icon for header & inbox */
export function NotificationIllustratedIcon({ size = 26 }: { size?: number }) {
  const { isDark } = useAppTheme();
  const outline = isDark ? '#F1F1F1' : '#1F2937';

  return (
    <Svg width={size} height={size} viewBox="0 0 36 36" fill="none">
      <Circle cx="18" cy="18" r="16" fill={isDark ? '#2A2416' : '#FEF3C7'} />
      <Circle cx="18" cy="7.5" r="2" fill="#F59E0B" />
      <Path
        d="M18 9.5C13.6 9.5 10.5 12.8 10.5 17.2V22L8.7 24.4C8.4 24.8 8.7 25.5 9.3 25.5H26.7C27.3 25.5 27.6 24.8 27.3 24.4L25.5 22V17.2C25.5 12.8 22.4 9.5 18 9.5Z"
        fill="#FBBC04"
        stroke={outline}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <Path
        d="M14.5 16.5C14.5 14 16 12.2 18 12.2"
        stroke="#FFFFFF"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <Path
        d="M15.2 25.8C15.6 27.3 16.7 28.2 18 28.2C19.3 28.2 20.4 27.3 20.8 25.8"
        fill="#EA4335"
        stroke={outline}
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <Circle cx="26.5" cy="10.5" r="3.2" fill="#4285F4" stroke={isDark ? '#181818' : '#FFFFFF'} strokeWidth="1.4" />
    </Svg>
  );
}

/** Google-style illustrated Student Profile Avatar icon */
export function ProfileIllustratedIcon({ size = 26 }: { size?: number }) {
  const { isDark } = useAppTheme();
  const bg = isDark ? '#1D2A38' : '#E8F1FA';
  const outline = isDark ? '#E5E7EB' : '#1F2937';

  return (
    <Svg width={size} height={size} viewBox="0 0 40 40" fill="none">
      <Circle cx="20" cy="20" r="19" fill={bg} />
      {/* Shoulders / Shirt */}
      <Path
        d="M8.5 34C10.5 27.8 14.8 24.8 20 24.8C25.2 24.8 29.5 27.8 31.5 34C28.4 37.1 24.4 39 20 39C15.6 39 11.6 37.1 8.5 34Z"
        fill="#0A66C2"
        stroke={outline}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Shirt collar accent */}
      <Path
        d="M16.5 25.2L20 28.8L23.5 25.2"
        fill="#FFFFFF"
      />
      {/* Head */}
      <Circle
        cx="20"
        cy="15.5"
        r="6.2"
        fill="#FDE0B8"
        stroke={outline}
        strokeWidth="1.5"
      />
      {/* Hair */}
      <Path
        d="M13.9 14.5C14.2 10.6 16.8 8.6 20.2 8.6C23.5 8.6 26 10.7 26.1 14.4C24.2 12.8 21.8 12.4 19.6 12.6C17.2 12.8 15.4 13.5 13.9 14.5Z"
        fill="#1F2937"
      />
      {/* Friendly eyes */}
      <Circle cx="17.8" cy="15.8" r="0.9" fill="#1F2937" />
      <Circle cx="22.2" cy="15.8" r="0.9" fill="#1F2937" />
      {/* Smile */}
      <Path
        d="M18.2 18.4C19.1 19.3 20.9 19.3 21.8 18.4"
        stroke="#1F2937"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </Svg>
  );
}
