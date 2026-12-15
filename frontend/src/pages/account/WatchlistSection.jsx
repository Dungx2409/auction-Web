import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart } from 'lucide-react';
import { api } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { ProductCard } from '../../components/ProductCard';
import { EmptyState } from '../../components/EmptyState';
import { ProductCardSkeleton } from '../../components/Spinner';

export default function WatchlistSection() {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadWatchlist = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/api/account/watchlist');
      setItems(Array.isArray(res.items) ? res.items : []);
    } catch (err) {
      toast.error(err?.message || 'Không thể tải danh sách yêu thích.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadWatchlist();
  }, [loadWatchlist]);

  const handleWatchlistChange = (productId, watching) => {
    if (!watching) {
      setItems((prev) => prev.filter((item) => String(item.id) !== String(productId)));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-6 py-4">
        <div>
          <h1 className="font-display text-lg font-bold text-[#12161F]">Danh sách yêu thích</h1>
          <p className="mt-0.5 text-sm text-[#64748B]">
            Theo dõi nhanh các phiên đấu giá bạn quan tâm trước khi đóng phiên.
          </p>
        </div>
        <span className="inline-flex items-center rounded border border-slate-200 bg-[#F8F9FA] px-2.5 py-1 text-xs font-semibold text-[#12161F] tabular-nums">
          {items.length} sản phẩm
        </span>
      </div>

      {loading ? (
        <ProductCardSkeleton count={3} className="lg:grid-cols-3" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Heart}
          title="Chưa có sản phẩm yêu thích nào"
          description="Nhấn biểu tượng trái tim trên bất kỳ phiên đấu giá nào để lưu lại và theo dõi biến động giá."
          action={
            <Link
              to="/products"
              className="inline-flex h-9 items-center rounded-md bg-[#12161F] px-4 text-sm font-medium text-white transition-colors hover:bg-[#1E293B]"
            >
              Khám phá phiên đấu giá
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              onWatchlistChange={handleWatchlistChange}
            />
          ))}
        </div>
      )}
    </div>
  );
}
