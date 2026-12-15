import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router-dom';
import {
  CheckCircle2,
  Gavel,
  Heart,
  ShieldCheck,
  Store,
  User,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { formatRating } from '../../lib/format';
import { useAuth } from '../../context/AuthContext';
import { Spinner } from '../../components/Spinner';

const ROLE_LABELS = {
  admin: 'Quản trị viên',
  seller: 'Người bán',
  bidder: 'Người đấu giá',
};

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function AccountLayout() {
  const { user, loading, refreshUser } = useAuth();
  const location = useLocation();

  const [showUpgradeBanner, setShowUpgradeBanner] = useState(false);
  const [dismissingBanner, setDismissingBanner] = useState(false);

  const roles = useMemo(() => {
    if (!user) return [];
    const list = Array.isArray(user.roles) ? user.roles : [];
    const set = new Set(list.map((r) => String(r).toLowerCase()));
    if (user.role) set.add(String(user.role).toLowerCase());
    return Array.from(set);
  }, [user]);

  const isSeller = roles.includes('seller');
  const isAdmin = roles.includes('admin');

  useEffect(() => {
    if (!user?.id) {
      setShowUpgradeBanner(false);
      return undefined;
    }

    let cancelled = false;
    api
      .get('/api/account/overview')
      .then((res) => {
        if (!cancelled && res?.showUpgradeSuccessNotification) {
          setShowUpgradeBanner(true);
          refreshUser();
        }
      })
      .catch(() => {
        // Non-blocking notification check
      });

    return () => {
      cancelled = true;
    };
  }, [user?.id, refreshUser]);

  if (loading) {
    return <Spinner fullPage label="Đang tải không gian tài khoản..." />;
  }

  if (!user) {
    const target = `${location.pathname}${location.search || ''}`;
    return <Navigate to={`/login?returnUrl=${encodeURIComponent(target)}`} replace />;
  }

  if (isAdmin) {
    return <Navigate to="/admin/account" replace />;
  }

  const handleDismissUpgradeBanner = async () => {
    if (dismissingBanner) return;
    setDismissingBanner(true);
    setShowUpgradeBanner(false);
    try {
      await api.post('/api/account/upgrade-notification/seen');
    } catch {
      // Already dismissed locally
    } finally {
      setDismissingBanner(false);
    }
  };

  const navItems = [
    { to: '/account/profile', label: 'Hồ sơ & Uy tín', icon: User },
    { to: '/account/security', label: 'Bảo mật', icon: ShieldCheck },
    {
      to: '/account/watchlist',
      label: 'Danh sách yêu thích',
      icon: Heart,
      badge: Array.isArray(user.watchlistIds) ? user.watchlistIds.length : 0,
    },
    { to: '/account/bidding', label: 'Đấu giá & Đơn thắng', icon: Gavel },
    ...(isSeller ? [{ to: '/account/seller', label: 'Kênh người bán', icon: Store }] : []),
  ];

  const rating = formatRating(user.ratingPlus, user.ratingMinus);
  const roleLabel = ROLE_LABELS[String(user.role || 'bidder').toLowerCase()] || 'Thành viên';

  return (
    <div className="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-8">
      {showUpgradeBanner && (
        <div
          role="status"
          className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50/80 px-4 py-3.5 text-sm text-[#14532D]"
        >
          <div className="flex items-start gap-2.5 sm:items-center">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#15803D] sm:mt-0" aria-hidden="true" />
            <div>
              <p className="font-semibold text-[#14532D]">
                Chúc mừng! Tài khoản của bạn đã được nâng cấp lên Người bán.
              </p>
              <p className="mt-0.5 text-xs text-[#166534]">
                Bạn có thể đăng sản phẩm đấu giá và quản lý giao dịch ngay tại Kênh người bán.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to="/account/seller"
              onClick={handleDismissUpgradeBanner}
              className="inline-flex h-8 items-center rounded-md bg-[#15803D] px-3 text-xs font-medium text-white transition-colors hover:bg-[#166534]"
            >
              Mở kênh người bán
            </Link>
            <button
              type="button"
              onClick={handleDismissUpgradeBanner}
              aria-label="Đóng thông báo nâng cấp"
              className="rounded-md p-1.5 text-[#15803D] transition-colors hover:bg-emerald-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-6 md:flex-row md:items-start lg:gap-8">
        {/* Left Navigation Rail */}
        <aside className="w-full shrink-0 md:sticky md:top-24 md:w-60">
          {/* Compact identity block */}
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#12161F] text-sm font-bold text-white">
                {getInitials(user.name)}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[#12161F]">{user.name}</p>
                <p className="truncate text-xs text-[#64748B]">{user.email}</p>
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
              <span className="inline-flex items-center rounded border border-slate-200 bg-[#F8F9FA] px-2 py-0.5 font-medium text-[#12161F]">
                {roleLabel}
              </span>
              <span className="font-medium text-[#475569] tabular-nums">
                {rating.total > 0 ? `${rating.percent}% uy tín` : 'Thành viên mới'}
              </span>
            </div>
          </div>

          {/* Nav Links */}
          <nav
            aria-label="Điều hướng tài khoản"
            className="mt-3 overflow-x-auto rounded-lg border border-slate-200 bg-white p-1.5"
          >
            <ul className="flex flex-row gap-1 md:flex-col">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.to} className="shrink-0">
                    <NavLink
                      to={item.to}
                      className={({ isActive }) =>
                        `flex items-center justify-between gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                          isActive
                            ? 'bg-[#12161F] text-white'
                            : 'text-[#475569] hover:bg-slate-100 hover:text-[#12161F]'
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <span className="flex items-center gap-2.5 whitespace-nowrap">
                            <Icon
                              className={`h-4 w-4 shrink-0 ${
                                isActive ? 'text-white' : 'text-[#64748B]'
                              }`}
                              aria-hidden="true"
                            />
                            <span>{item.label}</span>
                          </span>
                          {typeof item.badge === 'number' && item.badge > 0 && (
                            <span
                              className={`inline-flex min-w-[1.25rem] items-center justify-center rounded px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                                isActive
                                  ? 'bg-white/20 text-white'
                                  : 'bg-slate-100 text-[#475569]'
                              }`}
                            >
                              {item.badge}
                            </span>
                          )}
                        </>
                      )}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </nav>
        </aside>

        {/* Main Content Column */}
        <section className="min-w-0 flex-1">
          <Outlet />
        </section>
      </div>
    </div>
  );
}
