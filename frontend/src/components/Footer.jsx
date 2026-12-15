import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function Footer() {
  const { categories, settings } = useAuth();
  const topCategories = Array.isArray(categories) ? categories.slice(0, 6) : [];
  const autoExtendThreshold = settings?.autoExtendThresholdMinutes ?? 5;
  const autoExtendDuration = settings?.autoExtendDurationMinutes ?? 10;

  return (
    <footer className="mt-16 border-t border-slate-200 bg-white">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
          {/* Brand & Summary */}
          <div className="md:col-span-4">
            <Link to="/" className="inline-flex items-center gap-2.5">
              <span
                className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#12161F] text-white"
                aria-hidden="true"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none">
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
              <span className="font-display text-base font-bold text-[#12161F]">AtelierBid</span>
            </Link>
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-[#475569]">
              Sàn đấu giá trực tuyến minh bạch với cơ chế đặt giá tự động theo bước giá, xác thực tài khoản và quy trình hậu đấu giá khép kín.
            </p>
          </div>

          {/* 2-Level Category Quick Links */}
          <div className="md:col-span-4">
            <h3 className="text-sm font-semibold text-[#12161F]">Danh mục nổi bật</h3>
            <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5">
              {topCategories.length > 0 ? (
                topCategories.map((cat) => (
                  <div key={cat.id} className="min-w-0">
                    <Link
                      to={`/products/category/${cat.id}`}
                      className="block truncate text-sm font-medium text-[#12161F] transition-colors hover:text-[#1D4ED8]"
                    >
                      {cat.name}
                    </Link>
                    {Array.isArray(cat.children) && cat.children.length > 0 && (
                      <div className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
                        {cat.children.slice(0, 2).map((child) => (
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
                ))
              ) : (
                <Link to="/products" className="text-sm text-[#475569] hover:text-[#1D4ED8]">
                  Tất cả phiên đấu giá
                </Link>
              )}
            </div>
          </div>

          {/* Auction Rules Summary */}
          <div className="md:col-span-4">
            <h3 className="text-sm font-semibold text-[#12161F]">Quy tắc đấu giá cốt lõi</h3>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-[#475569]">
              <li>
                Đặt giá tự động (Proxy Bid): hệ thống tự giữ vị trí dẫn đầu với mức giá thấp nhất cần thiết trong giới hạn tối đa bạn đặt.
              </li>
              <li>
                Tự động gia hạn: nếu có lượt trả giá trong <span className="font-semibold text-[#12161F] tabular-nums">{autoExtendThreshold} phút</span> cuối, phiên đấu giá tự động kéo dài thêm <span className="font-semibold text-[#12161F] tabular-nums">{autoExtendDuration} phút</span>.
              </li>
              <li>
                Tín nhiệm giao dịch: thành viên đạt từ 80% đánh giá tích cực trở lên có thể tham gia mọi phiên đấu giá tiêu chuẩn.
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-slate-200 pt-6 text-xs text-[#64748B] sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} AtelierBid. Nền tảng đấu giá trực tuyến.</p>
          <div className="flex flex-wrap items-center gap-5">
            <Link to="/products" className="transition-colors hover:text-[#12161F]">
              Khám phá phiên đấu giá
            </Link>
            <Link to="/account/profile" className="transition-colors hover:text-[#12161F]">
              Tài khoản của tôi
            </Link>
            <Link to="/seller" className="transition-colors hover:text-[#12161F]">
              Kênh người bán
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}

export default Footer;
