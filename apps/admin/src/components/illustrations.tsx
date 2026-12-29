'use client';

export type AdminIllustrationVariant =
  | 'welcome'
  | 'courses'
  | 'uploads'
  | 'content'
  | 'error'
  | 'overview';

export function AdminIllustration({
  variant,
  className = 'h-44 w-auto',
}: {
  variant: AdminIllustrationVariant;
  className?: string;
}) {
  if (variant === 'welcome') {
    return (
      <svg
        viewBox="0 0 420 260"
        fill="none"
        className={className}
        aria-hidden="true"
      >
        <rect width="420" height="260" rx="18" fill="#F2E2D0" />
        <circle cx="352" cy="48" r="28" fill="#E5CBB0" />
        <rect x="44" y="42" width="110" height="176" rx="10" fill="#189E8E" />
        <rect x="56" y="58" width="86" height="8" rx="4" fill="#A7F3D0" fillOpacity="0.6" />
        <circle cx="99" cy="128" r="20" fill="#0F172A" />
        <path d="M93 118L111 128L93 138V118Z" fill="#FFFFFF" />
        <rect x="176" y="74" width="196" height="136" rx="12" fill="#FFFFFF" />
        <circle cx="198" cy="94" r="9" fill="#F08A6C" />
        <rect x="214" y="90" width="90" height="8" rx="4" fill="#CBD5E1" />
        <rect x="192" y="114" width="164" height="62" rx="8" fill="#DCEFFD" />
        <circle cx="242" cy="144" r="18" fill="#0866FF" fillOpacity="0.22" />
        <path d="M192 162C222 134 252 134 282 158C312 138 338 142 356 164V176H192V162Z" fill="#60A5FA" />
        <rect x="192" y="188" width="110" height="6" rx="3" fill="#E2E8F0" />
        <path d="M276 236L294 176L318 176L334 236H312L305 204L296 236H276Z" fill="#EA8E7D" />
        <path d="M286 138H324L318 178H292L286 138Z" fill="#FFFFFF" />
        <circle cx="305" cy="120" r="12" fill="#1E293B" />
        <path d="M274 140L256 168" stroke="#1E293B" strokeWidth="7" strokeLinecap="round" />
        <path d="M324 142L346 166" stroke="#1E293B" strokeWidth="7" strokeLinecap="round" />
        <path d="M366 36V52M358 44H374" stroke="#FFFFFF" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M148 26V38M142 32H154" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
      </svg>
    );
  }

  if (variant === 'overview') {
    return (
      <svg
        viewBox="0 0 280 150"
        fill="none"
        className={className}
        aria-hidden="true"
      >
        <rect x="12" y="16" width="256" height="118" rx="16" fill="#EBF5FF" />
        <rect x="166" y="34" width="84" height="62" rx="10" fill="#D1FAE5" stroke="#A7F3D0" />
        <path d="M180 80L198 62L214 72L236 48" stroke="#059669" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M225 48H236V59" stroke="#059669" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        <ellipse cx="86" cy="108" rx="56" ry="22" fill="#FB923C" />
        <rect x="44" y="88" width="86" height="22" rx="11" fill="#F97316" />
        <circle cx="80" cy="64" r="11" fill="#7C2D12" />
        <path d="M62 84C68 74 96 74 102 88L94 108H68L62 84Z" fill="#0F766E" />
        <rect x="110" y="96" width="42" height="28" rx="4" fill="#FFFFFF" stroke="#CBD5E1" />
        <rect x="118" y="104" width="26" height="4" rx="2" fill="#0866FF" />
        <rect x="118" y="112" width="18" height="4" rx="2" fill="#CBD5E1" />
      </svg>
    );
  }

  if (variant === 'error') {
    return (
      <svg
        viewBox="0 0 220 150"
        fill="none"
        className={className}
        aria-hidden="true"
      >
        <ellipse cx="110" cy="126" rx="74" ry="12" fill="#FEE2E2" />
        <rect x="52" y="28" width="116" height="82" rx="12" fill="#FFFFFF" stroke="#FCA5A5" strokeWidth="2" />
        <rect x="66" y="42" width="44" height="6" rx="3" fill="#FECACA" />
        <circle cx="110" cy="76" r="21" fill="#FEE2E2" />
        <path d="M110 66V79" stroke="#DC2626" strokeWidth="3.5" strokeLinecap="round" />
        <circle cx="110" cy="87" r="2.2" fill="#DC2626" />
        <path d="M36 42L44 50M44 42L36 50" stroke="#F87171" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="182" cy="54" r="5" fill="#FCA5A5" />
      </svg>
    );
  }

  if (variant === 'uploads') {
    return (
      <svg
        viewBox="0 0 220 150"
        fill="none"
        className={className}
        aria-hidden="true"
      >
        <ellipse cx="110" cy="128" rx="72" ry="12" fill="#E7F3FF" />
        <rect x="48" y="34" width="124" height="80" rx="12" fill="#FFFFFF" stroke="#BFDBFE" strokeWidth="2" />
        <circle cx="110" cy="72" r="22" fill="#E7F3FF" />
        <path d="M110 82V62M110 62L101 71M110 62L119 71" stroke="#0866FF" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="68" y="100" width="84" height="5" rx="2.5" fill="#DBEAFE" />
        <rect x="68" y="100" width="42" height="5" rx="2.5" fill="#0866FF" />
        <circle cx="38" cy="60" r="6" fill="#93C5FD" />
        <path d="M184 36V48M178 42H190" stroke="#60A5FA" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    );
  }

  if (variant === 'content') {
    return (
      <svg
        viewBox="0 0 220 150"
        fill="none"
        className={className}
        aria-hidden="true"
      >
        <ellipse cx="110" cy="128" rx="72" ry="12" fill="#E7F3FF" />
        <rect x="44" y="28" width="132" height="28" rx="8" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="2" />
        <rect x="56" y="38" width="16" height="8" rx="2" fill="#0866FF" />
        <rect x="80" y="39" width="70" height="6" rx="3" fill="#CBD5E1" />
        <rect x="60" y="64" width="116" height="26" rx="8" fill="#FFFFFF" stroke="#BFDBFE" strokeWidth="2" />
        <circle cx="75" cy="77" r="6" fill="#E7F3FF" />
        <rect x="88" y="74" width="66" height="6" rx="3" fill="#93C5FD" />
        <rect x="60" y="96" width="116" height="22" rx="8" fill="#F8FAFC" stroke="#E2E8F0" strokeWidth="2" strokeDasharray="4 4" />
        <rect x="74" y="104" width="52" height="5" rx="2.5" fill="#CBD5E1" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 220 150"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <ellipse cx="110" cy="128" rx="74" ry="12" fill="#E7F3FF" />
      <rect x="42" y="28" width="136" height="86" rx="12" fill="#FFFFFF" stroke="#BFDBFE" strokeWidth="2" />
      <rect x="56" y="42" width="108" height="44" rx="8" fill="#EFF6FF" />
      <circle cx="110" cy="64" r="13" fill="#0866FF" />
      <path d="M106 58L117 64L106 70V58Z" fill="#FFFFFF" />
      <rect x="56" y="96" width="76" height="6" rx="3" fill="#CBD5E1" />
      <rect x="140" y="94" width="24" height="10" rx="5" fill="#DCFCE7" />
      <path d="M188 38V50M182 44H194" stroke="#60A5FA" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="32" cy="52" r="5" fill="#FDBA74" />
    </svg>
  );
}
