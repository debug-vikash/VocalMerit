import { Card } from '../components/ui';

/**
 * Minimal empty-state shell used as the foundation before individual pages are built.
 */
export function WorkspacePlaceholderPage({ title = 'Workspace' }) {
  return (
    <Card padding="lg" className="min-h-[260px] flex flex-col justify-center items-start">
      <p className="text-xs font-medium uppercase tracking-wider text-[#737373]">
        Foundation Ready
      </p>
      <h2 className="mt-1.5 text-lg font-semibold text-[#252525] tracking-[-0.015em]">
        {title}
      </h2>
      <p className="mt-1 max-w-md text-sm text-[#737373] leading-relaxed">
        This section is an empty layout placeholder. Page views and interview workflows will be connected here next.
      </p>
    </Card>
  );
}
