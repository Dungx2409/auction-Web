import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ShieldCheck,
  UserCog,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

function toDateInputValue(val) {
  if (!val) return '';
  const str = String(val);
  const match = str.match(/^\d{4}-\d{2}-\d{2}/);
  if (match) return match[0];
  const parsed = new Date(val);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toISOString().slice(0, 10);
}

export default function AdminAccountPage() {
  const { user, setUser, refreshUser } = useAuth();
  const toast = useToast();

  // Profile form state
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [address, setAddress] = useState(user?.address || '');
  const [dateOfBirth, setDateOfBirth] = useState(toDateInputValue(user?.dateOfBirth));
  const [profileCurrentPassword, setProfileCurrentPassword] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileSaved, setProfileSaved] = useState(false);

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordSaved, setPasswordSaved] = useState(false);

  useEffect(() => {
    if (!user) return;
    setName(user.name || '');
    setEmail(user.email || '');
    setAddress(user.address || '');
    setDateOfBirth(toDateInputValue(user.dateOfBirth));
  }, [user]);

  useEffect(() => {
    let cancelled = false;
    api
      .get('/api/account/overview')
      .then((res) => {
        if (cancelled || !res?.user) return;
        setName(res.user.name || '');
        setEmail(res.user.email || '');
        setAddress(res.user.address || '');
        setDateOfBirth(toDateInputValue(res.user.dateOfBirth));
      })
      .catch(() => {
        // Fallback to AuthContext user already populated
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const emailChanged = useMemo(() => {
    const original = String(user?.email || '').trim().toLowerCase();
    const next = String(email || '').trim().toLowerCase();
    return Boolean(next) && next !== original;
  }, [user?.email, email]);

  const handleSaveProfile = async (event) => {
    event.preventDefault();
    setProfileError('');
    setProfileSaved(false);

    const trimmedName = name.trim();
    const trimmedAddress = address.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (trimmedName.length < 2) {
      setProfileError('Họ và tên phải có ít nhất 2 ký tự.');
      return;
    }
    if (trimmedAddress.length < 4) {
      setProfileError('Vui lòng nhập địa chỉ hợp lệ (ít nhất 4 ký tự).');
      return;
    }
    if (emailChanged && !profileCurrentPassword) {
      setProfileError('Vui lòng nhập mật khẩu hiện tại để xác nhận thay đổi email.');
      return;
    }

    setSavingProfile(true);
    try {
      const payload = {
        name: trimmedName,
        email: trimmedEmail,
        address: trimmedAddress,
        dateOfBirth: dateOfBirth || null,
      };
      if (emailChanged) {
        payload.currentPassword = profileCurrentPassword;
      }

      const res = await api.patch('/api/account/profile', payload);
      if (res?.user) {
        setUser(res.user);
      }
      await refreshUser();
      setProfileCurrentPassword('');
      setProfileSaved(true);
      toast.success(res?.message || 'Đã cập nhật thông tin quản trị viên.');
    } catch (err) {
      setProfileError(err?.message || 'Không thể lưu thay đổi thông tin.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (event) => {
    event.preventDefault();
    setPasswordError('');
    setPasswordSaved(false);

    if (!currentPassword) {
      setPasswordError('Vui lòng nhập mật khẩu hiện tại.');
      return;
    }
    if (newPassword.length < 6) {
      setPasswordError('Mật khẩu mới phải có ít nhất 6 ký tự.');
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordError('Mật khẩu mới cần khác với mật khẩu hiện tại.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Mật khẩu xác nhận không khớp.');
      return;
    }

    setSavingPassword(true);
    try {
      const res = await api.patch('/api/account/password', {
        currentPassword,
        newPassword,
        confirmPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordSaved(true);
      toast.success(res?.message || 'Đổi mật khẩu quản trị thành công.');
    } catch (err) {
      setPasswordError(err?.message || 'Không thể đổi mật khẩu. Vui lòng thử lại.');
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-xl font-bold text-[#12161F]">
          Hồ sơ & Bảo mật quản trị viên
        </h1>
        <p className="mt-0.5 text-sm text-[#64748B]">
          Quản lý thông tin liên hệ cá nhân và bảo mật đăng nhập cho tài khoản quản trị hệ thống.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Left Card: Admin Personal Info */}
        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="flex items-start gap-3 border-b border-slate-200 px-6 py-4">
            <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-[#F8FAFC] text-[#1D4ED8]">
              <UserCog className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-display text-base font-bold text-[#12161F]">
                Thông tin quản trị viên
              </h2>
              <p className="mt-0.5 text-xs text-[#64748B]">
                Cập nhật họ tên, email đăng nhập, địa chỉ và ngày sinh của bạn.
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveProfile} className="space-y-4 p-6" noValidate>
            {profileError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50/70 px-3.5 py-3 text-sm text-[#B91C1C]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{profileError}</span>
              </div>
            )}

            {profileSaved && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-md border border-emerald-200 bg-emerald-50/70 px-3.5 py-3 text-sm text-[#15803D]"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Thông tin tài khoản quản trị đã được cập nhật.</span>
              </div>
            )}

            <div>
              <label htmlFor="admin-profile-name" className="block text-sm font-medium text-[#12161F]">
                Họ và tên
              </label>
              <input
                id="admin-profile-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="admin-profile-email" className="block text-sm font-medium text-[#12161F]">
                Địa chỉ email
              </label>
              <input
                id="admin-profile-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            {emailChanged && (
              <div className="rounded-md border border-amber-200 bg-amber-50/70 p-4">
                <div className="flex items-start gap-2.5">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" aria-hidden="true" />
                  <div className="flex-1">
                    <label
                      htmlFor="admin-profile-current-password"
                      className="block text-sm font-semibold text-[#92400E]"
                    >
                      Xác nhận mật khẩu hiện tại để đổi email
                    </label>
                    <p className="mt-0.5 text-xs text-[#92400E]">
                      Nhập mật khẩu quản trị hiện tại để xác thực thay đổi email đăng nhập.
                    </p>
                    <input
                      id="admin-profile-current-password"
                      type="password"
                      required
                      value={profileCurrentPassword}
                      onChange={(e) => setProfileCurrentPassword(e.target.value)}
                      placeholder="Nhập mật khẩu hiện tại"
                      className="mt-2.5 h-9 w-full rounded-md border border-amber-300 bg-white px-3 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="admin-profile-address"
                  className="block text-sm font-medium text-[#12161F]"
                >
                  Địa chỉ liên hệ
                </label>
                <input
                  id="admin-profile-address"
                  type="text"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Số nhà, đường, quận/huyện, tỉnh/thành phố"
                  className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-profile-dob"
                  className="block text-sm font-medium text-[#12161F]"
                >
                  Ngày sinh
                </label>
                <input
                  id="admin-profile-dob"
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
                disabled={savingProfile}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#12161F] px-5 text-sm font-medium text-white transition-colors hover:bg-[#1E293B] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {savingProfile && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>{savingProfile ? 'Đang lưu...' : 'Lưu thông tin'}</span>
              </button>
            </div>
          </form>
        </section>

        {/* Right Card: Change Admin Password */}
        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="flex items-start gap-3 border-b border-slate-200 px-6 py-4">
            <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-[#F8FAFC] text-[#1D4ED8]">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-display text-base font-bold text-[#12161F]">
                Đổi mật khẩu quản trị
              </h2>
              <p className="mt-0.5 text-xs text-[#64748B]">
                Thay đổi mật khẩu định kỳ để bảo vệ quyền điều hành toàn sàn AtelierBid.
              </p>
            </div>
          </div>

          <form onSubmit={handleChangePassword} className="space-y-4 p-6" noValidate>
            {passwordError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50/70 px-3.5 py-3 text-sm text-[#B91C1C]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{passwordError}</span>
              </div>
            )}

            {passwordSaved && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-md border border-emerald-200 bg-emerald-50/70 px-3.5 py-3 text-sm text-[#15803D]"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Mật khẩu quản trị của bạn đã được cập nhật thành công.</span>
              </div>
            )}

            <div>
              <label htmlFor="admin-sec-current" className="block text-sm font-medium text-[#12161F]">
                Mật khẩu hiện tại
              </label>
              <div className="relative mt-1.5">
                <Lock
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                  aria-hidden="true"
                />
                <input
                  id="admin-sec-current"
                  type={showCurrent ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Nhập mật khẩu hiện tại"
                  className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-10 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((prev) => !prev)}
                  aria-label={showCurrent ? 'Ẩn mật khẩu hiện tại' : 'Hiện mật khẩu hiện tại'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#64748B] hover:text-[#12161F]"
                >
                  {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="admin-sec-new" className="block text-sm font-medium text-[#12161F]">
                Mật khẩu mới
              </label>
              <div className="relative mt-1.5">
                <Lock
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                  aria-hidden="true"
                />
                <input
                  id="admin-sec-new"
                  type={showNew ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Tối thiểu 6 ký tự"
                  className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-10 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowNew((prev) => !prev)}
                  aria-label={showNew ? 'Ẩn mật khẩu mới' : 'Hiện mật khẩu mới'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#64748B] hover:text-[#12161F]"
                >
                  {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="admin-sec-confirm" className="block text-sm font-medium text-[#12161F]">
                Xác nhận mật khẩu mới
              </label>
              <div className="relative mt-1.5">
                <Lock
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                  aria-hidden="true"
                />
                <input
                  id="admin-sec-confirm"
                  type={showConfirm ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Nhập lại mật khẩu mới"
                  className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-10 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((prev) => !prev)}
                  aria-label={showConfirm ? 'Ẩn xác nhận mật khẩu' : 'Hiện xác nhận mật khẩu'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#64748B] hover:text-[#12161F]"
                >
                  {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end border-t border-slate-100 pt-4">
              <button
                type="submit"
                disabled={savingPassword}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#12161F] px-5 text-sm font-medium text-white transition-colors hover:bg-[#1E293B] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {savingPassword && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>{savingPassword ? 'Đang cập nhật...' : 'Cập nhật mật khẩu'}</span>
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
