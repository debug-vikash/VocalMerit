import { Loader2 } from 'lucide-react';

const VARIANT_CLASSES = {
  primary:
    'bg-[#47796D] text-white border border-[#47796D] hover:bg-[#3B665C] hover:border-[#3B665C]',
  secondary:
    'bg-white text-[#252525] border border-[#E7E7E2] hover:bg-[#F7F7F4] hover:border-[#D5D5CE] shadow-[var(--shadow-subtle)]',
  ghost:
    'bg-transparent text-[#252525] border border-transparent hover:bg-[#EFEFEA]',
  danger:
    'bg-white text-[#B42318] border border-[#E7E7E2] hover:bg-[#FEF3F2] hover:border-[#FECDCA]',
};

const SIZE_CLASSES = {
  sm: 'h-8 px-3 text-[13px] gap-1.5 rounded-[6px]',
  md: 'h-9 px-3.5 text-[13.5px] gap-2 rounded-[6px]',
  lg: 'h-10 px-4 text-sm gap-2 rounded-[6px]',
};

/**
 * Reusable button component following VocalMerit's minimal editorial design system.
 */
export function Button({
  children,
  variant = 'primary',
  size = 'md',
  type = 'button',
  loading = false,
  disabled = false,
  icon: Icon,
  className = '',
  ...props
}) {
  const isDisabled = disabled || loading;

  return (
    <button
      type={type}
      disabled={isDisabled}
      className={[
        'inline-flex items-center justify-center font-medium transition-colors duration-150 select-none',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#47796D]/30 focus-visible:ring-offset-1',
        'disabled:opacity-50 disabled:pointer-events-none cursor-pointer',
        VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary,
        SIZE_CLASSES[size] || SIZE_CLASSES.md,
        className,
      ].join(' ')}
      {...props}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
      ) : Icon ? (
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      ) : null}
      {children && <span>{children}</span>}
    </button>
  );
}
