import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, Gavel, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { CountdownTimer } from './CountdownTimer';
import { formatCurrency, formatDateShort, resolveImageUrl } from '../lib/format';

export function ProductCard({ product, onWatchlistChange, className = '' }) {
  const { user, isWatching, toggleWatchlist } = useAuth();
  const [toggling, setToggling] = useState(false);

  if (!product) return null;

  const watched = user ? isWatching(product.id) : Boolean(product.isWatching);
  const imageSrc = resolveImageUrl(product.thumbnail || product.images?.[0]);
  const currentPrice = product.currentPrice ?? product.startPrice ?? 0;

  const categoryTrail = Array.isArray(product.categoryPath) ? product.categoryPath : [];
  const leafCategory = categoryTrail[categoryTrail.length - 1] || null;
  const categoryId = leafCategory?.id || product.categoryId;
  const categoryName = leafCategory?.name || product.categoryName || 'Danh mục';

  const isLeading =
    Boolean(user?.id) &&
    Boolean(product.highestBidder?.id) &&
    String(product.highestBidder.id) === String(user.id);

  const bidderDisplay = isLeading
    ? 'Bạn đang dẫn đầu'
    : product.highestBidder?.maskedName || product.highestBidder?.name || 'Chưa có lượt trả giá';

  const handleToggleWatch = async (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (toggling) return;
    setToggling(true);
    try {
      const result = await toggleWatchlist(product.id);
      if (result?.ok && typeof onWatchlistChange === 'function') {
        onWatchlistChange(product.id, result.isWatching);
      }
    } finally {
      setToggling(false);
    }
  };

  return (
    <article
      className={`group flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white transition-colors hover:border-slate-400 ${className}`}
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
        <Link to={`/products/${product.id}`} className="block h-full w-full">
          <img
            src={imageSrc}
            alt={product.title}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
          />
        </Link>

        {product.isNew && (
          <span className="pointer-events-none absolute left-2.5 top-2.5 inline-flex items-center rounded bg-[#B45309] px-2 py-0.5 text-xs font-medium text-white">
            Mới đăng
          </span>
        )}

        <button
          type="button"
          onClick={handleToggleWatch}
          disabled={toggling}
          aria-label={watched ? 'Bỏ khỏi danh sách yêu thích' : 'Lưu vào danh sách yêu thích'}
          aria-pressed={watched}
          className={`absolute right-2.5 top-2.5 inline-flex h-8 w-8 items-center justify-center rounded-md border transition-colors ${
            watched
              ? 'border-red-200 bg-white text-[#B91C1C]'
              : 'border-slate-200/90 bg-white/95 text-slate-600 hover:border-slate-400 hover:text-[#12161F]'
          }`}
        >
          <Heart className={`h-4 w-4 ${watched ? 'fill-current' : ''}`} aria-hidden="true" />
        </button>
      </div>

      <div className="flex flex-1 flex-col p-4">
        {categoryId ? (
          <Link
            to={`/products/category/${categoryId}`}
            className="w-fit text-xs font-medium text-[#64748B] transition-colors hover:text-[#1D4ED8]"
          >
            {categoryName}
          </Link>
        ) : (
          <span className="text-xs font-medium text-[#64748B]">{categoryName}</span>
        )}

        <h3 className="mt-1.5 line-clamp-2 min-h-[2.6rem] text-[15px] font-semibold leading-snug text-[#12161F]">
          <Link
            to={`/products/${product.id}`}
            className="transition-colors hover:text-[#1D4ED8]"
          >
            {product.title}
          </Link>
        </h3>

        <div className="mt-3 border-t border-slate-100 pt-3">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs text-[#64748B]">Giá hiện tại</span>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#475569] tabular-nums">
              <Gavel className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              {Number(product.bidCount || 0)} lượt
            </span>
          </div>

          <p className="mt-0.5 text-lg font-bold tracking-tight text-[#12161F] tabular-nums">
            {formatCurrency(currentPrice)}
          </p>

          {product.buyNowPrice ? (
            <p className="mt-0.5 text-xs text-[#475569] tabular-nums">
              Mua ngay:{' '}
              <span className="font-semibold text-[#1D4ED8]">
                {formatCurrency(product.buyNowPrice)}
              </span>
            </p>
          ) : (
            <p className="mt-0.5 text-xs text-transparent select-none" aria-hidden="true">
              —
            </p>
          )}
        </div>

        <div className="mt-2.5 flex items-center gap-1.5 text-xs">
          <User
            className={`h-3.5 w-3.5 shrink-0 ${
              isLeading ? 'text-[#15803D]' : 'text-slate-400'
            }`}
            aria-hidden="true"
          />
          <span
            className={`truncate ${
              isLeading ? 'font-semibold text-[#15803D]' : 'text-[#475569]'
            }`}
            title={bidderDisplay}
          >
            {bidderDisplay}
          </span>
        </div>

        <div className="mt-auto pt-3">
          <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
            <CountdownTimer endDate={product.endDate} variant="inline" />
            <span className="shrink-0 text-xs text-[#64748B] tabular-nums">
              {formatDateShort(product.startDate)}
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}

export default ProductCard;
