import { ChevronLeft, ChevronRight } from 'lucide-react';

interface PaginationProps {
  page: number;
  totalPages: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
}

function pageNumbers(page: number, totalPages: number): number[] {
  const count = Math.min(5, totalPages);
  const start = Math.max(1, Math.min(page - Math.floor(count / 2), totalPages - count + 1));
  return Array.from({ length: count }, (_, index) => start + index);
}

export function Pagination({ page, totalPages, pageSize, total, onPageChange }: PaginationProps) {
  return (
    <nav className="pagination" aria-label="分页导航">
      <div className="pagination-controls">
        <button
          type="button"
          className="page-step"
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
        >
          <ChevronLeft size={14} />
          <span>上一页</span>
        </button>

        <div className="page-number-group">
          {pageNumbers(page, totalPages).map((item) => (
            <button
              key={item}
              type="button"
              className={`page-number ${item === page ? 'page-number-active' : ''}`}
              aria-current={item === page ? 'page' : undefined}
              aria-label={`第 ${item} 页`}
              onClick={() => onPageChange(item)}
            >
              {item}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="page-step"
          onClick={() => onPageChange(page + 1)}
          disabled={page >= totalPages}
        >
          <span>下一页</span>
          <ChevronRight size={14} />
        </button>
      </div>
      <div className="pagination-meta">
        第 {page} / {totalPages} 页 · 共 {total} 篇（每页 {pageSize} 篇）
      </div>
    </nav>
  );
}
