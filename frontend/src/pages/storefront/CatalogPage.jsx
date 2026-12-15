import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ChevronDown,
  ChevronRight,
  FolderOpen,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { ProductCard } from '../../components/ProductCard';
import { Pagination } from '../../components/Pagination';
import { EmptyState } from '../../components/EmptyState';
import { ProductCardSkeleton } from '../../components/Spinner';

const PAGE_LIMIT = 12;

function findCategoryInfo(categories, targetId) {
  if (!targetId || !Array.isArray(categories)) return null;
  const target = String(targetId);
  for (const parent of categories) {
    if (String(parent.id) === target) {
      return { current: parent, parent: null };
    }
    if (Array.isArray(parent.children)) {
      for (const child of parent.children) {
        if (String(child.id) === target) {
          return { current: child, parent };
        }
      }
    }
  }
  return null;
}

export function CatalogPage() {
  const { categoryId: paramCategoryId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { categories } = useAuth();

  const queryText = (searchParams.get('q') || '').trim();
  const queryCategoryId = searchParams.get('category') || '';
  const activeCategoryId = paramCategoryId || queryCategoryId || '';
  const rawSort = searchParams.get('sort') || (queryText ? 'relevance' : 'endingSoon');
  const activeSort =
    rawSort === 'relevance' && !queryText ? 'endingSoon' : rawSort;
  const activePage = Math.max(1, Number(searchParams.get('page')) || 1);

  const [products, setProducts] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [localSearch, setLocalSearch] = useState(queryText);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [expandedParents, setExpandedParents] = useState(() => new Set());

  const categoryInfo = useMemo(
    () => findCategoryInfo(categories, activeCategoryId),
    [categories, activeCategoryId]
  );

  // Sync local search input with URL
  useEffect(() => {
    setLocalSearch(queryText);
  }, [queryText]);

  // Auto-expand parent category that matches activeCategoryId
  useEffect(() => {
    if (!categories.length) return;
    setExpandedParents((prev) => {
      const next = new Set(prev);
      if (categoryInfo?.parent?.id) {
        next.add(String(categoryInfo.parent.id));
      } else if (categoryInfo?.current?.id) {
        next.add(String(categoryInfo.current.id));
      } else if (next.size === 0) {
        categories.slice(0, 4).forEach((cat) => next.add(String(cat.id)));
      }
      return next;
    });
  }, [categories, categoryInfo]);

  // Fetch products
  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function fetchCatalog() {
      setLoading(true);
      setError('');
      try {
        const res = await api.get(
          '/api/products',
          {
            q: queryText || undefined,
            category: activeCategoryId || undefined,
            sort: activeSort,
            page: activePage,
            limit: PAGE_LIMIT,
          },
          { signal: controller.signal }
        );
        if (!active) return;
        setProducts(Array.isArray(res?.products) ? res.products : []);
        setTotal(Number(res?.total || 0));
        setTotalPages(Math.max(1, Number(res?.totalPages || 1)));
      } catch (err) {
        if (err?.name === 'AbortError' || !active) return;
        setError(err?.message || 'Không thể tải danh sách sản phẩm.');
        setProducts([]);
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    fetchCatalog();
    return () => {
      active = false;
      controller.abort();
    };
  }, [queryText, activeCategoryId, activeSort, activePage]);

  const updateQueryParams = (updates, { resetPage = true } = {}) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([key, value]) => {
      if (value === undefined || value === null || value === '') {
        next.delete(key);
      } else {
        next.set(key, String(value));
      }
    });
    if (resetPage) {
      next.delete('page');
    }
    setSearchParams(next);
  };

  const handleSelectCategory = (nextCatId) => {
    setMobileFilterOpen(false);
    const nextParams = new URLSearchParams();
    if (queryText) nextParams.set('q', queryText);
    if (activeSort && activeSort !== 'endingSoon') nextParams.set('sort', activeSort);
    const qs = nextParams.toString();

    if (!nextCatId) {
      navigate(qs ? `/products?${qs}` : '/products');
    } else {
      navigate(qs ? `/products/category/${nextCatId}?${qs}` : `/products/category/${nextCatId}`);
    }
  };

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    const trimmed = localSearch.trim();
    updateQueryParams({
      q: trimmed || null,
      sort: trimmed ? 'relevance' : activeSort === 'relevance' ? 'endingSoon' : activeSort,
    });
  };

  const handleClearSearch = () => {
    setLocalSearch('');
    updateQueryParams({
      q: null,
      sort: activeSort === 'relevance' ? 'endingSoon' : activeSort,
    });
  };

  const handleClearAllFilters = () => {
    setLocalSearch('');
    navigate('/products');
  };

  const handlePageChange = (nextPage) => {
    updateQueryParams({ page: nextPage > 1 ? nextPage : null }, { resetPage: false });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const toggleParentExpand = (parentId) => {
    setExpandedParents((prev) => {
      const next = new Set(prev);
      const key = String(parentId);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const sortOptions = useMemo(() => {
    const list = [
      { value: 'endingSoon', label: 'Sắp kết thúc' },
      { value: 'priceAsc', label: 'Giá tăng dần' },
      { value: 'priceDesc', label: 'Giá giảm dần' },
      { value: 'newest', label: 'Mới đăng' },
    ];
    if (queryText) {
      list.unshift({ value: 'relevance', label: 'Phù hợp nhất' });
    }
    return list;
  }, [queryText]);

  const headingTitle = queryText
    ? `Kết quả cho “${queryText}”`
    : categoryInfo?.current?.name || 'Tất cả phiên đấu giá';

  const hasFilters = Boolean(queryText || activeCategoryId);

  const renderCategoryRail = () => (
    <div className="rounded-lg border border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <h2 className="text-sm font-bold text-[#12161F]">Danh mục</h2>
        {activeCategoryId && (
          <button
            type="button"
            onClick={() => handleSelectCategory('')}
            className="text-xs font-medium text-[#1D4ED8] hover:text-[#1E40AF]"
          >
            Tất cả
          </button>
        )}
      </div>

      <nav aria-label="Bộ lọc danh mục" className="p-2">
        <button
          type="button"
          onClick={() => handleSelectCategory('')}
          className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm transition-colors ${
            !activeCategoryId
              ? 'bg-[#12161F] font-semibold text-white'
              : 'text-[#12161F] hover:bg-slate-100'
          }`}
        >
          <span>Tất cả sản phẩm</span>
        </button>

        <div className="mt-1 space-y-0.5">
          {categories.map((parent) => {
            const parentIdStr = String(parent.id);
            const hasChildren = Array.isArray(parent.children) && parent.children.length > 0;
            const isParentActive = String(activeCategoryId) === parentIdStr;
            const hasActiveChild =
              hasChildren &&
              parent.children.some((c) => String(c.id) === String(activeCategoryId));
            const isExpanded = expandedParents.has(parentIdStr) || hasActiveChild || isParentActive;

            return (
              <div key={parent.id} className="rounded-md">
                <div className="flex items-center">
                  <button
                    type="button"
                    onClick={() => handleSelectCategory(parent.id)}
                    className={`flex-1 truncate rounded-md px-3 py-2 text-left text-sm transition-colors ${
                      isParentActive
                        ? 'bg-blue-50 font-semibold text-[#1D4ED8]'
                        : hasActiveChild
                          ? 'font-semibold text-[#12161F] hover:bg-slate-100'
                          : 'text-[#334155] hover:bg-slate-100'
                    }`}
                  >
                    {parent.name}
                  </button>
                  {hasChildren && (
                    <button
                      type="button"
                      onClick={() => toggleParentExpand(parent.id)}
                      aria-label={isExpanded ? `Thu gọn ${parent.name}` : `Mở rộng ${parent.name}`}
                      aria-expanded={isExpanded}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#64748B] hover:bg-slate-100 hover:text-[#12161F]"
                    >
                      {isExpanded ? (
                        <ChevronDown className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  )}
                </div>

                {hasChildren && isExpanded && (
                  <ul className="mb-1 ml-3 mt-0.5 space-y-0.5 border-l border-slate-200 pl-2.5">
                    {parent.children.map((child) => {
                      const isChildActive = String(activeCategoryId) === String(child.id);
                      return (
                        <li key={child.id}>
                          <button
                            type="button"
                            onClick={() => handleSelectCategory(child.id)}
                            className={`block w-full truncate rounded-md px-2.5 py-1.5 text-left text-xs transition-colors ${
                              isChildActive
                                ? 'bg-blue-50 font-semibold text-[#1D4ED8]'
                                : 'text-[#475569] hover:bg-slate-100 hover:text-[#12161F]'
                            }`}
                          >
                            {child.name}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </nav>
    </div>
  );

  return (
    <div className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 lg:px-8">
      {/* Breadcrumb */}
      <nav aria-label="Đường dẫn" className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-[#64748B]">
        <Link to="/" className="hover:text-[#1D4ED8]">
          Trang chủ
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
        <Link to="/products" className="hover:text-[#1D4ED8]">
          Sàn đấu giá
        </Link>
        {categoryInfo?.parent && (
          <>
            <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <Link
              to={`/products/category/${categoryInfo.parent.id}`}
              className="hover:text-[#1D4ED8]"
            >
              {categoryInfo.parent.name}
            </Link>
          </>
        )}
        {categoryInfo?.current && (
          <>
            <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <span className="font-medium text-[#12161F]">{categoryInfo.current.name}</span>
          </>
        )}
      </nav>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Collapsible Category Rail (Desktop) */}
        <aside className="hidden lg:col-span-3 lg:block">
          <div className="sticky top-22">{renderCategoryRail()}</div>
        </aside>

        {/* Right Catalog Content */}
        <div className="min-w-0 lg:col-span-9">
          {/* Top Toolbar */}
          <div className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <h1 className="text-xl font-bold tracking-tight text-[#12161F] sm:text-2xl">
                  {headingTitle}
                </h1>
                <p className="mt-1 text-sm text-[#64748B] tabular-nums">
                  {loading ? 'Đang tải danh sách...' : `${total} sản phẩm phù hợp`}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setMobileFilterOpen((prev) => !prev)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-[#12161F] hover:bg-slate-50 lg:hidden"
                >
                  <SlidersHorizontal className="h-4 w-4 text-[#475569]" aria-hidden="true" />
                  <span>Danh mục</span>
                </button>

                <label className="flex items-center gap-2 text-sm text-[#475569]">
                  <span className="hidden sm:inline">Sắp xếp:</span>
                  <select
                    value={activeSort}
                    onChange={(e) => updateQueryParams({ sort: e.target.value })}
                    aria-label="Sắp xếp sản phẩm"
                    className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    {sortOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            {/* Inline Catalog Search + Active Filter Pills */}
            <form onSubmit={handleSearchSubmit} className="mt-4 flex gap-2">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={localSearch}
                  onChange={(e) => setLocalSearch(e.target.value)}
                  placeholder="Lọc theo tên sản phẩm, từ khóa..."
                  aria-label="Tìm kiếm trong danh mục"
                  className="h-9 w-full rounded-md border border-slate-300 bg-[#F8F9FA] pl-9 pr-3 text-sm text-[#12161F] placeholder:text-[#64748B] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="inline-flex h-9 items-center justify-center rounded-md bg-[#12161F] px-4 text-sm font-medium text-white transition-colors hover:bg-[#1E293B]"
              >
                Tìm kiếm
              </button>
            </form>

            {hasFilters && (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                <span className="text-xs font-medium text-[#64748B]">Bộ lọc đang bật:</span>

                {queryText && (
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-[#F8F9FA] px-2.5 py-1 text-xs font-medium text-[#12161F]">
                    <span>Từ khóa: {queryText}</span>
                    <button
                      type="button"
                      onClick={handleClearSearch}
                      aria-label="Xóa từ khóa tìm kiếm"
                      className="rounded p-0.5 text-[#64748B] hover:bg-slate-200 hover:text-[#12161F]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                )}

                {activeCategoryId && (
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-[#1D4ED8]">
                    <span>Danh mục: {categoryInfo?.current?.name || `#${activeCategoryId}`}</span>
                    <button
                      type="button"
                      onClick={() => handleSelectCategory('')}
                      aria-label="Bỏ lọc danh mục"
                      className="rounded p-0.5 text-[#1D4ED8] hover:bg-blue-100"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                )}

                <button
                  type="button"
                  onClick={handleClearAllFilters}
                  className="text-xs font-medium text-[#475569] underline underline-offset-2 hover:text-[#12161F]"
                >
                  Xóa tất cả
                </button>
              </div>
            )}
          </div>

          {/* Mobile Category Drawer */}
          {mobileFilterOpen && (
            <div className="mt-4 lg:hidden">{renderCategoryRail()}</div>
          )}

          {error && (
            <div
              role="alert"
              className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#B91C1C]"
            >
              {error}
            </div>
          )}

          {/* Product Grid */}
          <div className="mt-5">
            {loading ? (
              <ProductCardSkeleton
                count={6}
                className="grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 lg:grid-cols-3"
              />
            ) : products.length > 0 ? (
              <>
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
                  {products.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      className={
                        product.isNew
                          ? 'ring-1 ring-[#B45309]/40 border-[#B45309]/50'
                          : ''
                      }
                    />
                  ))}
                </div>

                <Pagination
                  page={activePage}
                  totalPages={totalPages}
                  onPageChange={handlePageChange}
                  className="mt-8"
                />
              </>
            ) : (
              <EmptyState
                icon={FolderOpen}
                title="Không tìm thấy sản phẩm phù hợp"
                description={
                  hasFilters
                    ? 'Không có phiên đấu giá nào khớp với từ khóa hoặc danh mục bạn đang chọn. Hãy thử xóa bớt bộ lọc.'
                    : 'Hiện chưa có sản phẩm nào đang mở đấu giá trên sàn.'
                }
                action={
                  hasFilters ? (
                    <button
                      type="button"
                      onClick={handleClearAllFilters}
                      className="inline-flex h-9 items-center justify-center rounded-md bg-[#12161F] px-4 text-sm font-medium text-white transition-colors hover:bg-[#1E293B]"
                    >
                      Xóa bộ lọc
                    </button>
                  ) : (
                    <Link
                      to="/"
                      className="inline-flex h-9 items-center justify-center rounded-md bg-[#12161F] px-4 text-sm font-medium text-white transition-colors hover:bg-[#1E293B]"
                    >
                      Quay về trang chủ
                    </Link>
                  )
                }
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default CatalogPage;
