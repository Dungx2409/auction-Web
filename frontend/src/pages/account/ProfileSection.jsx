import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  Lock,
  Store,
  ThumbsDown,
  ThumbsUp,
  XCircle,
} from 'lucide-react';
import { api } from '../../lib/api';
import { formatDate, formatRating } from '../../lib/format';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Spinner } from '../../components/Spinner';

function toDateInputValue(val) {
  if (!val) return '';
  const str = String(val);
  const match = str.match(/^\d{4}-\d{2}-\d{2}/);
  if (match) return match[0];
  const parsed = new Date(val);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toISOString().slice(0, 10);
}

export default function ProfileSection() {
  const { user, setUser, refreshUser } = useAuth();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [ratings, setRatings] = useState({ summary: { plus: 0, minus: 0, total: 0, percent: null }, history: [] });
  const [upgradeRequest, setUpgradeRequest] = useState(null);

  // Profile form state
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Upgrade request state
  const [requestingUpgrade, setRequestingUpgrade] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/api/account/overview');
      const u = res.user || user;
      if (u) {
        setName(u.name || '');
        setEmail(u.email || '');
        setAddress(u.address || '');
        setDateOfBirth(toDateInputValue(u.dateOfBirth));
      }
      if (res.ratings) {
        setRatings(res.ratings);
      }
      setUpgradeRequest(res.upgradeRequest || null);
    } catch (err) {
      toast.error(err?.message || 'Không thể tải thông tin hồ sơ.');
    } finally {
      setLoading(false);
    }
  }, [user, toast]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const emailChanged = useMemo(() => {
    const original = String(user?.email || '').trim().toLowerCase();
    const next = String(email || '').trim().toLowerCase();
    return Boolean(next) && next !== original;
  }, [user?.email, email]);

  const isAlreadySellerOrAdmin = useMemo(() => {
    if (!user) return false;
    const role = String(user.role || '').toLowerCase();
    const roles = Array.isArray(user.roles) ? user.roles.map((r) => String(r).toLowerCase()) : [];
    return role === 'seller' || role === 'admin' || roles.includes('seller') || roles.includes('admin');
  }, [user]);

  const handleSaveProfile = async (event) => {
    event.preventDefault();
    setFormError('');

    const trimmedName = name.trim();
    const trimmedAddress = address.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (trimmedName.length < 2) {
      setFormError('Họ và tên phải có ít nhất 2 ký tự.');
      return;
    }
    if (trimmedAddress.length < 4) {
      setFormError('Vui lòng nhập địa chỉ hợp lệ (ít nhất 4 ký tự).');
      return;
    }
    if (emailChanged && !currentPassword) {
      setFormError('Vui lòng nhập mật khẩu hiện tại để xác nhận thay đổi email.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: trimmedName,
        email: trimmedEmail,
        address: trimmedAddress,
        dateOfBirth: dateOfBirth || null,
      };
      if (emailChanged) {
        payload.currentPassword = currentPassword;
      }

      const res = await api.patch('/api/account/profile', payload);
      if (res.user) {
        setUser(res.user);
      }
      await refreshUser();
      setCurrentPassword('');
      toast.success('Đã cập nhật hồ sơ');
    } catch (err) {
      setFormError(err?.message || 'Không thể lưu thay đổi hồ sơ.');
    } finally {
      setSaving(false);
    }
  };

  const handleRequestUpgrade = async () => {
    if (requestingUpgrade) return;
    setRequestingUpgrade(true);
    try {
      const res = await api.post('/api/account/upgrade-request');
      setUpgradeRequest(res.upgradeRequest || null);
      toast.success(
        res?.message || 'Đã gửi yêu cầu nâng cấp người bán. Vui lòng chờ quản trị viên phê duyệt.'
      );
    } catch (err) {
      toast.error(err?.message || 'Không thể gửi yêu cầu nâng cấp.');
    } finally {
      setRequestingUpgrade(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[320px] items-center justify-center rounded-lg border border-slate-200 bg-white">
        <Spinner label="Đang tải hồ sơ cá nhân..." />
      </div>
    );
  }

  const ratingSummary = formatRating(
    ratings?.summary?.plus ?? user?.ratingPlus,
    ratings?.summary?.minus ?? user?.ratingMinus
  );
  const recentHistory = Array.isArray(ratings?.history) ? ratings.history.slice(0, 6) : [];
  const upgradeStatus = String(upgradeRequest?.status || '').toLowerCase();

  return (
    <div className="space-y-6">
      {/* Personal info form */}
      <div className="rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-6 py-4">
          <h1 className="font-display text-lg font-bold text-[#12161F]">Thông tin cá nhân</h1>
          <p className="mt-0.5 text-sm text-[#64748B]">
            Cập nhật họ tên, địa chỉ giao nhận và thông tin liên hệ hiển thị trên giao dịch của bạn.
          </p>
        </div>

        <form onSubmit={handleSaveProfile} className="space-y-4 p-6" noValidate>
          {formError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50/70 px-3.5 py-3 text-sm text-[#B91C1C]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="profile-name" className="block text-sm font-medium text-[#12161F]">
                Họ và tên
              </label>
              <input
                id="profile-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="profile-email" className="block text-sm font-medium text-[#12161F]">
                Địa chỉ email
              </label>
              <input
                id="profile-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
          </div>

          {emailChanged && (
            <div className="rounded-md border border-amber-200 bg-amber-50/70 p-4">
              <div className="flex items-start gap-2.5">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" aria-hidden="true" />
                <div className="flex-1">
                  <label
                    htmlFor="profile-current-password"
                    className="block text-sm font-semibold text-[#92400E]"
                  >
                    Xác nhận mật khẩu hiện tại để đổi email
                  </label>
                  <p className="mt-0.5 text-xs text-[#92400E]">
                    Để bảo vệ tài khoản, hệ thống yêu cầu nhập mật khẩu hiện tại khi bạn thay đổi
                    địa chỉ email đăng nhập.
                  </p>
                  <input
                    id="profile-current-password"
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Nhập mật khẩu hiện tại"
                    className="mt-2.5 h-9 w-full max-w-sm rounded-md border border-amber-300 bg-white px-3 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="profile-address" className="block text-sm font-medium text-[#12161F]">
                Địa chỉ liên hệ
              </label>
              <input
                id="profile-address"
                type="text"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Số nhà, đường, quận/huyện, tỉnh/thành phố"
                className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="profile-dob" className="block text-sm font-medium text-[#12161F]">
                Ngày sinh
              </label>
              <input
                id="profile-dob"
                type="date"
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end border-t border-slate-100 pt-4">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#12161F] px-5 text-sm font-medium text-white transition-colors hover:bg-[#1E293B] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{saving ? 'Đang lưu...' : 'Lưu thay đổi'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Reputation & Reviews */}
      <div className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#12161F]">
              Điểm uy tín & Đánh giá nhận được
            </h2>
            <p className="mt-0.5 text-sm text-[#64748B]">
              Tổng hợp phản hồi từ các đối tác giao dịch trên AtelierBid.
            </p>
          </div>
          {user?.id && (
            <Link
              to={`/users/${user.id}/ratings`}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] transition-colors hover:border-slate-300 hover:bg-slate-50"
            >
              <span>Xem trang uy tín công khai</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
        </div>

        {/* Unified 3-column metric strip */}
        <div className="grid grid-cols-3 divide-x divide-slate-200 border-b border-slate-200 bg-[#F8F9FA]">
          <div className="px-5 py-4">
            <p className="text-xs font-medium text-[#64748B]">Tỷ lệ uy tín</p>
            <p className="mt-1 flex items-center gap-1.5 text-2xl font-bold text-[#12161F] tabular-nums">
              <Award className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
              <span>{ratingSummary.percent !== null ? `${ratingSummary.percent}%` : '—'}</span>
            </p>
          </div>
          <div className="px-5 py-4">
            <p className="text-xs font-medium text-[#64748B]">Đánh giá tích cực</p>
            <p className="mt-1 flex items-center gap-1.5 text-2xl font-bold text-[#15803D] tabular-nums">
              <ThumbsUp className="h-4 w-4" aria-hidden="true" />
              <span>+{ratingSummary.plus}</span>
            </p>
          </div>
          <div className="px-5 py-4">
            <p className="text-xs font-medium text-[#64748B]">Đánh giá tiêu cực</p>
            <p className="mt-1 flex items-center gap-1.5 text-2xl font-bold text-[#B91C1C] tabular-nums">
              <ThumbsDown className="h-4 w-4" aria-hidden="true" />
              <span>-{ratingSummary.minus}</span>
            </p>
          </div>
        </div>

        <div className="p-6">
          {recentHistory.length === 0 ? (
            <p className="py-4 text-center text-sm text-[#64748B]">
              Bạn chưa nhận được đánh giá giao dịch nào. Hoàn tất các phiên thắng đấu giá để xây dựng
              điểm uy tín.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {recentHistory.map((item) => {
                const isPositive = Number(item.score) >= 0;
                return (
                  <li key={item.id} className="py-3.5 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-semibold tabular-nums ${
                            isPositive
                              ? 'border-emerald-200 bg-emerald-50 text-[#15803D]'
                              : 'border-red-200 bg-red-50 text-[#B91C1C]'
                          }`}
                        >
                          {isPositive ? (
                            <ThumbsUp className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <ThumbsDown className="h-3 w-3" aria-hidden="true" />
                          )}
                          {isPositive ? '+1' : '-1'}
                        </span>
                        <span className="text-sm font-semibold text-[#12161F]">
                          {item.reviewer?.name || 'Thành viên'}
                        </span>
                      </div>
                      <span className="text-xs text-[#64748B] tabular-nums">
                        {formatDate(item.createdAt)}
                      </span>
                    </div>

                    {item.product && (
                      <Link
                        to={`/products/${item.product.id}`}
                        className="mt-1 inline-block text-xs font-medium text-[#1D4ED8] hover:underline"
                      >
                        Sản phẩm: {item.product.title}
                      </Link>
                    )}

                    {item.comment && (
                      <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">
                        {item.comment}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Seller upgrade request card for bidders */}
      {!isAlreadySellerOrAdmin && (
        <div className="rounded-lg border border-slate-200 bg-white">
          <div className="flex items-start gap-3 border-b border-slate-200 px-6 py-4">
            <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-[#F8F9FA] text-[#1D4ED8]">
              <Store className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-display text-lg font-bold text-[#12161F]">
                Nâng cấp tài khoản Người bán (7 ngày)
              </h2>
              <p className="mt-0.5 text-sm text-[#64748B]">
                Đăng sản phẩm đấu giá công khai, quản lý người mua và theo dõi doanh thu trong 7
                ngày trải nghiệm khi được quản trị viên phê duyệt.
              </p>
            </div>
          </div>

          <div className="p-6">
            {upgradeStatus === 'pending' ? (
              <div className="flex flex-wrap items-start justify-between gap-4 rounded-md border border-amber-200 bg-amber-50/70 px-4 py-3.5">
                <div className="flex items-start gap-2.5">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" aria-hidden="true" />
                  <div className="text-sm">
                    <p className="font-semibold text-[#92400E]">
                      Yêu cầu nâng cấp đang chờ quản trị viên duyệt
                    </p>
                    {upgradeRequest?.requestDate && (
                      <p className="mt-0.5 text-xs text-[#92400E] tabular-nums">
                        Thời gian gửi: {formatDate(upgradeRequest.requestDate)}
                      </p>
                    )}
                  </div>
                </div>
                <span className="inline-flex items-center rounded border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-[#B45309]">
                  Đang chờ duyệt
                </span>
              </div>
            ) : upgradeStatus === 'approved' ? (
              <div className="flex items-start gap-2.5 rounded-md border border-emerald-200 bg-emerald-50/70 px-4 py-3.5 text-sm text-[#14532D]">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D]" aria-hidden="true" />
                <div>
                  <p className="font-semibold">Yêu cầu của bạn đã được phê duyệt.</p>
                  {upgradeRequest?.adminNote && (
                    <p className="mt-0.5 text-xs text-[#166534]">
                      Ghi chú: {upgradeRequest.adminNote}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {upgradeStatus === 'rejected' && (
                  <div className="flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50/70 px-4 py-3.5 text-sm text-[#B91C1C]">
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <div>
                      <p className="font-semibold">Yêu cầu trước đó chưa được phê duyệt</p>
                      {upgradeRequest?.adminNote && (
                        <p className="mt-0.5 text-xs text-[#991B1B]">
                          Lý do từ quản trị viên: {upgradeRequest.adminNote}
                        </p>
                      )}
                      {upgradeRequest?.requestDate && (
                        <p className="mt-1 text-xs text-[#991B1B]/80 tabular-nums">
                          Ngày gửi: {formatDate(upgradeRequest.requestDate)}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-4">
                  <p className="max-w-xl text-sm text-[#475569]">
                    Gửi đề nghị nâng cấp tài khoản để mở quyền đăng bán sản phẩm đấu giá trên toàn
                    hệ thống.
                  </p>
                  <button
                    type="button"
                    onClick={handleRequestUpgrade}
                    disabled={requestingUpgrade}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#1D4ED8] px-4 text-sm font-medium text-white transition-colors hover:bg-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {requestingUpgrade && (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    )}
                    <span>
                      {requestingUpgrade ? 'Đang gửi yêu cầu...' : 'Gửi yêu cầu nâng cấp Seller'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
