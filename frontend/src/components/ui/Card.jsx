/**
 * White surface card with crisp 1px border and subtle elevation.
 */
export function Card({ children, className = '', padding = 'md', ...props }) {
  const paddingClasses = {
    none: '',
    sm: 'p-4',
    md: 'p-5',
    lg: 'p-6',
  };

  return (
    <div
      className={[
        'bg-white border border-[#E7E7E2] rounded-[8px] shadow-[var(--shadow-card)]',
        paddingClasses[padding] ?? paddingClasses.md,
        className,
      ].join(' ')}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({ children, className = '' }) {
  return (
    <div className={['flex flex-col gap-1 pb-4 border-b border-[#E7E7E2]', className].join(' ')}>
      {children}
    </div>
  );
}

export function CardTitle({ children, className = '' }) {
  return (
    <h3 className={['text-[15px] font-semibold text-[#252525] tracking-[-0.01em]', className].join(' ')}>
      {children}
    </h3>
  );
}

export function CardDescription({ children, className = '' }) {
  return (
    <p className={['text-[13px] text-[#737373] leading-relaxed', className].join(' ')}>
      {children}
    </p>
  );
}

export function CardContent({ children, className = '' }) {
  return <div className={['pt-4', className].join(' ')}>{children}</div>;
}

export function CardFooter({ children, className = '' }) {
  return (
    <div className={['pt-4 mt-4 border-t border-[#E7E7E2] flex items-center justify-end gap-2', className].join(' ')}>
      {children}
    </div>
  );
}
