import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Gavel, PackageCheck, Trophy } from 'lucide-react';
import { api } from '../../lib/api';
import { formatCurrency, formatDate, ORDER_STATUS_META, resolveImageUrl } from '../../lib/format';
import { useToast } from '../../context/ToastContext';
import { CountdownTimer } from '../../components/CountdownTimer';
import { EmptyState } from '../../components/EmptyState';
import { Spinner } from '../../components/Spinner';

export default function BiddingWinsSection() {
  const toast = useToast();

  const [tab, setTab] = useState('active');
  const [activeBids, setActiveBids] = useState([]);
  const [wins, setWins] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/api/account/bidding');
      setActiveBids(Array.isArray(res.activeBids) ? res.activeBids : []);
      setWins(Array.isArray(res.wins) ? res.wins : []);
    } catch (err) {
      toast.error(err?.message || 'Không thể tải danh sách đấu giá của bạn.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  return (
    <div className="space-y-5">
      {/* Header & Tabs */}
      <div className="rounded-lg border border-slate-200 bg-white">
        <div className="px-6 pt-5 pb-4">
          <h1 className="font-display text-lg font-bold text-[#12161F]">Đấu giá & Đơn thắng</h1>
          <p className="mt-0.5 text-sm text-[#64748B]">
            Theo dõi trạng thái dẫn giá ở các phiên đang mở và hoàn tất đơn hàng cho các phiên đã thắng.
          </p>
        </div>

        <div className="flex gap-6 border-t border-slate-200 px-6" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'active'}
            onClick={() => setTab('active')}
            className={`relative -mb-px inline-flex items-center gap-2 border-b-2 py-3.5 text-sm font-medium transition-colors ${
              tab === 'active'
                ? 'border-[#1D4ED8] text-[#1D4ED8]'
                : 'border-transparent text-[#475569] hover:text-[#12161F]'
            }`}
          >
            <Gavel className="h-4 w-4" aria-hidden="true" />
            <span>Đang đấu giá</span>
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-[#12161F] tabular-nums">
              {activeBids.length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'wins'}
            onClick={() => setTab('wins')}
            className={`relative -mb-px inline-flex items-center gap-2 border-b-2 py-3.5 text-sm font-medium transition-colors ${
              tab === 'wins'
                ? 'border-[#1D4ED8] text-[#1D4ED8]'
                : 'border-transparent text-[#475569] hover:text-[#12161F]'
            }`}
          >
            <Trophy className="h-4 w-4" aria-hidden="true" />
            <span>Đã thắng</span>
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-[#12161F] tabular-nums">
              {wins.length}
            </span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex min-h-[280px] items-center justify-center rounded-lg border border-slate-200 bg-white">
          <Spinner label="Đang tải danh sách phiên đấu giá..." />
        </div>
      ) : tab === 'active' ? (
        activeBids.length === 0 ? (
          <EmptyState
            icon={Gavel}
            title="Bạn chưa tham gia phiên đấu giá nào đang mở"
            description="Khi bạn đặt giá trên một sản phẩm, trạng thái dẫn đầu hoặc bị vượt giá sẽ hiển thị tại đây."
            action={
              <Link
                to="/products"
                className="inline-flex h-9 items-center rounded-md bg-[#12161F] px-4 text-sm font-medium text-white transition-colors hover:bg-[#1E293B]"
              >
                Xem các phiên đang mở
              </Link>
            }
          />
        ) : (
          <div className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white">
            {activeBids.map((item) => {
              const isLeading = item.bidStatus === 'leading' || Boolean(item.isWinning);
              const imgSrc = resolveImageUrl(item.thumbnail || item.images?.[0]);
              return (
                <div
                  key={item.id}
                  className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
                >
                  <div className="flex min-w-0 items-start gap-4">
                    <Link
                      to={`/products/${item.id}`}
                      className="h-20 w-24 shrink-0 overflow-hidden rounded-md border border-slate-200 bg-slate-100"
                    >
                      <img
                        src={imgSrc}
                        alt={item.title}
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    </Link>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-semibold ${
                            isLeading
                              ? 'border-emerald-200 bg-emerald-50 text-[#15803D]'
                              : 'border-red-200 bg-red-50 text-[#B91C1C]'
                          }`}
                        >
                          {isLeading ? 'Đang dẫn đầu' : 'Bị vượt giá'}
                        </span>
                        <CountdownTimer endDate={item.endDate} variant="inline" />
                      </div>

                      <h2 className="mt-1.5 line-clamp-2 text-sm font-semibold text-[#12161F] sm:text-base">
                        <Link
                          to={`/products/${item.id}`}
                          className="transition-colors hover:text-[#1D4ED8]"
                        >
                          {item.title}
                        </Link>
                      </h2>

                      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#475569] tabular-nums">
                        <span>
                          Giá của bạn:{' '}
                          <strong className="font-semibold text-[#12161F]">
                            {item.myBid != null ? formatCurrency(item.myBid) : '—'}
                          </strong>
                        </span>
                        <span>
                          Giá hiện tại:{' '}
                          <strong className="font-semibold text-[#1D4ED8]">
                            {formatCurrency(item.currentPrice)}
                          </strong>
                        </span>
                        <span>{Number(item.bidCount || 0)} lượt trả giá</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center sm:pl-4">
                    <Link
                      to={`/products/${item.id}`}
                      className={`inline-flex h-9 w-full items-center justify-center rounded-md px-4 text-sm font-medium transition-colors sm:w-auto ${
                        isLeading
                          ? 'border border-slate-300 bg-white text-[#12161F] hover:bg-slate-50'
                          : 'bg-[#1D4ED8] text-white hover:bg-[#1E40AF]'
                      }`}
                    >
                      {isLeading ? 'Xem phiên' : 'Đặt giá lại'}
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : wins.length === 0 ? (
        <EmptyState
          icon={Trophy}
          title="Chưa có phiên đấu giá thắng nào"
          description="Các sản phẩm bạn thắng cuộc sẽ xuất hiện tại đây để bạn xác nhận thanh toán, nhận hàng và đánh giá."
          action={
            <Link
              to="/products"
              className="inline-flex h-9 items-center rounded-md bg-[#12161F] px-4 text-sm font-medium text-white transition-colors hover:bg-[#1E293B]"
            >
              Khám phá sản phẩm
            </Link>
          }
        />
      ) : (
        <div className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white">
          {wins.map((item) => {
            const imgSrc = resolveImageUrl(item.thumbnail || item.images?.[0]);
            const orderStatus = item.order?.status || 'awaiting_payment_details';
            const statusMeta = ORDER_STATUS_META[orderStatus] || {
              shortLabel: orderStatus,
              badgeClass: 'bg-slate-100 text-[#475569] border-slate-200',
            };
            const finalPrice = item.order?.totalPrice ?? item.currentPrice;
            const hasRated = Boolean(item.order?.hasRated);

            return (
              <div
                key={item.id}
                className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
              >
                <div className="flex min-w-0 items-start gap-4">
                  <Link
                    to={`/products/${item.id}`}
                    className="h-20 w-24 shrink-0 overflow-hidden rounded-md border border-slate-200 bg-slate-100"
                  >
                    <img
                      src={imgSrc}
                      alt={item.title}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  </Link>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.shortLabel}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-medium ${
                          hasRated
                            ? 'border-emerald-200 bg-emerald-50 text-[#15803D]'
                            : 'border-slate-200 bg-[#F8F9FA] text-[#64748B]'
                        }`}
                      >
                        {hasRated && <CheckCircle2 className="h-3 w-3" aria-hidden="true" />}
                        {hasRated ? 'Đã đánh giá' : 'Chưa đánh giá'}
                      </span>
                    </div>

                    <h2 className="mt-1.5 line-clamp-2 text-sm font-semibold text-[#12161F] sm:text-base">
                      <Link
                        to={`/products/${item.id}`}
                        className="transition-colors hover:text-[#1D4ED8]"
                      >
                        {item.title}
                      </Link>
                    </h2>

                    <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#475569] tabular-nums">
                      <span>
                        Giá thắng:{' '}
                        <strong className="font-bold text-[#12161F]">
                          {formatCurrency(finalPrice)}
                        </strong>
                      </span>
                      {item.seller?.name && (
                        <span>
                          Người bán:{' '}
                          <strong className="font-medium text-[#12161F]">{item.seller.name}</strong>
                        </span>
                      )}
                      {item.order?.createdAt && (
                        <span>Chốt phiên: {formatDate(item.order.createdAt)}</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center sm:pl-4">
                  <Link
                    to={`/orders/product/${item.id}`}
                    className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-md bg-[#12161F] px-4 text-sm font-medium text-white transition-colors hover:bg-[#1E293B] sm:w-auto"
                  >
                    <PackageCheck className="h-4 w-4" aria-hidden="true" />
                    <span>Hoàn tất đơn hàng</span>
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
