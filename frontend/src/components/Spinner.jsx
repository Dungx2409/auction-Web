import { Loader2 } from 'lucide-react';

const SIZE_MAP = {
  sm: 'h-4 w-4',
  md: 'h-6 w-6',
  lg: 'h-8 w-8',
};

export function Spinner({
  label = 'Đang tải dữ liệu...',
  fullPage = false,
  size = 'md',
  className = '',
}) {
  const iconClass = SIZE_MAP[size] || SIZE_MAP.md;

  if (fullPage) {
    return (
      <div
        role="status"
        className={`flex min-h-[55vh] w-full flex-col items-center justify-center gap-3 px-4 text-center ${className}`}
      >
        <Loader2 className={`${iconClass} animate-spin text-[#1D4ED8]`} aria-hidden="true" />
        {label && <p className="text-sm font-medium text-[#475569]">{label}</p>}
      </div>
    );
  }

  return (
    <div
      role="status"
      className={`inline-flex items-center justify-center gap-2.5 text-sm text-[#475569] ${className}`}
    >
      <Loader2 className={`${iconClass} animate-spin text-[#1D4ED8]`} aria-hidden="true" />
      {label && <span>{label}</span>}
    </div>
  );
}

export function ProductCardSkeleton({ count = 4, className = '' }) {
  const items = Array.from({ length: count });

  return (
    <div
      aria-busy="true"
      aria-label="Đang tải danh sách sản phẩm"
      className={`grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4 ${className}`}
    >
      {items.map((_, index) => (
        <div
          key={index}
          className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white"
        >
          <div className="aspect-[4/3] w-full animate-pulse bg-slate-100" />
          <div className="flex flex-1 flex-col gap-3 p-4">
            <div className="h-3.5 w-24 animate-pulse rounded bg-slate-100" />
            <div className="space-y-1.5">
              <div className="h-4 w-full animate-pulse rounded bg-slate-200/80" />
              <div className="h-4 w-3/4 animate-pulse rounded bg-slate-200/80" />
            </div>
            <div className="mt-1 border-t border-slate-100 pt-3">
              <div className="h-3 w-16 animate-pulse rounded bg-slate-100" />
              <div className="mt-1.5 h-6 w-36 animate-pulse rounded bg-slate-200/90" />
            </div>
            <div className="mt-auto flex items-center justify-between border-t border-slate-100 pt-3">
              <div className="h-3.5 w-24 animate-pulse rounded bg-slate-100" />
              <div className="h-3.5 w-16 animate-pulse rounded bg-slate-100" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export default Spinner;
