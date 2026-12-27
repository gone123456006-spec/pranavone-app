import Svg, { Path, Rect } from 'react-native-svg';

export type BottomNavTabKey = 'Home' | 'Course' | 'Daily' | 'My Batch';

interface BottomNavIconProps {
  tab: BottomNavTabKey;
  active: boolean;
  isDark: boolean;
  size?: number;
}

export function BottomNavIcon({
  tab,
  active,
  isDark,
  size = 22,
}: BottomNavIconProps) {
  const fg = isDark ? '#FFFFFF' : '#000000';
  const cutout = isDark ? '#0F0F0F' : '#FFFFFF';
  const strokeWidth = active ? 0 : 1.9;

  if (tab === 'Home') {
    return active ? (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M12 2.5L3 9.7V20.5C3 21.33 3.67 22 4.5 22H19.5C20.33 22 21 21.33 21 20.5V9.7L12 2.5Z"
          fill={fg}
        />
        <Rect x="9.5" y="13.5" width="5" height="8.5" rx="0.8" fill={cutout} />
      </Svg>
    ) : (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M3 10.2L12 3L21 10.2V20C21 20.55 20.55 21 20 21H4C3.45 21 3 20.55 3 20V10.2Z"
          stroke={fg}
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
        <Path
          d="M9.5 21V14C9.5 13.45 9.95 13 10.5 13H13.5C14.05 13 14.5 13.45 14.5 14V21"
          stroke={fg}
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
      </Svg>
    );
  }

  if (tab === 'Course') {
    return active ? (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M2.5 5.5C2.5 4.4 3.4 3.5 4.5 3.5H9.2C10.5 3.5 11.7 4.2 12 5.3C12.3 4.2 13.5 3.5 14.8 3.5H19.5C20.6 3.5 21.5 4.4 21.5 5.5V18.5C21.5 19.6 20.6 20.5 19.5 20.5H14.5C13.4 20.5 12.5 21 12 21.7C11.5 21 10.6 20.5 9.5 20.5H4.5C3.4 20.5 2.5 19.6 2.5 18.5V5.5Z"
          fill={fg}
        />
        <Rect x="11.2" y="5" width="1.6" height="15" rx="0.8" fill={cutout} />
        <Rect x="5.5" y="8" width="4" height="1.5" rx="0.75" fill={cutout} />
        <Rect x="5.5" y="11.5" width="4" height="1.5" rx="0.75" fill={cutout} />
        <Rect x="14.5" y="8" width="4" height="1.5" rx="0.75" fill={cutout} />
        <Rect x="14.5" y="11.5" width="4" height="1.5" rx="0.75" fill={cutout} />
      </Svg>
    ) : (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M12 6C11.2 4.8 9.8 4 8.2 4H4C3.45 4 3 4.45 3 5V18C3 18.55 3.45 19 4 19H8.5C9.9 19 11.2 19.7 12 20.8C12.8 19.7 14.1 19 15.5 19H20C20.55 19 21 18.55 21 18V5C21 4.45 20.55 4 20 4H15.8C14.2 4 12.8 4.8 12 6Z"
          stroke={fg}
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
        <Path d="M12 6V20.5" stroke={fg} strokeWidth={strokeWidth} strokeLinecap="round" />
      </Svg>
    );
  }

  if (tab === 'Daily') {
    return active ? (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Rect x="2.5" y="3.5" width="19" height="17" rx="3.2" fill={fg} />
        <Path d="M9.8 8.3L16 12L9.8 15.7V8.3Z" fill={cutout} />
      </Svg>
    ) : (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Rect
          x="3"
          y="4"
          width="18"
          height="16"
          rx="3"
          stroke={fg}
          strokeWidth={strokeWidth}
        />
        <Path
          d="M10 8.5L15.5 12L10 15.5V8.5Z"
          stroke={fg}
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
      </Svg>
    );
  }

  // My Batch (Bookmark)
  return active ? (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M6.5 3H17.5C18.6 3 19.5 3.9 19.5 5V21.2L12 16.5L4.5 21.2V5C4.5 3.9 5.4 3 6.5 3Z"
        fill={fg}
      />
      <Rect x="8.5" y="7" width="7" height="1.6" rx="0.8" fill={cutout} />
      <Rect x="8.5" y="10.5" width="4.5" height="1.6" rx="0.8" fill={cutout} />
    </Svg>
  ) : (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M6.5 3.5H17.5C18.33 3.5 19 4.17 19 5V20.5L12 16L5 20.5V5C5 4.17 5.67 3.5 6.5 3.5Z"
        stroke={fg}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
    </Svg>
  );
}
