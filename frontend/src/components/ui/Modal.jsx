import { useEffect } from 'react';
import { X } from 'lucide-react';

/**
 * Accessible modal dialog with backdrop and Escape-key dismissal.
 */
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  maxWidth = 'max-w-lg',
}) {
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose?.();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? 'modal-title' : undefined}
    >
      <div
        className="fixed inset-0 bg-[#252525]/25 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        className={[
          'relative z-10 w-full bg-white border border-[#E7E7E2] rounded-[10px] shadow-[var(--shadow-modal)]',
          maxWidth,
        ].join(' ')}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[#E7E7E2]">
          <div className="flex flex-col gap-0.5">
            {title && (
              <h2
                id="modal-title"
                className="text-[15px] font-semibold text-[#252525] tracking-[-0.01em]"
              >
                {title}
              </h2>
            )}
            {description && (
              <p className="text-[13px] text-[#737373]">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-[#737373] hover:bg-[#F7F7F4] hover:text-[#252525] transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="px-5 py-4 text-sm text-[#252525]">{children}</div>

        {footer && (
          <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-[#E7E7E2] bg-[#F7F7F4]/60 rounded-b-[10px]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
