const BADGE_VARIANTS = {
  neutral: 'bg-[#F7F7F4] text-[#737373] border-[#E7E7E2]',
  accent: 'bg-[#E8F0EC] text-[#47796D] border-[#D3E3DC]',
  success: 'bg-[#ECFDF3] text-[#067647] border-[#ABEFC6]',
  warning: 'bg-[#FFFAEB] text-[#B54708] border-[#FEDF89]',
  danger: 'bg-[#FEF3F2] text-[#B42318] border-[#FECDCA]',
};

/**
 * Compact status or category badge with 6px radius.
 */
export function Badge({ children, variant = 'neutral', className = '' }) {
  return (
    <span
      className={[
        'inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-[6px] border leading-5',
        BADGE_VARIANTS[variant] || BADGE_VARIANTS.neutral,
        className,
      ].join(' ')}
    >
      {children}
    </span>
  );
}
