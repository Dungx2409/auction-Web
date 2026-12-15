import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, Eye, EyeOff, Loader2, Lock, Mail } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

function getSafeReturnUrl(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/login')) {
    return null;
  }
  return trimmed;
}

function isAdminUser(u) {
  if (!u) return false;
  if (String(u.role || '').toLowerCase() === 'admin') return true;
  return Array.isArray(u.roles) && u.roles.some((r) => String(r).toLowerCase() === 'admin');
}

function resolvePostLoginDestination(userObj, explicitReturnUrl) {
  if (explicitReturnUrl) return explicitReturnUrl;
  return isAdminUser(userObj) ? '/admin/overview' : '/';
}

export default function LoginPage() {
  const { user, loading, login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const explicitReturnUrl = getSafeReturnUrl(searchParams.get('returnUrl'));

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!loading && user) {
      navigate(resolvePostLoginDestination(user, explicitReturnUrl), { replace: true });
    }
  }, [loading, user, navigate, explicitReturnUrl]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Vui lòng nhập đầy đủ email và mật khẩu.');
      return;
    }

    setSubmitting(true);
    try {
      const loggedIn = await login({ email: trimmedEmail, password, remember });
      toast.success('Đăng nhập thành công.');
      navigate(resolvePostLoginDestination(loggedIn, explicitReturnUrl), { replace: true });
    } catch (err) {
      const msg = err?.message || 'Đăng nhập thất bại. Vui lòng kiểm tra lại thông tin.';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-12rem)] max-w-7xl items-center justify-center px-4 py-12 sm:px-6 lg:px-8">
      <div className="w-full max-w-[440px]">
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="h-1 w-full bg-[#12161F]" aria-hidden="true" />

          <div className="p-6 sm:p-8">
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-[#12161F]">
                Đăng nhập tài khoản
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">
                Tiếp tục theo dõi phiên đấu giá, quản lý đơn hàng và danh sách yêu thích của bạn.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="mt-5 flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50/70 px-3.5 py-3 text-sm text-[#B91C1C]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-sm font-medium text-[#12161F]"
                >
                  Địa chỉ email
                </label>
                <div className="relative mt-1.5">
                  <Mail
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                    aria-hidden="true"
                  />
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ban@example.com"
                    className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-sm text-[#12161F] placeholder:text-[#94A3B8] transition-colors focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="login-password"
                    className="block text-sm font-medium text-[#12161F]"
                  >
                    Mật khẩu
                  </label>
                  <Link
                    to="/forgot-password"
                    className="text-xs font-medium text-[#1D4ED8] transition-colors hover:text-[#1E40AF]"
                  >
                    Quên mật khẩu?
                  </Link>
                </div>
                <div className="relative mt-1.5">
                  <Lock
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                    aria-hidden="true"
                  />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Nhập mật khẩu của bạn"
                    className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-10 text-sm text-[#12161F] placeholder:text-[#94A3B8] transition-colors focus:border-[#1D4ED8] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#64748B] transition-colors hover:text-[#12161F]"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between pt-0.5">
                <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-[#475569]">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 accent-[#12161F]"
                  />
                  <span>Ghi nhớ đăng nhập</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-[#12161F] px-4 text-sm font-medium text-white transition-colors hover:bg-[#1E293B] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>{submitting ? 'Đang đăng nhập...' : 'Đăng nhập'}</span>
              </button>
            </form>

            <div className="mt-6 border-t border-slate-200 pt-5 text-center text-sm text-[#475569]">
              Chưa có tài khoản?{' '}
              <Link
                to="/register"
                className="font-semibold text-[#1D4ED8] transition-colors hover:text-[#1E40AF]"
              >
                Tạo tài khoản mới
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
