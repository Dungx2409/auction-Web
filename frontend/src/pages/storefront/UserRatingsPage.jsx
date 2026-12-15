import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  Calendar,
  ChevronRight,
  MessageSquareText,
  ThumbsDown,
  ThumbsUp,
  User,
} from 'lucide-react';
import { api } from '../../lib/api';
import { formatDate, formatDateShort } from '../../lib/format';
import { EmptyState } from '../../components/EmptyState';
import { Spinner } from '../../components/Spinner';

const ROLE_LABELS = {
  admin: 'Quản trị viên',
  seller: 'Người bán',
  bidder: 'Người mua',
};

export function UserRatingsPage() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function fetchRatings() {
      setLoading(true);
      setError('');
      try {
        const res = await api.get(`/api/users/${id}/ratings`, undefined, {
          signal: controller.signal,
        });
        if (!active) return;
        setData(res);
      } catch (err) {
        if (err?.name === 'AbortError' || !active) return;
        setError(err?.message || 'Không thể tải thông tin đánh giá người dùng.');
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    fetchRatings();
    return () => {
      active = false;
      controller.abort();
    };
  }, [id]);

  if (loading) {
    return <Spinner fullPage label="Đang tải hồ sơ uy tín..." />;
  }

  if (error || !data?.profileUser) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8">
        <EmptyState
          icon={AlertCircle}
          title="Không tìm thấy hồ sơ người dùng"
          description={error || 'Tài khoản này không tồn tại hoặc đã bị gỡ khỏi hệ thống.'}
          action={
            <Link
              to="/products"
              className="inline-flex h-9 items-center justify-center rounded-md bg-[#12161F] px-4 text-sm font-medium text-white hover:bg-[#1E293B]"
            >
              Quay lại sàn đấu giá
            </Link>
          }
        />
      </div>
    );
  }

  const { profileUser, ratings } = data;
  const summary = ratings?.summary || {
    plus: Number(profileUser.ratingPlus || 0),
    minus: Number(profileUser.ratingMinus || 0),
    total: Number(profileUser.ratingTotal || 0),
    percent: profileUser.ratingPercent ?? null,
  };
  const history = Array.isArray(ratings?.history) ? ratings.history : [];
  const positiveRatio =
    summary.total > 0 ? Math.round((summary.plus / summary.total) * 100) : 0;
  const roleLabel = ROLE_LABELS[profileUser.role] || 'Thành viên';

  return (
    <div className="mx-auto max-w-5xl px-4 pb-16 pt-6 sm:px-6 lg:px-8">
      {/* Breadcrumb */}
      <nav aria-label="Đường dẫn" className="mb-4 flex items-center gap-1.5 text-xs text-[#64748B]">
        <Link to="/" className="hover:text-[#1D4ED8]">
          Trang chủ
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
        <span className="font-medium text-[#12161F]">Điểm uy tín thành viên</span>
      </nav>

      {/* Reputation Header Card */}
      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-[#12161F] text-white">
              <User className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-[#12161F] sm:text-2xl">
                  {profileUser.name}
                </h1>
                <span className="inline-flex items-center rounded border border-slate-200 bg-[#F8F9FA] px-2.5 py-0.5 text-xs font-semibold text-[#475569]">
                  {roleLabel}
                </span>
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-4 text-xs text-[#64748B]">
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  Tham gia từ {formatDateShort(profileUser.createdAt)}
                </span>
                <span className="tabular-nums">
                  Tổng lượt đánh giá: <strong className="text-[#12161F]">{summary.total}</strong>
                </span>
              </div>
            </div>
          </div>

          {/* Numeric Score Block */}
          <div className="flex items-center gap-6 border-t border-slate-200 pt-4 md:border-l md:border-t-0 md:pl-6 md:pt-0">
            <div>
              <p className="text-xs text-[#64748B]">Tỷ lệ tích cực</p>
              <p className="mt-0.5 text-3xl font-bold tracking-tight text-[#12161F] tabular-nums">
                {summary.percent !== null ? `${summary.percent}%` : '—'}
              </p>
            </div>

            <div className="flex gap-3">
              <div className="rounded-md border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-center">
                <div className="inline-flex items-center gap-1 text-base font-bold text-[#15803D] tabular-nums">
                  <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />+{summary.plus}
                </div>
                <p className="mt-0.5 text-[11px] text-[#15803D]">Tích cực</p>
              </div>
              <div className="rounded-md border border-red-200 bg-red-50/70 px-3 py-2 text-center">
                <div className="inline-flex items-center gap-1 text-base font-bold text-[#B91C1C] tabular-nums">
                  <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />-{summary.minus}
                </div>
                <p className="mt-0.5 text-[11px] text-[#B91C1C]">Tiêu cực</p>
              </div>
            </div>
          </div>
        </div>

        {/* Visual Ratio Bar */}
        <div className="mt-6 border-t border-slate-200 pt-4">
          <div className="flex items-center justify-between text-xs text-[#475569] tabular-nums">
            <span>Phân bố đánh giá ({summary.total} lượt)</span>
            {summary.total > 0 ? (
              <span>
                {positiveRatio}% tích cực · {100 - positiveRatio}% tiêu cực
              </span>
            ) : (
              <span>Chưa có đánh giá</span>
            )}
          </div>
          <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
            {summary.total > 0 && (
              <div className="flex h-full w-full">
                <div
                  className="bg-[#15803D]"
                  style={{ width: `${positiveRatio}%` }}
                />
                <div
                  className="bg-[#B91C1C]"
                  style={{ width: `${100 - positiveRatio}%` }}
                />
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Chronological Review List */}
      <section className="mt-8">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-[#12161F]">
            Lịch sử nhận xét từ đối tác giao dịch
          </h2>
          <span className="text-xs text-[#64748B] tabular-nums">
            {history.length} nhận xét
          </span>
        </div>

        <div className="mt-4">
          {history.length === 0 ? (
            <EmptyState
              icon={MessageSquareText}
              title="Chưa có đánh giá nào"
              description="Thành viên này chưa nhận được nhận xét nào từ các phiên giao dịch hoàn tất."
              action={
                <Link
                  to="/products"
                  className="inline-flex h-9 items-center justify-center rounded-md bg-[#12161F] px-4 text-sm font-medium text-white hover:bg-[#1E293B]"
                >
                  Khám phá phiên đấu giá
                </Link>
              }
            />
          ) : (
            <div className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white">
              {history.map((item) => {
                const isPositive = Number(item.score) > 0;
                return (
                  <article key={item.id} className="p-5">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex items-start gap-3">
                        <span
                          className={`mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-bold tabular-nums ${
                            isPositive
                              ? 'border-emerald-200 bg-emerald-50 text-[#15803D]'
                              : 'border-red-200 bg-red-50 text-[#B91C1C]'
                          }`}
                        >
                          {isPositive ? (
                            <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>{isPositive ? '+1' : '-1'}</span>
                        </span>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-sm">
                            {item.reviewer?.id ? (
                              <Link
                                to={`/users/${item.reviewer.id}/ratings`}
                                className="font-semibold text-[#12161F] hover:text-[#1D4ED8]"
                              >
                                {item.reviewer.name}
                              </Link>
                            ) : (
                              <span className="font-semibold text-[#12161F]">
                                Thành viên ẩn danh
                              </span>
                            )}
                            <span className="text-xs text-[#64748B]">đã đánh giá</span>
                          </div>

                          <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-[#334155]">
                            {item.comment || (isPositive ? 'Giao dịch tốt, hài lòng.' : 'Giao dịch chưa đạt kỳ vọng.')}
                          </p>

                          {item.product?.id && (
                            <p className="mt-2 text-xs text-[#64748B]">
                              Sản phẩm:{' '}
                              <Link
                                to={`/products/${item.product.id}`}
                                className="font-medium text-[#1D4ED8] hover:text-[#1E40AF]"
                              >
                                {item.product.title}
                              </Link>
                            </p>
                          )}
                        </div>
                      </div>

                      <span className="shrink-0 text-xs text-[#64748B] tabular-nums">
                        {formatDate(item.createdAt)}
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

export default UserRatingsPage;
