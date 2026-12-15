import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  MapPin,
  RefreshCw,
  User,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { RecaptchaBox } from '../../components/RecaptchaBox';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function formatSecondsMMSS(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function RegisterPage() {
  const { user, loading, recaptchaSiteKey, refreshUser } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [step, setStep] = useState(1);

  // Step 1 fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaReset, setCaptchaReset] = useState(0);

  // Step 2 fields
  const [registrationId, setRegistrationId] = useState('');
  const [targetEmail, setTargetEmail] = useState('');
  const [expiresAt, setExpiresAt] = useState(null);
  const [mailSkipped, setMailSkipped] = useState(false);
  const [otp, setOtp] = useState('');
  const [otpSecondsLeft, setOtpSecondsLeft] = useState(0);
  const [resendCooldown, setResendCooldown] = useState(0);

  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!loading && user) {
      navigate('/account/profile', { replace: true });
    }
  }, [loading, user, navigate]);

  // Countdown until OTP expiresAt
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

  // Resend cooldown timer
  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const handleStep1Submit = async (event) => {
    event.preventDefault();
    setError('');

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedAddress = address.trim();

    if (trimmedName.length < 2) {
      setError('Vui lòng nhập họ và tên hợp lệ (ít nhất 2 ký tự).');
      return;
    }
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setError('Vui lòng nhập địa chỉ email hợp lệ.');
      return;
    }
    if (trimmedAddress.length < 4) {
      setError('Vui lòng nhập địa chỉ liên hệ (ít nhất 4 ký tự).');
      return;
    }
    if (password.length < 6) {
      setError('Mật khẩu phải có ít nhất 6 ký tự.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }
    if (!captchaToken) {
      setError('Vui lòng hoàn tất xác thực bảo mật trước khi tiếp tục.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post('/api/auth/register', {
        name: trimmedName,
        email: trimmedEmail,
        address: trimmedAddress,
        dateOfBirth: dateOfBirth || null,
        password,
        confirmPassword,
        captchaToken,
      });

      setRegistrationId(res.registrationId);
      setTargetEmail(res.email || trimmedEmail);
      setExpiresAt(res.expiresAt || null);
      setMailSkipped(Boolean(res.mailSkipped));
      setOtp('');
      setResendCooldown(45);
      setStep(2);
      toast.success('Đã gửi mã OTP xác minh tới email của bạn.');
    } catch (err) {
      setError(err?.message || 'Không thể đăng ký tài khoản. Vui lòng thử lại.');
      setCaptchaReset((prev) => prev + 1);
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (event) => {
    event.preventDefault();
    setError('');

    const cleanOtp = otp.replace(/\s+/g, '');
    if (!cleanOtp || cleanOtp.length < 6) {
      setError('Vui lòng nhập đầy đủ mã OTP gồm 6 chữ số.');
      return;
    }

    setSubmitting(true);
    try {
      await api.post('/api/auth/verify-otp', {
        registrationId,
        otp: cleanOtp,
      });
      await refreshUser();
      toast.success('Xác minh tài khoản thành công. Chào mừng bạn đến với AtelierBid.');
      navigate('/account/profile', { replace: true });
    } catch (err) {
      setError(err?.message || 'Mã OTP không chính xác hoặc đã hết hạn.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0 || resending || !registrationId) return;
    setError('');
    setResending(true);
    try {
      const res = await api.post('/api/auth/resend-otp', {
        sessionId: registrationId,
        purpose: 'register',
      });
      if (res.expiresAt) {
        setExpiresAt(res.expiresAt);
      }
      setMailSkipped(Boolean(res.mailSkipped));
      setResendCooldown(45);
      toast.success('Đã gửi lại mã OTP mới.');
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
    <div className="mx-auto flex min-h-[calc(100vh-12rem)] max-w-7xl items-center justify-center px-4 py-10 sm:px-6 lg:px-8">
      <div className="w-full max-w-[540px]">
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="h-1 w-full bg-[#12161F]" aria-hidden="true" />

          <div className="p-6 sm:p-8">
            {/* Step header */}
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl font-bold tracking-tight text-[#12161F]">
                  {step === 1 ? 'Tạo tài khoản mới' : 'Xác minh địa chỉ email'}
                </h1>
                <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">
                  {step === 1
                    ? 'Đăng ký tài khoản để tham gia đặt giá, lưu danh sách yêu thích và theo dõi đơn hàng.'
                    : 'Nhập mã xác minh 6 chữ số đã được cấp cho phiên đăng ký của bạn.'}
                </p>
              </div>
            </div>

            {/* Step sequence bar */}
            <div className="mt-5 grid grid-cols-2 gap-2 border-y border-slate-100 py-3">
              <div className="flex items-center gap-2 text-xs font-medium">
                <span
                  className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums ${
                    step === 1
                      ? 'bg-[#12161F] text-white'
                      : 'bg-emerald-100 text-[#15803D]'
                  }`}
                >
                  {step > 1 ? <CheckCircle2 className="h-3.5 w-3.5" /> : '1'}
                </span>
                <span className={step === 1 ? 'text-[#12161F]' : 'text-[#475569]'}>
                  Thông tin tài khoản
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs font-medium">
                <span
                  className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums ${
                    step === 2
                      ? 'bg-[#1D4ED8] text-white'
                      : 'bg-slate-100 text-[#64748B]'
                  }`}
                >
                  2
                </span>
                <span className={step === 2 ? 'text-[#12161F]' : 'text-[#64748B]'}>
                  Xác minh OTP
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
              <form onSubmit={handleStep1Submit} className="mt-6 space-y-4" noValidate>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="reg-name"
                      className="block text-sm font-medium text-[#12161F]"
                    >
                      Họ và tên <span className="text-[#B91C1C]">*</span>
                    </label>
                    <div className="relative mt-1.5">
                      <User
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                        aria-hidden="true"
                      />
                      <input
                        id="reg-name"
                        type="text"
                        autoComplete="name"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Nguyễn Văn An"
                        className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-sm text-[#12161F] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="reg-email"
                      className="block text-sm font-medium text-[#12161F]"
                    >
                      Email <span className="text-[#B91C1C]">*</span>
                    </label>
                    <div className="relative mt-1.5">
                      <Mail
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                        aria-hidden="true"
                      />
                      <input
                        id="reg-email"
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
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="reg-address"
                      className="block text-sm font-medium text-[#12161F]"
                    >
                      Địa chỉ liên hệ <span className="text-[#B91C1C]">*</span>
                    </label>
                    <div className="relative mt-1.5">
                      <MapPin
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                        aria-hidden="true"
                      />
                      <input
                        id="reg-address"
                        type="text"
                        autoComplete="street-address"
                        required
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="Số nhà, đường, quận/huyện, tỉnh/thành"
                        className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-sm text-[#12161F] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="reg-dob"
                      className="block text-sm font-medium text-[#12161F]"
                    >
                      Ngày sinh
                    </label>
                    <div className="relative mt-1.5">
                      <Calendar
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                        aria-hidden="true"
                      />
                      <input
                        id="reg-dob"
                        type="date"
                        value={dateOfBirth}
                        onChange={(e) => setDateOfBirth(e.target.value)}
                        className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-2.5 text-sm text-[#12161F] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="reg-password"
                      className="block text-sm font-medium text-[#12161F]"
                    >
                      Mật khẩu <span className="text-[#B91C1C]">*</span>
                    </label>
                    <div className="relative mt-1.5">
                      <Lock
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                        aria-hidden="true"
                      />
                      <input
                        id="reg-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Tối thiểu 6 ký tự"
                        className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-10 text-sm text-[#12161F] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#64748B] hover:text-[#12161F]"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="reg-confirm-password"
                      className="block text-sm font-medium text-[#12161F]"
                    >
                      Xác nhận mật khẩu <span className="text-[#B91C1C]">*</span>
                    </label>
                    <div className="relative mt-1.5">
                      <Lock
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                        aria-hidden="true"
                      />
                      <input
                        id="reg-confirm-password"
                        type={showConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        minLength={6}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Nhập lại mật khẩu"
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
                </div>

                <div className="pt-1">
                  <RecaptchaBox
                    siteKey={recaptchaSiteKey}
                    onChange={setCaptchaToken}
                    resetTrigger={captchaReset}
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-[#12161F] px-4 text-sm font-medium text-white transition-colors hover:bg-[#1E293B] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>{submitting ? 'Đang gửi mã xác minh...' : 'Tiếp tục nhận mã OTP'}</span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="mt-6 space-y-5" noValidate>
                <div className="rounded-md border border-slate-200 bg-[#F8F9FA] px-4 py-3.5 text-sm">
                  <p className="text-[#475569]">
                    Mã xác minh đã được tạo cho địa chỉ{' '}
                    <span className="font-semibold text-[#12161F]">{targetEmail}</span>.
                  </p>
                  <div className="mt-2 flex items-center gap-2 text-xs text-[#475569] tabular-nums">
                    <Clock className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                    {otpSecondsLeft > 0 ? (
                      <span>
                        Mã có hiệu lực trong{' '}
                        <strong className="font-semibold text-[#12161F]">
                          {formatSecondsMMSS(otpSecondsLeft)}
                        </strong>
                      </span>
                    ) : (
                      <span className="font-medium text-[#B91C1C]">
                        Mã OTP đã hết hạn. Vui lòng gửi lại mã mới.
                      </span>
                    )}
                  </div>
                </div>

                {mailSkipped && (
                  <div className="flex items-start gap-2.5 rounded-md border border-amber-200 bg-amber-50/70 px-3.5 py-3 text-xs leading-relaxed text-[#92400E]">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" aria-hidden="true" />
                    <span>
                      Hệ thống đang chạy ở chế độ phát triển (chưa cấu hình SMTP gửi email). Vui lòng
                      xem mã OTP 6 chữ số trong nhật ký máy chủ backend.
                    </span>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="reg-otp"
                    className="block text-sm font-medium text-[#12161F]"
                  >
                    Mã xác minh OTP (6 chữ số)
                  </label>
                  <div className="relative mt-1.5">
                    <KeyRound
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                      aria-hidden="true"
                    />
                    <input
                      id="reg-otp"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      required
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                      placeholder="000000"
                      className="h-11 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-center text-lg font-bold tracking-[0.35em] text-[#12161F] tabular-nums placeholder:tracking-[0.2em] placeholder:font-normal placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-2.5 sm:flex-row">
                  <button
                    type="submit"
                    disabled={submitting || otp.length < 6}
                    className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-md bg-[#12161F] px-4 text-sm font-medium text-white transition-colors hover:bg-[#1E293B] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                    <span>{submitting ? 'Đang xác minh...' : 'Xác minh và hoàn tất'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleResendOtp}
                    disabled={resendCooldown > 0 || resending}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-[#12161F] tabular-nums transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-55"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${resending ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>
                      {resendCooldown > 0 ? `Gửi lại (${resendCooldown}s)` : 'Gửi lại mã OTP'}
                    </span>
                  </button>
                </div>

                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setStep(1);
                      setError('');
                      setCaptchaReset((prev) => prev + 1);
                    }}
                    className="text-xs font-medium text-[#475569] underline-offset-2 hover:text-[#12161F] hover:underline"
                  >
                    Quay lại chỉnh sửa thông tin đăng ký
                  </button>
                </div>
              </form>
            )}

            <div className="mt-6 border-t border-slate-200 pt-5 text-center text-sm text-[#475569]">
              Đã có tài khoản?{' '}
              <Link
                to="/login"
                className="font-semibold text-[#1D4ED8] transition-colors hover:text-[#1E40AF]"
              >
                Đăng nhập
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
