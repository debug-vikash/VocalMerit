import { useId } from 'react';

/**
 * Reusable form input with optional label, leading icon, helper text, and error state.
 */
export function Input({
  label,
  hint,
  error,
  icon: Icon,
  id,
  className = '',
  containerClassName = '',
  ...props
}) {
  const generatedId = useId();
  const inputId = id || generatedId;

  return (
    <div className={['flex flex-col gap-1.5', containerClassName].join(' ')}>
      {label && (
        <label
          htmlFor={inputId}
          className="text-[13px] font-medium text-[#252525] leading-none"
        >
          {label}
        </label>
      )}

      <div className="relative flex items-center">
        {Icon && (
          <Icon
            className="pointer-events-none absolute left-3 h-4 w-4 text-[#737373]"
            aria-hidden="true"
          />
        )}
        <input
          id={inputId}
          aria-invalid={Boolean(error)}
          className={[
            'h-9 w-full rounded-[8px] border bg-white text-sm text-[#252525] placeholder:text-[#737373]/75',
            'transition-colors duration-150',
            'focus:outline-none focus:ring-2 focus:ring-[#47796D]/20 focus:border-[#47796D]',
            'disabled:bg-[#F7F7F4] disabled:text-[#737373] disabled:cursor-not-allowed',
            Icon ? 'pl-9 pr-3' : 'px-3',
            error
              ? 'border-[#D92D20] focus:border-[#D92D20] focus:ring-[#D92D20]/15'
              : 'border-[#E7E7E2] hover:border-[#D5D5CE]',
            className,
          ].join(' ')}
          {...props}
        />
      </div>

      {error ? (
        <p className="text-xs text-[#B42318]">{error}</p>
      ) : hint ? (
        <p className="text-xs text-[#737373]">{hint}</p>
      ) : null}
    </div>
  );
}
