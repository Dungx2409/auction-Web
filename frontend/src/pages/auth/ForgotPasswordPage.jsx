import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useToast } from '../../context/ToastContext';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function formatSecondsMMSS(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function ForgotPasswordPage() {
  const toast = useToast();
  const navigate = useNavigate();

  const [step, setStep] = useState(1);

  const [email, setEmail] = useState('');
  const [resetSessionId, setResetSessionId] = useState('');
  const [targetEmail, setTargetEmail] = useState('');
  const [expiresAt, setExpiresAt] = useState(null);
  const [mailSkipped, setMailSkipped] = useState(false);

  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [otpSecondsLeft, setOtpSecondsLeft] = useState(0);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (step !== 2 || !expiresAt) return undefined;

    const updateRemaining = () => {
      const diffSec = Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000));
      setOtpSecondsLeft(diffSec);
    };

    updateRemaining();
    const timer = setInterval(updateRemaining, 1000);
    return () => clearInterval(timer);
  }, [step, expiresAt]);

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const handleRequestOtp = async (event) => {
    event.preventDefault();
    setError('');

    const trimmedEmail = email.trim().toLowerCase();
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setError('Vui lòng nhập địa chỉ email hợp lệ.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post('/api/auth/forgot-password', { email: trimmedEmail });
      setResetSessionId(res.resetSessionId);
      setTargetEmail(res.email || trimmedEmail);
      setExpiresAt(res.expiresAt || null);
      setMailSkipped(Boolean(res.mailSkipped));
      setOtp('');
      setNewPassword('');
      setConfirmPassword('');
      setResendCooldown(45);
      setStep(2);
      toast.success('Đã tạo mã OTP khôi phục mật khẩu.');
    } catch (err) {
      setError(err?.message || 'Không thể gửi yêu cầu khôi phục mật khẩu.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (event) => {
    event.preventDefault();
    setError('');

    const cleanOtp = otp.replace(/\s+/g, '');
    if (!cleanOtp || cleanOtp.length < 6) {
      setError('Vui lòng nhập đầy đủ mã OTP gồm 6 chữ số.');
      return;
    }
    if (newPassword.length < 6) {
      setError('Mật khẩu mới phải có ít nhất 6 ký tự.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post('/api/auth/reset-password', {
        resetSessionId,
        otp: cleanOtp,
        newPassword,
        confirmPassword,
      });
      toast.success(res?.message || 'Đặt lại mật khẩu thành công.');
      navigate('/login', { replace: true });
    } catch (err) {
      setError(err?.message || 'Không thể đặt lại mật khẩu. Vui lòng kiểm tra lại mã OTP.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0 || resending || !resetSessionId) return;
    setError('');
    setResending(true);
    try {
      const res = await api.post('/api/auth/resend-otp', {
        sessionId: resetSessionId,
        purpose: 'reset_password',
      });
      if (res.expiresAt) {
        setExpiresAt(res.expiresAt);
      }
      setMailSkipped(Boolean(res.mailSkipped));
      setResendCooldown(45);
      toast.success('Đã gửi lại mã OTP đặt lại mật khẩu.');
    } catch (err) {
      const retryAfter = err?.details?.retryAfterSeconds;
      if (retryAfter) {
        setResendCooldown(Number(retryAfter));
      }
      setError(err?.message || 'Không thể gửi lại mã OTP lúc này.');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-12rem)] max-w-7xl items-center justify-center px-4 py-12 sm:px-6 lg:px-8">
      <div className="w-full max-w-[460px]">
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="h-1 w-full bg-[#12161F]" aria-hidden="true" />

          <div className="p-6 sm:p-8">
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-[#12161F]">
                Khôi phục mật khẩu
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">
                {step === 1
                  ? 'Nhập email đã đăng ký để nhận mã OTP đặt lại mật khẩu mới.'
                  : 'Nhập mã xác minh OTP và thiết lập mật khẩu mới cho tài khoản của bạn.'}
              </p>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2 border-y border-slate-100 py-3">
              <div className="flex items-center gap-2 text-xs font-medium">
                <span
                  className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums ${
                    step === 1 ? 'bg-[#12161F] text-white' : 'bg-emerald-100 text-[#15803D]'
                  }`}
                >
                  {step > 1 ? <CheckCircle2 className="h-3.5 w-3.5" /> : '1'}
                </span>
                <span className={step === 1 ? 'text-[#12161F]' : 'text-[#475569]'}>
                  Nhập email
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs font-medium">
                <span
                  className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums ${
                    step === 2 ? 'bg-[#1D4ED8] text-white' : 'bg-slate-100 text-[#64748B]'
                  }`}
                >
                  2
                </span>
                <span className={step === 2 ? 'text-[#12161F]' : 'text-[#64748B]'}>
                  Đặt mật khẩu mới
                </span>
              </div>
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

            {step === 1 ? (
              <form onSubmit={handleRequestOtp} className="mt-6 space-y-4" noValidate>
                <div>
                  <label
                    htmlFor="forgot-email"
                    className="block text-sm font-medium text-[#12161F]"
                  >
                    Email đăng ký
                  </label>
                  <div className="relative mt-1.5">
                    <Mail
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                      aria-hidden="true"
                    />
                    <input
                      id="forgot-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="ban@example.com"
                      className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-sm text-[#12161F] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-[#12161F] px-4 text-sm font-medium text-white transition-colors hover:bg-[#1E293B] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>{submitting ? 'Đang gửi mã OTP...' : 'Gửi mã OTP khôi phục'}</span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleResetPassword} className="mt-6 space-y-4" noValidate>
                <div className="rounded-md border border-slate-200 bg-[#F8F9FA] px-4 py-3 text-sm">
                  <p className="text-[#475569]">
                    Mã OTP đã được tạo cho{' '}
                    <span className="font-semibold text-[#12161F]">{targetEmail}</span>.
                  </p>
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-[#475569] tabular-nums">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                      {otpSecondsLeft > 0 ? (
                        <span>
                          Hết hạn sau{' '}
                          <strong className="font-semibold text-[#12161F]">
                            {formatSecondsMMSS(otpSecondsLeft)}
                          </strong>
                        </span>
                      ) : (
                        <span className="font-medium text-[#B91C1C]">Mã OTP đã hết hạn</span>
                      )}
                    </span>

                    <button
                      type="button"
                      onClick={handleResendOtp}
                      disabled={resendCooldown > 0 || resending}
                      className="inline-flex items-center gap-1 font-medium text-[#1D4ED8] hover:text-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${resending ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      <span>
                        {resendCooldown > 0 ? `Gửi lại (${resendCooldown}s)` : 'Gửi lại mã'}
                      </span>
                    </button>
                  </div>
                </div>

                {mailSkipped && (
                  <div className="flex items-start gap-2.5 rounded-md border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-[#92400E]">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" aria-hidden="true" />
                    <span>
                      Chế độ phát triển: SMTP chưa được cấu hình. Vui lòng lấy mã OTP từ log máy chủ
                      backend.
                    </span>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="reset-otp"
                    className="block text-sm font-medium text-[#12161F]"
                  >
                    Mã OTP (6 chữ số)
                  </label>
                  <div className="relative mt-1.5">
                    <KeyRound
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                      aria-hidden="true"
                    />
                    <input
                      id="reset-otp"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      required
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                      placeholder="000000"
                      className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-center text-base font-bold tracking-[0.3em] text-[#12161F] tabular-nums placeholder:font-normal placeholder:tracking-[0.2em] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reset-new-password"
                    className="block text-sm font-medium text-[#12161F]"
                  >
                    Mật khẩu mới
                  </label>
                  <div className="relative mt-1.5">
                    <Lock
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                      aria-hidden="true"
                    />
                    <input
                      id="reset-new-password"
                      type={showNewPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      minLength={6}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Tối thiểu 6 ký tự"
                      className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-10 text-sm text-[#12161F] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((prev) => !prev)}
                      aria-label={showNewPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#64748B] hover:text-[#12161F]"
                    >
                      {showNewPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reset-confirm-password"
                    className="block text-sm font-medium text-[#12161F]"
                  >
                    Xác nhận mật khẩu mới
                  </label>
                  <div className="relative mt-1.5">
                    <Lock
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                      aria-hidden="true"
                    />
                    <input
                      id="reset-confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Nhập lại mật khẩu mới"
                      className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-10 text-sm text-[#12161F] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={showConfirmPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#64748B] hover:text-[#12161F]"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-[#12161F] px-4 text-sm font-medium text-white transition-colors hover:bg-[#1E293B] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>{submitting ? 'Đang cập nhật...' : 'Cập nhật mật khẩu mới'}</span>
                </button>

                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setStep(1);
                      setError('');
                    }}
                    className="text-xs font-medium text-[#475569] underline-offset-2 hover:text-[#12161F] hover:underline"
                  >
                    Dùng địa chỉ email khác
                  </button>
                </div>
              </form>
            )}

            <div className="mt-6 border-t border-slate-200 pt-5 text-center text-sm text-[#475569]">
              Nhớ lại mật khẩu?{' '}
              <Link
                to="/login"
                className="font-semibold text-[#1D4ED8] transition-colors hover:text-[#1E40AF]"
              >
                Quay lại đăng nhập
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
