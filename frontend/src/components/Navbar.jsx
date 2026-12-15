import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  Gavel,
  Heart,
  LayoutGrid,
  LogOut,
  Menu,
  Search,
  Shield,
  Store,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

function BrandMark() {
  return (
    <span
      className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-[#12161F] text-white"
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
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function Navbar() {
  const { user, categories, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [searchValue, setSearchValue] = useState('');
  const [catOpen, setCatOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileExpandedCat, setMobileExpandedCat] = useState(null);

  const catMenuRef = useRef(null);
  const userMenuRef = useRef(null);
  const hoverTimerRef = useRef(null);

  const watchlistCount = Array.isArray(user?.watchlistIds) ? user.watchlistIds.length : 0;

  const isSeller = useMemo(() => {
    if (!user) return false;
    return (
      user.role === 'seller' ||
      user.role === 'admin' ||
      (Array.isArray(user.roles) && (user.roles.includes('seller') || user.roles.includes('admin')))
    );
  }, [user]);

  const isAdmin = useMemo(() => {
    if (!user) return false;
    return (
      user.role === 'admin' ||
      (Array.isArray(user.roles) && user.roles.includes('admin'))
    );
  }, [user]);

  // Sync search input when navigating to /products?q=...
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const q = params.get('q');
    if (location.pathname.startsWith('/products') && q !== null) {
      setSearchValue(q);
    }
  }, [location.pathname, location.search]);

  // Close menus on route change
  useEffect(() => {
    setCatOpen(false);
    setUserOpen(false);
    setMobileOpen(false);
  }, [location.pathname, location.search]);

  // Close menus on outside click or Escape
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (catMenuRef.current && !catMenuRef.current.contains(event.target)) {
        setCatOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(event.target)) {
        setUserOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setCatOpen(false);
        setUserOpen(false);
        setMobileOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleCatEnter = () => {
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    setCatOpen(true);
  };

  const handleCatLeave = () => {
    hoverTimerRef.current = setTimeout(() => {
      setCatOpen(false);
    }, 140);
  };

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    const trimmed = searchValue.trim();
    if (trimmed) {
      navigate(`/products?q=${encodeURIComponent(trimmed)}`);
    } else {
      navigate('/products');
    }
    setMobileOpen(false);
  };

  const handleLogout = async () => {
    setUserOpen(false);
    setMobileOpen(false);
    await logout();
    toast.info('Đã đăng xuất khỏi tài khoản.');
    navigate('/');
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        {/* Left: Wordmark + Category Dropdown */}
        <div className="flex items-center gap-4 lg:gap-6">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 text-[#12161F] transition-opacity hover:opacity-90"
          >
            <BrandMark />
            <span className="font-display text-lg font-bold tracking-tight text-[#12161F]">
              AtelierBid
            </span>
          </Link>

          <div
            ref={catMenuRef}
            onMouseEnter={handleCatEnter}
            onMouseLeave={handleCatLeave}
            className="relative hidden md:block"
          >
            <button
              type="button"
              onClick={() => setCatOpen((prev) => !prev)}
              aria-expanded={catOpen}
              aria-haspopup="true"
              className={`inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm font-medium transition-colors ${
                catOpen
                  ? 'border-slate-400 bg-[#F8F9FA] text-[#12161F]'
                  : 'border-slate-200 bg-white text-[#12161F] hover:border-slate-300'
              }`}
            >
              <LayoutGrid className="h-4 w-4 text-[#475569]" aria-hidden="true" />
              <span>Danh mục</span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-[#64748B] transition-transform ${
                  catOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {catOpen && (
              <div className="absolute left-0 top-full mt-2 w-[min(92vw,680px)] rounded-lg border border-slate-200 bg-white p-5 shadow-lg">
                {categories.length === 0 ? (
                  <p className="py-4 text-center text-sm text-[#64748B]">
                    Chưa có danh mục nào.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-3">
                    {categories.map((parent) => (
                      <div key={parent.id} className="min-w-0">
                        <Link
                          to={`/products/category/${parent.id}`}
                          className="block truncate text-sm font-semibold text-[#12161F] transition-colors hover:text-[#1D4ED8]"
                        >
                          {parent.name}
                        </Link>
                        {Array.isArray(parent.children) && parent.children.length > 0 && (
                          <ul className="mt-2 space-y-1.5 border-l border-slate-200 pl-3">
                            {parent.children.map((child) => (
                              <li key={child.id}>
                                <Link
                                  to={`/products/category/${child.id}`}
                                  className="block truncate text-xs text-[#475569] transition-colors hover:text-[#1D4ED8]"
                                >
                                  {child.name}
                                </Link>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <div className="mt-5 flex items-center justify-between border-t border-slate-200 pt-3.5">
                  <span className="text-xs text-[#64748B]">
                    Khám phá toàn bộ phiên đấu giá đang mở
                  </span>
                  <Link
                    to="/products"
                    className="text-xs font-semibold text-[#1D4ED8] hover:text-[#1E40AF]"
                  >
                    Xem tất cả sản phẩm
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Center: Search */}
        <form
          onSubmit={handleSearchSubmit}
          className="hidden max-w-md flex-1 md:flex"
          role="search"
        >
          <div className="relative flex w-full items-center">
            <Search
              className="pointer-events-none absolute left-3 h-4 w-4 text-[#64748B]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              placeholder="Tìm sản phẩm, thương hiệu, danh mục..."
              aria-label="Tìm kiếm sản phẩm"
              className="h-9 w-full rounded-md border border-slate-300 bg-[#F8F9FA] pl-9 pr-16 text-sm text-[#12161F] placeholder:text-[#64748B] transition-colors focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              className="absolute right-1 inline-flex h-7 items-center rounded bg-[#12161F] px-2.5 text-xs font-medium text-white transition-colors hover:bg-[#1E293B]"
            >
              Tìm
            </button>
          </div>
        </form>

        {/* Right: Watchlist (or Admin Console CTA) + Auth / Account */}
        <div className="hidden items-center gap-2 md:flex">
          {isAdmin ? (
            <Link
              to="/admin/overview"
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#12161F] px-3.5 text-sm font-medium text-white transition-colors hover:bg-[#1E293B]"
            >
              <Shield className="h-4 w-4 text-blue-300" aria-hidden="true" />
              <span>Quản trị sàn</span>
            </Link>
          ) : (
            <Link
              to={user ? '/account/watchlist' : '/login'}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-sm font-medium text-[#12161F] transition-colors hover:border-slate-400"
              title="Danh sách yêu thích"
            >
              <Heart className="h-4 w-4 text-[#475569]" aria-hidden="true" />
              <span className="hidden lg:inline">Yêu thích</span>
              {user && (
                <span className="inline-flex min-w-[1.25rem] items-center justify-center rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-[#12161F] tabular-nums">
                  {watchlistCount}
                </span>
              )}
            </Link>
          )}

          {!user ? (
            <div className="flex items-center gap-2">
              <Link
                to="/login"
                className="inline-flex h-9 items-center rounded-md border border-slate-200 bg-white px-3.5 text-sm font-medium text-[#12161F] transition-colors hover:border-slate-400"
              >
                Đăng nhập
              </Link>
              <Link
                to="/register"
                className="inline-flex h-9 items-center rounded-md bg-[#12161F] px-3.5 text-sm font-medium text-white transition-colors hover:bg-[#1E293B]"
              >
                Đăng ký
              </Link>
            </div>
          ) : (
            <div ref={userMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setUserOpen((prev) => !prev)}
                aria-expanded={userOpen}
                aria-haspopup="true"
                className="inline-flex h-9 items-center gap-2 rounded-md border border-slate-200 bg-white pl-2 pr-2.5 text-sm font-medium text-[#12161F] transition-colors hover:border-slate-400"
              >
                <span className="inline-flex h-6 w-6 items-center justify-center rounded bg-[#12161F] text-[11px] font-semibold text-white">
                  {getInitials(user.name)}
                </span>
                <span className="max-w-[120px] truncate">{user.name}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-[#64748B] transition-transform ${
                    userOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {userOpen && (
                <div className="absolute right-0 top-full mt-2 w-60 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg">
                  <div className="border-b border-slate-200 bg-[#F8F9FA] px-4 py-3">
                    <p className="truncate text-sm font-semibold text-[#12161F]">{user.name}</p>
                    <p className="truncate text-xs text-[#64748B]">{user.email}</p>
                  </div>

                  <div className="p-1.5">
                    {isAdmin ? (
                      <>
                        <Link
                          to="/admin/overview"
                          className="flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium text-[#12161F] transition-colors hover:bg-slate-100"
                        >
                          <Shield className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                          <span>Trung tâm quản trị</span>
                        </Link>
                        <Link
                          to="/admin/account"
                          className="flex items-center gap-2.5 rounded-md px-3 py-2 text-sm text-[#12161F] transition-colors hover:bg-slate-100"
                        >
                          <User className="h-4 w-4 text-[#475569]" aria-hidden="true" />
                          <span>Hồ sơ & Bảo mật</span>
                        </Link>
                      </>
                    ) : (
                      <>
                        <Link
                          to="/account/profile"
                          className="flex items-center gap-2.5 rounded-md px-3 py-2 text-sm text-[#12161F] transition-colors hover:bg-slate-100"
                        >
                          <User className="h-4 w-4 text-[#475569]" aria-hidden="true" />
                          <span>Hồ sơ cá nhân</span>
                        </Link>
                        <Link
                          to="/account/bidding"
                          className="flex items-center gap-2.5 rounded-md px-3 py-2 text-sm text-[#12161F] transition-colors hover:bg-slate-100"
                        >
                          <Gavel className="h-4 w-4 text-[#475569]" aria-hidden="true" />
                          <span>Đang đấu giá</span>
                        </Link>
                        <Link
                          to="/account/watchlist"
                          className="flex items-center justify-between rounded-md px-3 py-2 text-sm text-[#12161F] transition-colors hover:bg-slate-100"
                        >
                          <span className="flex items-center gap-2.5">
                            <Heart className="h-4 w-4 text-[#475569]" aria-hidden="true" />
                            <span>Yêu thích</span>
                          </span>
                          <span className="text-xs font-semibold text-[#64748B] tabular-nums">
                            {watchlistCount}
                          </span>
                        </Link>

                        {isSeller && (
                          <Link
                            to="/seller"
                            className="mt-1 flex items-center gap-2.5 rounded-md border-t border-slate-100 px-3 py-2 pt-2.5 text-sm font-medium text-[#1D4ED8] transition-colors hover:bg-blue-50/70"
                          >
                            <Store className="h-4 w-4" aria-hidden="true" />
                            <span>Kênh người bán</span>
                          </Link>
                        )}
                      </>
                    )}
                  </div>

                  <div className="border-t border-slate-200 p-1.5">
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm text-[#B91C1C] transition-colors hover:bg-red-50"
                    >
                      <LogOut className="h-4 w-4" aria-hidden="true" />
                      <span>Đăng xuất</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Mobile Menu Trigger */}
        <div className="flex items-center gap-2 md:hidden">
          {isAdmin ? (
            <Link
              to="/admin/overview"
              aria-label="Trung tâm quản trị"
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#12161F] px-2.5 text-xs font-medium text-white"
            >
              <Shield className="h-3.5 w-3.5 text-blue-300" aria-hidden="true" />
              <span>Quản trị</span>
            </Link>
          ) : (
            <Link
              to={user ? '/account/watchlist' : '/login'}
              aria-label="Danh sách yêu thích"
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 text-[#12161F]"
            >
              <Heart className="h-4 w-4" aria-hidden="true" />
              {user && watchlistCount > 0 && (
                <span className="absolute -right-1 -top-1 inline-flex h-4 min-w-[1rem] items-center justify-center rounded bg-[#1D4ED8] px-1 text-[10px] font-bold text-white tabular-nums">
                  {watchlistCount}
                </span>
              )}
            </Link>
          )}
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Đóng menu' : 'Mở menu'}
            aria-expanded={mobileOpen}
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 text-[#12161F]"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="border-t border-slate-200 bg-white px-4 pb-5 pt-4 md:hidden">
          <form onSubmit={handleSearchSubmit} className="mb-4" role="search">
            <div className="relative flex items-center">
              <Search
                className="pointer-events-none absolute left-3 h-4 w-4 text-[#64748B]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchValue}
                onChange={(e) => setSearchValue(e.target.value)}
                placeholder="Tìm sản phẩm..."
                aria-label="Tìm kiếm sản phẩm"
                className="h-10 w-full rounded-md border border-slate-300 bg-[#F8F9FA] pl-9 pr-16 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                className="absolute right-1.5 inline-flex h-7 items-center rounded bg-[#12161F] px-3 text-xs font-medium text-white"
              >
                Tìm
              </button>
            </div>
          </form>

          {/* Categories Accordion */}
          <div className="border-t border-slate-200 pt-3">
            <div className="flex items-center justify-between pb-2">
              <span className="text-xs font-semibold text-[#64748B]">Danh mục sản phẩm</span>
              <Link to="/products" className="text-xs font-medium text-[#1D4ED8]">
                Xem tất cả
              </Link>
            </div>
            <div className="space-y-1">
              {categories.map((parent) => {
                const hasChildren = Array.isArray(parent.children) && parent.children.length > 0;
                const expanded = mobileExpandedCat === parent.id;
                return (
                  <div key={parent.id} className="rounded-md border border-slate-100">
                    <div className="flex items-center justify-between px-3 py-2">
                      <Link
                        to={`/products/category/${parent.id}`}
                        className="text-sm font-medium text-[#12161F]"
                      >
                        {parent.name}
                      </Link>
                      {hasChildren && (
                        <button
                          type="button"
                          onClick={() =>
                            setMobileExpandedCat(expanded ? null : parent.id)
                          }
                          aria-label={`Mở danh mục con ${parent.name}`}
                          className="p-1 text-[#64748B]"
                        >
                          <ChevronDown
                            className={`h-4 w-4 transition-transform ${
                              expanded ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                      )}
                    </div>
                    {hasChildren && expanded && (
                      <ul className="space-y-1 border-t border-slate-100 bg-[#F8F9FA] px-4 py-2">
                        {parent.children.map((child) => (
                          <li key={child.id}>
                            <Link
                              to={`/products/category/${child.id}`}
                              className="block py-1 text-xs text-[#475569] hover:text-[#1D4ED8]"
                            >
                              {child.name}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Account Links */}
          <div className="mt-4 border-t border-slate-200 pt-4">
            {!user ? (
              <div className="grid grid-cols-2 gap-2.5">
                <Link
                  to="/login"
                  className="inline-flex h-10 items-center justify-center rounded-md border border-slate-300 bg-white text-sm font-medium text-[#12161F]"
                >
                  Đăng nhập
                </Link>
                <Link
                  to="/register"
                  className="inline-flex h-10 items-center justify-center rounded-md bg-[#12161F] text-sm font-medium text-white"
                >
                  Đăng ký
                </Link>
              </div>
            ) : (
              <div className="space-y-1">
                <div className="mb-2 rounded-md bg-[#F8F9FA] px-3 py-2">
                  <p className="text-sm font-semibold text-[#12161F]">{user.name}</p>
                  <p className="text-xs text-[#64748B]">{user.email}</p>
                </div>
                {isAdmin ? (
                  <>
                    <Link
                      to="/admin/overview"
                      className="flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium text-[#12161F] hover:bg-slate-100"
                    >
                      <Shield className="h-4 w-4 text-[#1D4ED8]" />
                      <span>Trung tâm quản trị</span>
                    </Link>
                    <Link
                      to="/admin/account"
                      className="flex items-center gap-2.5 rounded-md px-3 py-2 text-sm text-[#12161F] hover:bg-slate-100"
                    >
                      <User className="h-4 w-4 text-[#475569]" />
                      <span>Hồ sơ & Bảo mật</span>
                    </Link>
                  </>
                ) : (
                  <>
                    <Link
                      to="/account/profile"
                      className="flex items-center gap-2.5 rounded-md px-3 py-2 text-sm text-[#12161F] hover:bg-slate-100"
                    >
                      <User className="h-4 w-4 text-[#475569]" />
                      <span>Hồ sơ cá nhân</span>
                    </Link>
                    <Link
                      to="/account/bidding"
                      className="flex items-center gap-2.5 rounded-md px-3 py-2 text-sm text-[#12161F] hover:bg-slate-100"
                    >
                      <Gavel className="h-4 w-4 text-[#475569]" />
                      <span>Đang đấu giá</span>
                    </Link>
                    <Link
                      to="/account/watchlist"
                      className="flex items-center gap-2.5 rounded-md px-3 py-2 text-sm text-[#12161F] hover:bg-slate-100"
                    >
                      <Heart className="h-4 w-4 text-[#475569]" />
                      <span>Yêu thích ({watchlistCount})</span>
                    </Link>
                    {isSeller && (
                      <Link
                        to="/seller"
                        className="flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium text-[#1D4ED8] hover:bg-blue-50"
                      >
                        <Store className="h-4 w-4" />
                        <span>Kênh người bán</span>
                      </Link>
                    )}
                  </>
                )}
                <button
                  type="button"
                  onClick={handleLogout}
                  className="mt-1 flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm text-[#B91C1C] hover:bg-red-50"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Đăng xuất</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

export default Navbar;
