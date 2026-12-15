import { ChevronLeft, ChevronRight } from 'lucide-react';

function buildPageList(page, totalPages) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  const pages = [1];
  const left = Math.max(2, page - 1);
  const right = Math.min(totalPages - 1, page + 1);

  if (left > 2) {
    pages.push('ellipsis-left');
  }
  for (let i = left; i <= right; i += 1) {
    pages.push(i);
  }
  if (right < totalPages - 1) {
    pages.push('ellipsis-right');
  }
  pages.push(totalPages);

  return pages;
}

export function Pagination({ page = 1, totalPages = 1, onPageChange, className = '' }) {
  const currentPage = Number(page) || 1;
  const total = Number(totalPages) || 1;

  if (total <= 1) return null;

  const pages = buildPageList(currentPage, total);

  const handleGo = (nextPage) => {
    if (nextPage < 1 || nextPage > total || nextPage === currentPage) return;
    if (typeof onPageChange === 'function') {
      onPageChange(nextPage);
    }
  };

  return (
    <nav
      aria-label="Phân trang"
      className={`flex items-center justify-center gap-1.5 ${className}`}
    >
      <button
        type="button"
        onClick={() => handleGo(currentPage - 1)}
        disabled={currentPage <= 1}
        aria-label="Trang trước"
        className="inline-flex h-9 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-sm font-medium text-[#12161F] transition-colors hover:border-slate-400 disabled:cursor-not-allowed disabled:opacity-45"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        <span className="hidden sm:inline">Trước</span>
      </button>

      <div className="flex items-center gap-1">
        {pages.map((item) => {
          if (typeof item === 'string') {
            return (
              <span
                key={item}
                className="inline-flex h-9 w-8 items-center justify-center text-sm text-[#64748B]"
                aria-hidden="true"
              >
                ...
              </span>
            );
          }

          const isActive = item === currentPage;
          return (
            <button
              key={item}
              type="button"
              onClick={() => handleGo(item)}
              aria-current={isActive ? 'page' : undefined}
              className={`inline-flex h-9 min-w-[2.25rem] items-center justify-center rounded-md border px-2 text-sm font-medium tabular-nums transition-colors ${
                isActive
                  ? 'border-[#12161F] bg-[#12161F] text-white'
                  : 'border-slate-200 bg-white text-[#12161F] hover:border-slate-400'
              }`}
            >
              {item}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => handleGo(currentPage + 1)}
        disabled={currentPage >= total}
        aria-label="Trang sau"
        className="inline-flex h-9 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-sm font-medium text-[#12161F] transition-colors hover:border-slate-400 disabled:cursor-not-allowed disabled:opacity-45"
      >
        <span className="hidden sm:inline">Sau</span>
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </button>
    </nav>
  );
}

export default Pagination;
