import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Clock,
  Flame,
  Gavel,
  Search,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { api } from '../../lib/api';
import { formatCurrency, resolveImageUrl } from '../../lib/format';
import { useAuth } from '../../context/AuthContext';
import { ProductCard } from '../../components/ProductCard';
import { CountdownTimer } from '../../components/CountdownTimer';
import { EmptyState } from '../../components/EmptyState';
import { ProductCardSkeleton } from '../../components/Spinner';

function CuratedSection({
  id,
  icon: Icon,
  title,
  description,
  viewAllTo,
  products,
  loading,
  emptyTitle,
}) {
  return (
    <section id={id} className="border-t border-slate-200 py-10 sm:py-12">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-[#12161F]">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-[#1D4ED8]">
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2 className="text-xl font-bold tracking-tight text-[#12161F] sm:text-2xl">
              {title}
            </h2>
          </div>
          {description && (
            <p className="mt-1.5 text-sm text-[#475569]">{description}</p>
          )}
        </div>

        <Link
          to={viewAllTo}
          className="inline-flex h-9 w-fit items-center justify-center rounded-md border border-slate-300 bg-white px-3.5 text-sm font-medium text-[#12161F] transition-colors hover:border-slate-400 hover:bg-slate-50"
        >
          Xem tất cả
        </Link>
      </div>

      <div className="mt-6">
        {loading ? (
          <ProductCardSkeleton count={4} />
        ) : products.length > 0 ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={Gavel}
            title={emptyTitle || 'Chưa có phiên đấu giá đang mở'}
            description="Hiện chưa có sản phẩm nào trong nhóm này. Bạn có thể xem toàn bộ danh mục đang niêm yết trên sàn."
            action={
              <Link
                to="/products"
                className="inline-flex h-9 items-center justify-center rounded-md bg-[#12161F] px-4 text-sm font-medium text-white transition-colors hover:bg-[#1E293B]"
              >
                Khám phá toàn bộ sàn
              </Link>
            }
          />
        )}
      </div>
    </section>
  );
}

export function HomePage() {
  const { categories } = useAuth();
  const navigate = useNavigate();

  const [homeData, setHomeData] = useState({
    endingSoon: [],
    mostBids: [],
    highestPrice: [],
  });
  const [fallbackLots, setFallbackLots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [heroQuery, setHeroQuery] = useState('');

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function fetchHome() {
      setLoading(true);
      setError('');
      try {
        const res = await api.get('/api/home', undefined, { signal: controller.signal });
        if (!active) return;

        const endingSoon = Array.isArray(res?.endingSoon) ? res.endingSoon : [];
        const mostBids = Array.isArray(res?.mostBids) ? res.mostBids : [];
        const highestPrice = Array.isArray(res?.highestPrice) ? res.highestPrice : [];

        setHomeData({ endingSoon, mostBids, highestPrice });

        if (endingSoon.length === 0 && mostBids.length === 0 && highestPrice.length === 0) {
          try {
            const fallbackRes = await api.get(
              '/api/products',
              { limit: 8, sort: 'newest' },
              { signal: controller.signal }
            );
            if (active && Array.isArray(fallbackRes?.products)) {
              setFallbackLots(fallbackRes.products);
            }
          } catch {
            // Keep empty fallback quietly if secondary call fails
          }
        }
      } catch (err) {
        if (err?.name === 'AbortError' || !active) return;
        setError(err?.message || 'Không thể tải dữ liệu sàn đấu giá.');
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    fetchHome();
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  const heroQueue = useMemo(() => {
    const seen = new Set();
    const merged = [];
    const sources = [
      ...homeData.endingSoon,
      ...homeData.mostBids,
      ...homeData.highestPrice,
      ...fallbackLots,
    ];
    for (const item of sources) {
      if (!item?.id) continue;
      const key = String(item.id);
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
      if (merged.length >= 5) break;
    }
    return merged;
  }, [homeData, fallbackLots]);

  const featuredLot = heroQueue[0] || null;
  const upcomingRail = heroQueue.slice(1, 5);

  const hasLiveSections =
    homeData.endingSoon.length > 0 ||
    homeData.mostBids.length > 0 ||
    homeData.highestPrice.length > 0;

  const displayEndingSoon = hasLiveSections
    ? homeData.endingSoon
    : fallbackLots.slice(0, 5);

  const handleEmptyHeroSearch = (event) => {
    event.preventDefault();
    const trimmed = heroQuery.trim();
    navigate(trimmed ? `/products?q=${encodeURIComponent(trimmed)}` : '/products');
  };

  return (
    <div className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 lg:px-8">
      {error && (
        <div
          role="alert"
          className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#B91C1C]"
        >
          {error}
        </div>
      )}

      {/* Signature Hero: Live Lot on the Block */}
      <section aria-label="Phiên đấu giá nổi bật" className="pb-10">
        {loading ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white lg:col-span-8">
              <div className="grid grid-cols-1 md:grid-cols-12">
                <div className="aspect-[4/3] animate-pulse bg-slate-100 md:col-span-7 md:aspect-auto md:min-h-[360px]" />
                <div className="flex flex-col gap-4 p-6 md:col-span-5">
                  <div className="h-5 w-28 animate-pulse rounded bg-slate-100" />
                  <div className="h-7 w-full animate-pulse rounded bg-slate-200/80" />
                  <div className="h-24 w-full animate-pulse rounded bg-slate-100" />
                  <div className="mt-auto h-10 w-full animate-pulse rounded bg-slate-200" />
                </div>
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-4">
              <div className="h-5 w-36 animate-pulse rounded bg-slate-200/80" />
              <div className="mt-4 space-y-3">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div key={idx} className="h-16 animate-pulse rounded bg-slate-100" />
                ))}
              </div>
            </div>
          </div>
        ) : featuredLot ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Primary Live Lot Sheet */}
            <article className="overflow-hidden rounded-lg border border-slate-200 bg-white lg:col-span-8">
              <div className="grid h-full grid-cols-1 md:grid-cols-12">
                <Link
                  to={`/products/${featuredLot.id}`}
                  className="group relative block aspect-[4/3] overflow-hidden bg-slate-100 md:col-span-7 md:aspect-auto md:min-h-[380px]"
                >
                  <img
                    src={resolveImageUrl(featuredLot.thumbnail || featuredLot.images?.[0])}
                    alt={featuredLot.title}
                    className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.02]"
                  />
                  <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded bg-[#12161F]/90 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                      Đang lên sàn
                    </span>
                    {featuredLot.isNew && (
                      <span className="inline-flex items-center rounded bg-[#B45309] px-2 py-1 text-xs font-medium text-white">
                        Mới đăng
                      </span>
                    )}
                  </div>
                </Link>

                <div className="flex flex-col justify-between border-t border-slate-200 p-5 sm:p-6 md:col-span-5 md:border-l md:border-t-0">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {featuredLot.categoryPath?.length > 0 ? (
                        <Link
                          to={`/products/category/${
                            featuredLot.categoryPath[featuredLot.categoryPath.length - 1].id
                          }`}
                          className="inline-flex items-center rounded border border-slate-200 bg-[#F8F9FA] px-2.5 py-1 text-xs font-medium text-[#475569] transition-colors hover:border-slate-300 hover:text-[#1D4ED8]"
                        >
                          {featuredLot.categoryPath[featuredLot.categoryPath.length - 1].name}
                        </Link>
                      ) : (
                        <span className="inline-flex items-center rounded border border-slate-200 bg-[#F8F9FA] px-2.5 py-1 text-xs font-medium text-[#475569]">
                          Phiên tiêu điểm
                        </span>
                      )}

                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#475569] tabular-nums">
                        <Gavel className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                        {Number(featuredLot.bidCount || 0)} lượt ra giá
                      </span>
                    </div>

                    <h1 className="mt-3 line-clamp-2 text-xl font-bold leading-snug text-[#12161F] sm:text-2xl">
                      <Link
                        to={`/products/${featuredLot.id}`}
                        className="transition-colors hover:text-[#1D4ED8]"
                      >
                        {featuredLot.title}
                      </Link>
                    </h1>

                    {featuredLot.summary && (
                      <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-[#475569]">
                        {featuredLot.summary}
                      </p>
                    )}

                    <div className="mt-4 border-t border-slate-200 pt-4">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-medium text-[#64748B]">Giá hiện tại</span>
                        {featuredLot.buyNowPrice && (
                          <span className="text-xs text-[#475569] tabular-nums">
                            Mua ngay{' '}
                            <strong className="font-semibold text-[#1D4ED8]">
                              {formatCurrency(featuredLot.buyNowPrice)}
                            </strong>
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-2xl font-bold tracking-tight text-[#12161F] tabular-nums sm:text-3xl">
                        {formatCurrency(featuredLot.currentPrice ?? featuredLot.startPrice)}
                      </p>
                    </div>

                    <div className="mt-4">
                      <CountdownTimer endDate={featuredLot.endDate} variant="panel" />
                    </div>
                  </div>

                  <div className="mt-5 flex flex-col gap-2.5">
                    <Link
                      to={`/products/${featuredLot.id}`}
                      className="inline-flex h-10 items-center justify-center rounded-md bg-[#1D4ED8] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF]"
                    >
                      Xem phiên & Đặt giá
                    </Link>
                    <Link
                      to="/products"
                      className="inline-flex h-10 items-center justify-center rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-[#12161F] transition-colors hover:border-slate-400 hover:bg-slate-50"
                    >
                      Khám phá toàn bộ sàn
                    </Link>
                  </div>
                </div>
              </div>
            </article>

            {/* Right Hairline Rail: Next 4 Lots + Category Quick Jumps */}
            <aside className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white lg:col-span-4">
              <div className="p-5">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <h2 className="text-sm font-bold text-[#12161F]">
                    Phiên kế tiếp trên sàn
                  </h2>
                  <Link
                    to="/products?sort=endingSoon"
                    className="text-xs font-medium text-[#1D4ED8] hover:text-[#1E40AF]"
                  >
                    Tất cả phiên
                  </Link>
                </div>

                {upcomingRail.length > 0 ? (
                  <ul className="divide-y divide-slate-200">
                    {upcomingRail.map((lot) => (
                      <li key={lot.id}>
                        <Link
                          to={`/products/${lot.id}`}
                          className="group flex items-center gap-3 py-3 transition-colors hover:bg-[#F8F9FA] -mx-2 rounded-md px-2"
                        >
                          <img
                            src={resolveImageUrl(lot.thumbnail || lot.images?.[0])}
                            alt={lot.title}
                            loading="lazy"
                            className="h-14 w-16 shrink-0 rounded border border-slate-200 bg-slate-100 object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-[#12161F] group-hover:text-[#1D4ED8]">
                              {lot.title}
                            </p>
                            <div className="mt-1 flex items-center justify-between gap-2 text-xs">
                              <span className="font-bold text-[#12161F] tabular-nums">
                                {formatCurrency(lot.currentPrice ?? lot.startPrice)}
                              </span>
                              <span className="text-[#64748B] tabular-nums">
                                {Number(lot.bidCount || 0)} lượt
                              </span>
                            </div>
                            <div className="mt-1">
                              <CountdownTimer endDate={lot.endDate} variant="inline" />
                            </div>
                          </div>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="py-6 text-sm text-[#64748B]">
                    Khám phá thêm các sản phẩm mới đăng trong danh mục bên dưới.
                  </p>
                )}
              </div>

              {categories.length > 0 && (
                <div className="border-t border-slate-200 bg-[#F8F9FA] p-5">
                  <p className="text-xs font-semibold text-[#475569]">
                    Truy cập nhanh danh mục
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {categories.slice(0, 6).map((cat) => (
                      <Link
                        key={cat.id}
                        to={`/products/category/${cat.id}`}
                        className="inline-flex items-center rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-[#12161F] transition-colors hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
                      >
                        {cat.name}
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </aside>
          </div>
        ) : (
          /* Clean Architectural Intro when zero products exist in DB */
          <div className="rounded-lg border border-slate-200 bg-white px-6 py-10 sm:px-10 sm:py-12">
            <div className="max-w-2xl">
              <h1 className="text-2xl font-bold tracking-tight text-[#12161F] sm:text-4xl">
                Sàn đấu giá trực tuyến minh bạch cho mọi bộ sưu tập
              </h1>
              <p className="mt-3 text-base leading-relaxed text-[#475569]">
                Theo dõi phiên trực tiếp theo từng bước giá, đấu giá tự động thông minh và hoàn tất giao dịch an toàn giữa người mua với người bán.
              </p>

              <form onSubmit={handleEmptyHeroSearch} className="mt-6 flex flex-col gap-2.5 sm:flex-row">
                <div className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={heroQuery}
                    onChange={(e) => setHeroQuery(e.target.value)}
                    placeholder="Tìm tên sản phẩm, thương hiệu hoặc danh mục..."
                    aria-label="Tìm kiếm sản phẩm"
                    className="h-11 w-full rounded-md border border-slate-300 bg-[#F8F9FA] pl-10 pr-4 text-sm text-[#12161F] placeholder:text-[#64748B] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex h-11 items-center justify-center rounded-md bg-[#12161F] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#1E293B]"
                >
                  Tìm trên sàn
                </button>
              </form>

              {categories.length > 0 && (
                <div className="mt-6 flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-[#64748B]">Danh mục:</span>
                  {categories.map((cat) => (
                    <Link
                      key={cat.id}
                      to={`/products/category/${cat.id}`}
                      className="inline-flex items-center rounded-md border border-slate-200 bg-[#F8F9FA] px-3 py-1 text-xs font-medium text-[#12161F] transition-colors hover:border-[#1D4ED8] hover:bg-white hover:text-[#1D4ED8]"
                    >
                      {cat.name}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* 2-Level Category Quick Navigation Bar */}
      {categories.length > 0 && (
        <section
          aria-label="Danh mục nổi bật"
          className="mb-4 rounded-lg border border-slate-200 bg-white px-5 py-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <h2 className="text-sm font-bold text-[#12161F]">Danh mục sàn đấu giá</h2>
            <Link
              to="/products"
              className="text-xs font-medium text-[#1D4ED8] hover:text-[#1E40AF]"
            >
              Xem toàn bộ danh mục
            </Link>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {categories.slice(0, 8).map((parent) => (
              <div key={parent.id} className="min-w-0">
                <Link
                  to={`/products/category/${parent.id}`}
                  className="text-sm font-semibold text-[#12161F] transition-colors hover:text-[#1D4ED8]"
                >
                  {parent.name}
                </Link>
                {Array.isArray(parent.children) && parent.children.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
                    {parent.children.slice(0, 4).map((child) => (
                      <Link
                        key={child.id}
                        to={`/products/category/${child.id}`}
                        className="text-xs text-[#64748B] transition-colors hover:text-[#1D4ED8]"
                      >
                        {child.name}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Fallback notice when all live auctions expired but catalog has products */}
      {!loading && !hasLiveSections && fallbackLots.length > 0 && (
        <div className="mb-2 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-3 text-sm text-[#B45309]">
          <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Hiện chưa có phiên nào sắp đóng trong khung giờ kế tiếp. Dưới đây là các sản phẩm đang niêm yết mới nhất trên sàn.
          </span>
        </div>
      )}

      {/* Three Curated Top-5 Sections */}
      <CuratedSection
        id="ending-soon"
        icon={Clock}
        title="Top 5 sắp kết thúc"
        description="Những phiên đấu giá bước vào chặng nước rút, ưu tiên theo thời điểm đóng phiên gần nhất."
        viewAllTo="/products?sort=endingSoon"
        products={displayEndingSoon}
        loading={loading}
        emptyTitle="Chưa có phiên nào sắp kết thúc"
      />

      <CuratedSection
        id="most-bids"
        icon={Flame}
        title="Top 5 nhiều lượt ra giá"
        description="Các sản phẩm đang thu hút sự cạnh tranh sôi nổi nhất từ cộng đồng người mua."
        viewAllTo="/products?sort=endingSoon"
        products={homeData.mostBids}
        loading={loading}
        emptyTitle="Chưa có phiên đấu giá nổi bật"
      />

      <CuratedSection
        id="highest-price"
        icon={TrendingUp}
        title="Top 5 giá cao nhất"
        description="Những sản phẩm giá trị cao đang được trả giá tích cực trên sàn."
        viewAllTo="/products?sort=priceDesc"
        products={homeData.highestPrice}
        loading={loading}
        emptyTitle="Chưa có sản phẩm giá trị cao đang mở"
      />
    </div>
  );
}

export default HomePage;
