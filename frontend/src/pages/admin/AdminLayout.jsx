import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Clock,
  ExternalLink,
  FolderTree,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Settings,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Spinner } from '../../components/Spinner';

const SECTION_META = [
  { prefix: '/admin/overview', title: 'Tổng quan sàn' },
  { prefix: '/admin/categories', title: 'Danh mục 2 cấp' },
  { prefix: '/admin/products', title: 'Kiểm duyệt sản phẩm' },
  { prefix: '/admin/users', title: 'Người dùng' },
  { prefix: '/admin/upgrades', title: 'Duyệt nâng cấp Seller' },
  { prefix: '/admin/settings', title: 'Cấu hình hệ thống' },
  { prefix: '/admin/account', title: 'Hồ sơ & Bảo mật' },
];

function AdminBrandMark() {
  return (
    <span
      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-700/80 bg-slate-800/90 text-white"
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none">
        <rect x="3" y="3" width="8" height="8" rx="1.5" fill="currentColor" />
        <rect x="13" y="3" width="8" height="8" rx="1.5" fill="#60A5FA" />
        <path
          d="M4 17.5H20M7 14.5H17"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AD';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function AdminLayout() {
  const { user, loading, settings, logout } = useAuth();
  const toast = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const [pendingUpgrades, setPendingUpgrades] = useState(0);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const isAdmin = useMemo(() => {
    if (!user) return false;
    const role = String(user.role || '').toLowerCase();
    const roles = Array.isArray(user.roles) ? user.roles.map((r) => String(r).toLowerCase()) : [];
    return role === 'admin' || roles.includes('admin');
  }, [user]);

  const refreshAdminBadges = useCallback(async () => {
    if (!isAdmin) return 0;
    try {
      const res = await api.get('/api/admin/overview');
      const count = Number(res?.stats?.pendingUpgrades ?? res?.upgradeRequestCounts?.pending ?? 0);
      setPendingUpgrades(Number.isFinite(count) ? count : 0);
      return count;
    } catch {
      return 0;
    }
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin) {
      refreshAdminBadges();
    }
  }, [isAdmin, refreshAdminBadges]);

  // Close mobile drawer on route change
  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname, location.search]);

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!mobileNavOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setMobileNavOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileNavOpen]);

  const outletContext = useMemo(
    () => ({ pendingUpgrades, refreshAdminBadges }),
    [pendingUpgrades, refreshAdminBadges]
  );

  if (loading) {
    return <Spinner fullPage label="Đang tải trung tâm quản trị..." />;
  }

  if (!user) {
    const target = `${location.pathname}${location.search || ''}`;
    return <Navigate to={`/login?returnUrl=${encodeURIComponent(target)}`} replace />;
  }

  if (!isAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F1F5F9] px-4 py-12 text-[#12161F]">
        <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-[#B91C1C]">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="mt-4 text-xs font-semibold text-[#B91C1C] tabular-nums">Lỗi 403</p>
          <h1 className="mt-1 font-display text-xl font-bold text-[#12161F]">
            Khu vực quản trị bị hạn chế
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#475569]">
            Tài khoản hiện tại không có quyền truy cập Trung tâm quản trị AtelierBid. Vui lòng quay
            lại trang mặt tiền sàn đấu giá hoặc đăng nhập bằng tài khoản quản trị viên.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <Link
              to="/"
              className="inline-flex h-10 items-center justify-center rounded-md bg-[#12161F] px-5 text-sm font-medium text-white transition-colors hover:bg-[#1E293B]"
            >
              Về sàn đấu giá
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    setMobileNavOpen(false);
    try {
      await logout();
      toast.info('Đã đăng xuất khỏi trung tâm quản trị.');
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  };

  const primaryNav = [
    { to: '/admin/overview', label: 'Tổng quan sàn', icon: LayoutDashboard },
    { to: '/admin/categories', label: 'Danh mục 2 cấp', icon: FolderTree },
    { to: '/admin/products', label: 'Kiểm duyệt sản phẩm', icon: Package },
    { to: '/admin/users', label: 'Người dùng', icon: Users },
    {
      to: '/admin/upgrades',
      label: 'Duyệt nâng cấp Seller',
      icon: UserCheck,
      badge: pendingUpgrades,
    },
    { to: '/admin/settings', label: 'Cấu hình hệ thống', icon: Settings },
  ];

  const activeSection =
    SECTION_META.find((item) => location.pathname.startsWith(item.prefix))?.title ||
    'Tổng quan sàn';

  const autoExtend = settings?.autoExtend || settings || {};
  const triggerMinutes = Number(autoExtend.triggerMinutes ?? 5);
  const extendMinutes = Number(autoExtend.extendMinutes ?? 5);

  const renderSidebarContent = (isMobile = false) => (
    <div className="flex h-full flex-col bg-[#12161F] text-slate-300">
      {/* Brand header */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-slate-800/90 px-4">
        <Link
          to="/admin/overview"
          className="inline-flex min-w-0 items-center gap-2.5 transition-opacity hover:opacity-90"
        >
          <AdminBrandMark />
          <span className="truncate font-display text-base font-bold tracking-tight text-white">
            AtelierBid
          </span>
          <span className="shrink-0 rounded border border-slate-700 bg-slate-800/80 px-1.5 py-0.5 text-xs font-medium text-slate-200">
            Admin
          </span>
        </Link>
        {isMobile && (
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Đóng thanh điều hướng"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav
        aria-label="Điều hướng quản trị"
        className="flex-1 overflow-y-auto px-3 py-4"
      >
        <p className="px-2.5 pb-2 text-xs font-medium text-slate-500">Vận hành sàn</p>
        <ul className="space-y-1">
          {primaryNav.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  className={({ isActive }) =>
                    `group relative flex items-center justify-between gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-slate-800/95 text-white'
                        : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <span
                          aria-hidden="true"
                          className="absolute inset-y-1.5 left-0 w-0.5 rounded-r bg-[#60A5FA]"
                        />
                      )}
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            isActive ? 'text-[#60A5FA]' : 'text-slate-400 group-hover:text-slate-200'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {typeof item.badge === 'number' && item.badge > 0 && (
                        <span className="inline-flex min-w-[1.35rem] shrink-0 items-center justify-center rounded bg-amber-500/20 px-1.5 py-0.5 text-xs font-semibold text-amber-300 ring-1 ring-inset ring-amber-400/30 tabular-nums">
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

        {/* Secondary section */}
        <div className="mt-6 border-t border-slate-800/90 pt-4">
          <p className="px-2.5 pb-2 text-xs font-medium text-slate-500">Hệ thống & Mặt tiền</p>
          <ul className="space-y-1">
            <li>
              <NavLink
                to="/admin/account"
                className={({ isActive }) =>
                  `group relative flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-slate-800/95 text-white'
                      : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-1.5 left-0 w-0.5 rounded-r bg-[#60A5FA]"
                      />
                    )}
                    <ShieldCheck
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? 'text-[#60A5FA]' : 'text-slate-400 group-hover:text-slate-200'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="truncate">Hồ sơ & Bảo mật</span>
                  </>
                )}
              </NavLink>
            </li>
            <li>
              <Link
                to="/"
                className="group flex items-center justify-between gap-2.5 rounded-md px-3 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-slate-800/60 hover:text-white"
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <ExternalLink
                    className="h-4 w-4 shrink-0 text-slate-400 group-hover:text-slate-200"
                    aria-hidden="true"
                  />
                  <span className="truncate">Xem mặt tiền sàn</span>
                </span>
              </Link>
            </li>
          </ul>
        </div>
      </nav>

      {/* Admin identity footer */}
      <div className="shrink-0 border-t border-slate-800/90 p-3">
        <div className="flex items-center gap-2.5 rounded-md bg-slate-900/70 px-2.5 py-2.5">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-slate-700 bg-slate-800 text-xs font-bold text-white">
            {getInitials(user.name)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-white">{user.name}</p>
            <p className="truncate text-xs text-slate-400">{user.email}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          className="mt-2 flex h-9 w-full items-center justify-center gap-2 rounded-md border border-slate-700/80 bg-transparent px-3 text-xs font-medium text-slate-300 transition-colors hover:border-red-500/40 hover:bg-red-950/40 hover:text-red-200 disabled:opacity-60"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{loggingOut ? 'Đang đăng xuất...' : 'Đăng xuất'}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F1F5F9] text-[#12161F]">
      {/* Desktop Fixed Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-slate-800 bg-[#12161F] text-slate-300 lg:flex lg:flex-col">
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Menu quản trị">
          <div
            className="fixed inset-0 bg-[#12161F]/60 backdrop-blur-[1px]"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full w-64 max-w-[82vw] flex-col shadow-xl">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Right Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Operational Topbar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Mở menu quản trị"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-[#12161F] hover:bg-slate-50 lg:hidden"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>

            <div className="flex min-w-0 items-center gap-2 text-sm">
              <Link
                to="/admin/overview"
                className="hidden text-[#64748B] transition-colors hover:text-[#12161F] sm:inline"
              >
                Trung tâm quản trị
              </Link>
              <span className="hidden text-slate-300 sm:inline" aria-hidden="true">
                /
              </span>
              <span className="truncate font-display text-sm font-bold text-[#12161F] sm:text-base">
                {activeSection}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
            <Link
              to="/admin/settings"
              title="Cấu hình tự động gia hạn toàn sàn"
              className="hidden items-center gap-1.5 rounded-md border border-slate-200 bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-medium text-[#334155] transition-colors hover:border-slate-300 hover:bg-slate-100 md:inline-flex tabular-nums"
            >
              <Clock className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
              <span>
                Tự gia hạn: {triggerMinutes}p cuối +{extendMinutes}p
              </span>
            </Link>

            <Link
              to="/"
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-[#12161F] transition-colors hover:border-slate-300 hover:bg-slate-50"
            >
              <ExternalLink className="h-3.5 w-3.5 text-[#475569]" aria-hidden="true" />
              <span className="hidden sm:inline">Xem sàn đấu giá</span>
              <span className="sm:hidden">Mặt tiền</span>
            </Link>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet context={outletContext} />
        </main>
      </div>
    </div>
  );
}
