import { Link } from 'react-router-dom';
import { Compass, Home } from 'lucide-react';

export default function NotFoundPage() {
  return (
    <div className="mx-auto flex min-h-[65vh] max-w-7xl items-center justify-center px-4 py-16 sm:px-6 lg:px-8">
      <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-8 text-center sm:p-10">
        <p className="font-display text-5xl font-bold tracking-tight text-[#12161F] tabular-nums">
          404
        </p>
        <h1 className="mt-3 font-display text-xl font-bold text-[#12161F]">
          Không tìm thấy trang yêu cầu
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#475569]">
          Đường dẫn có thể đã thay đổi, phiên đấu giá không còn tồn tại hoặc địa chỉ nhập vào chưa
          chính xác.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link
            to="/"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#12161F] px-4 text-sm font-medium text-white transition-colors hover:bg-[#1E293B]"
          >
            <Home className="h-4 w-4" aria-hidden="true" />
            <span>Về trang chủ</span>
          </Link>
          <Link
            to="/products"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-[#12161F] transition-colors hover:bg-slate-50"
          >
            <Compass className="h-4 w-4 text-[#475569]" aria-hidden="true" />
            <span>Khám phá phiên đấu giá</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
