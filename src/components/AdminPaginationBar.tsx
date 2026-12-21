import React, { useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface PaginationSlice<T> {
  pageItems: T[];
  safePage: number;
  totalPages: number;
}

export function paginateItems<T>(
  items: readonly T[],
  currentPage: number,
  pageSize: number
): PaginationSlice<T> {
  const safeSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(items.length / safeSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const start = (safePage - 1) * safeSize;
  return {
    pageItems: items.slice(start, start + safeSize),
    safePage,
    totalPages,
  };
}

interface AdminPaginationBarProps {
  currentPage: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  itemLabel?: string;
  pageSizeOptions?: readonly number[];
  onPageSizeChange?: (size: number) => void;
  className?: string;
}

export const AdminPaginationBar: React.FC<AdminPaginationBarProps> = ({
  currentPage,
  totalItems,
  pageSize,
  onPageChange,
  itemLabel = 'items',
  pageSizeOptions,
  onPageSizeChange,
  className = '',
}) => {
  const safeSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);

  const pageTokens = useMemo<(number | 'ellipsis-left' | 'ellipsis-right')[]>(() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, idx) => idx + 1);
    }
    const tokens: (number | 'ellipsis-left' | 'ellipsis-right')[] = [1];
    const start = Math.max(2, safePage - 1);
    const end = Math.min(totalPages - 1, safePage + 1);
    if (start > 2) tokens.push('ellipsis-left');
    for (let p = start; p <= end; p += 1) {
      tokens.push(p);
    }
    if (end < totalPages - 1) tokens.push('ellipsis-right');
    tokens.push(totalPages);
    return tokens;
  }, [safePage, totalPages]);

  if (totalItems === 0) return null;

  const minOption =
    pageSizeOptions && pageSizeOptions.length > 0
      ? Math.min(...pageSizeOptions)
      : safeSize;
  if (totalPages <= 1 && (!onPageSizeChange || totalItems <= minOption)) {
    return null;
  }

  const startIdx = (safePage - 1) * safeSize + 1;
  const endIdx = Math.min(safePage * safeSize, totalItems);

  return (
    <div
      className={`px-4 py-3 border-t border-[#E5E5E5] bg-[#FAFAFB] rounded-b-2xl flex flex-wrap items-center justify-between gap-3 text-xs ${className}`}
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-[#525252] tabular-nums">
          Showing <strong className="text-[#0A0A0A]">{startIdx}–{endIdx}</strong> of{' '}
          <strong className="text-[#0A0A0A]">{totalItems.toLocaleString()}</strong> {itemLabel}
        </span>

        {pageSizeOptions && pageSizeOptions.length > 1 && onPageSizeChange && (
          <label className="inline-flex items-center gap-1.5 text-[#525252]">
            <span>Per page:</span>
            <select
              value={safeSize}
              onChange={(e) => {
                onPageSizeChange(Number(e.target.value));
                onPageChange(1);
              }}
              aria-label={`Items per page for ${itemLabel}`}
              className="px-2 py-1 rounded-lg border border-[#D4D4D4] bg-white text-xs font-semibold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {totalPages > 1 && (
        <div className="inline-flex flex-wrap items-center gap-1">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => onPageChange(Math.max(1, safePage - 1))}
            className="px-2.5 py-1.5 rounded-lg border border-[#D4D4D4] bg-white hover:border-[#0A0A0A] disabled:opacity-40 font-semibold text-[#0A0A0A] inline-flex items-center gap-1 transition-colors"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Prev</span>
          </button>

          <div className="hidden sm:inline-flex items-center gap-1">
            {pageTokens.map((token) =>
              typeof token === 'number' ? (
                <button
                  key={token}
                  type="button"
                  onClick={() => onPageChange(token)}
                  aria-label={`Page ${token}`}
                  aria-current={token === safePage ? 'page' : undefined}
                  className={`min-w-[2rem] px-2 py-1.5 rounded-lg border text-xs font-bold tabular-nums transition-colors ${
                    token === safePage
                      ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                      : 'bg-white text-[#525252] border-[#D4D4D4] hover:border-[#0A0A0A] hover:text-[#0A0A0A]'
                  }`}
                >
                  {token}
                </button>
              ) : (
                <span
                  key={token}
                  className="px-1.5 text-[#737373] select-none"
                  aria-hidden="true"
                >
                  …
                </span>
              )
            )}
          </div>

          <span className="sm:hidden px-2 font-bold text-[#0A0A0A] tabular-nums">
            {safePage} / {totalPages}
          </span>

          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
            className="px-2.5 py-1.5 rounded-lg border border-[#D4D4D4] bg-white hover:border-[#0A0A0A] disabled:opacity-40 font-semibold text-[#0A0A0A] inline-flex items-center gap-1 transition-colors"
          >
            <span>Next</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
