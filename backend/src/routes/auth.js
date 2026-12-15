const express = require('express');
const bcrypt = require('bcryptjs');

const config = require('../config');
const dataService = require('../services/dataService');
const userStore = require('../services/userStore');
const otpService = require('../services/otpService');
const mailer = require('../services/mailer');
const { verifyRecaptcha } = require('../services/recaptcha');
const { setAuthCookies, clearAuthCookies } = require('../utils/jwt');
const { serializeSelfUser } = require('../utils/serializer');
const { badRequest, unauthorized, forbidden, conflict } = require('../utils/apiError');
const { authLimiter, otpLimiter } = require('../middleware/rateLimit');

const router = express.Router();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_PASSWORD_LENGTH = 128;

router.get('/me', (req, res) => {
  res.json({
    success: true,
    user: req.currentUser ? serializeSelfUser(req.currentUser) : null,
  });
});

router.post('/login', authLimiter, async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const remember = Boolean(req.body?.remember);

  if (!email || !password) {
    throw badRequest('Vui lòng nhập đầy đủ email và mật khẩu.');
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    throw unauthorized('Email hoặc mật khẩu không chính xác.', { code: 'INVALID_CREDENTIALS' });
  }

  const user = await dataService.getUserByEmail(email);
  if (!user || !user.passwordHash) {
    throw unauthorized('Email hoặc mật khẩu không chính xác.', { code: 'INVALID_CREDENTIALS' });
  }

  const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
  if (!isPasswordValid) {
    throw unauthorized('Email hoặc mật khẩu không chính xác.', { code: 'INVALID_CREDENTIALS' });
  }

  if (String(user.status || '').toLowerCase() === 'banned') {
    throw forbidden('Tài khoản của bạn đã bị tạm khóa. Vui lòng liên hệ quản trị viên.', {
      code: 'ACCOUNT_BANNED',
    });
  }

  const watchlistIds = await dataService.getWatchlistProductIds(user.id);
  user.watchlistIds = watchlistIds;

  setAuthCookies(res, user, { remember });

  res.json({
    success: true,
    user: serializeSelfUser(user),
  });
});

router.post('/logout', (req, res) => {
  clearAuthCookies(res);
  res.json({ success: true });
});

router.post('/register', authLimiter, async (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const address = String(req.body?.address || '').trim();
  const dateOfBirth = req.body?.dateOfBirth ? String(req.body.dateOfBirth).trim() : null;
  const password = String(req.body?.password || '');
  const confirmPassword = String(req.body?.confirmPassword || '');
  const captchaToken = String(req.body?.captchaToken || '').trim();

  if (!name || name.length < 2) {
    throw badRequest('Vui lòng nhập họ và tên hợp lệ (ít nhất 2 ký tự).');
  }
  if (!email || !EMAIL_REGEX.test(email)) {
    throw badRequest('Vui lòng nhập địa chỉ email hợp lệ.');
  }
  if (!address || address.length < 4) {
    throw badRequest('Vui lòng nhập địa chỉ liên hệ.');
  }
  if (password.length < 6 || password.length > MAX_PASSWORD_LENGTH) {
    throw badRequest(`Mật khẩu phải có từ 6 đến ${MAX_PASSWORD_LENGTH} ký tự.`);
  }
  if (password !== confirmPassword) {
    throw badRequest('Mật khẩu xác nhận không khớp.');
  }

  const captchaResult = await verifyRecaptcha(captchaToken, req.ip);
  if (!captchaResult?.success) {
    throw badRequest(captchaResult?.error || 'Xác thực reCAPTCHA thất bại.', {
      code: 'RECAPTCHA_FAILED',
    });
  }

  const existingUser = await dataService.getUserByEmail(email);
  if (existingUser) {
    throw conflict('Email này đã được đăng ký. Vui lòng sử dụng email khác.', {
      code: 'EMAIL_EXISTS',
    });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const session = otpService.createSession({
    purpose: 'register',
    payload: {
      name,
      email,
      address,
      dateOfBirth: dateOfBirth || null,
      passwordHash,
    },
  });

  if (!config.isProduction) {
    console.log(`[auth:otp:register] email=${email} otp=${session.otp}`);
  }

  let mailResult = { skipped: true };
  try {
    mailResult = await mailer.sendOtpEmail({
      to: email,
      otp: session.otp,
      name,
      expiresAt: session.expiresAt,
    });
  } catch (err) {
    console.error('[auth:register] sendOtpEmail failed:', err.message);
    mailResult = { skipped: true, error: err.message };
  }

  res.status(201).json({
    success: true,
    registrationId: session.id,
    email,
    expiresAt: session.expiresAt,
    mailSkipped: Boolean(mailResult?.skipped),
  });
});

router.post('/verify-otp', otpLimiter, async (req, res) => {
  const registrationId = String(req.body?.registrationId || '').trim();
  const otp = String(req.body?.otp || '').trim();

  if (!registrationId || !otp) {
    throw badRequest('Vui lòng nhập mã xác minh OTP.');
  }

  const verification = otpService.verifySessionOtp(registrationId, otp, {
    expectedPurpose: 'register',
  });
  if (!verification.success) {
    throw badRequest(verification.error || 'Mã OTP không hợp lệ.', { code: 'INVALID_OTP' });
  }

  const { name, email, address, dateOfBirth, passwordHash } = verification.payload;
  const existing = await dataService.getUserByEmail(email);
  if (existing) {
    throw conflict('Email này đã được đăng ký trước đó.', { code: 'EMAIL_EXISTS' });
  }

  const user = await userStore.createUser({
    name,
    email,
    address,
    dateOfBirth,
    passwordHash,
    role: 'bidder',
  });
  user.watchlistIds = [];

  setAuthCookies(res, user, { remember: false });

  res.status(201).json({
    success: true,
    user: serializeSelfUser(user),
  });
});

router.post('/resend-otp', otpLimiter, async (req, res) => {
  const sessionId = String(req.body?.sessionId || '').trim();
  const purpose = req.body?.purpose ? String(req.body.purpose).trim() : null;

  if (!sessionId) {
    throw badRequest('Thiếu mã phiên xác minh.');
  }

  const result = otpService.resendSessionOtp(sessionId, purpose);
  if (!result.success) {
    throw badRequest(result.error || 'Không thể gửi lại mã OTP.', {
      code: 'OTP_RESEND_FAILED',
      details: result.retryAfterSeconds ? { retryAfterSeconds: result.retryAfterSeconds } : null,
    });
  }

  const payload = result.payload || {};
  const actualPurpose = result.purpose || purpose;
  if (!config.isProduction) {
    console.log(
      `[auth:otp:resend] purpose=${actualPurpose || 'unknown'} email=${payload.email} otp=${result.otp}`
    );
  }

  let mailResult = { skipped: true };
  try {
    if (actualPurpose === 'reset_password') {
      mailResult = await mailer.sendPasswordResetOtpEmail({
        to: payload.email,
        otp: result.otp,
        name: payload.name,
        expiresAt: result.expiresAt,
      });
    } else {
      mailResult = await mailer.sendOtpEmail({
        to: payload.email,
        otp: result.otp,
        name: payload.name,
        expiresAt: result.expiresAt,
      });
    }
  } catch (err) {
    console.error('[auth:resend-otp] mailer error:', err.message);
    mailResult = { skipped: true, error: err.message };
  }

  res.json({
    success: true,
    expiresAt: result.expiresAt,
    mailSkipped: Boolean(mailResult?.skipped),
  });
});

router.post('/forgot-password', authLimiter, async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email || !EMAIL_REGEX.test(email)) {
    throw badRequest('Vui lòng nhập địa chỉ email hợp lệ.');
  }

  const user = await dataService.getUserByEmail(email);
  if (!user) {
    throw badRequest('Không tìm thấy tài khoản nào khớp với email này.');
  }
  if (String(user.status || '').toLowerCase() === 'banned') {
    throw badRequest('Tài khoản này đang bị tạm khóa. Vui lòng liên hệ quản trị viên.');
  }

  const session = otpService.createSession({
    purpose: 'reset_password',
    payload: {
      userId: user.id,
      email: user.email,
      name: user.name,
    },
  });

  if (!config.isProduction) {
    console.log(`[auth:otp:reset_password] email=${user.email} otp=${session.otp}`);
  }

  let mailResult = { skipped: true };
  try {
    mailResult = await mailer.sendPasswordResetOtpEmail({
      to: user.email,
      otp: session.otp,
      name: user.name,
      expiresAt: session.expiresAt,
    });
  } catch (err) {
    console.error('[auth:forgot-password] sendPasswordResetOtpEmail failed:', err.message);
    mailResult = { skipped: true, error: err.message };
  }

  res.json({
    success: true,
    resetSessionId: session.id,
    email: user.email,
    expiresAt: session.expiresAt,
    mailSkipped: Boolean(mailResult?.skipped),
  });
});

router.post('/reset-password', otpLimiter, async (req, res) => {
  const resetSessionId = String(req.body?.resetSessionId || '').trim();
  const otp = String(req.body?.otp || '').trim();
  const newPassword = String(req.body?.newPassword || '');
  const confirmPassword = String(req.body?.confirmPassword || '');

  if (!resetSessionId || !otp) {
    throw badRequest('Vui lòng nhập mã OTP đặt lại mật khẩu.');
  }
  if (newPassword.length < 6 || newPassword.length > MAX_PASSWORD_LENGTH) {
    throw badRequest(`Mật khẩu mới phải có từ 6 đến ${MAX_PASSWORD_LENGTH} ký tự.`);
  }
  if (newPassword !== confirmPassword) {
    throw badRequest('Mật khẩu xác nhận không khớp.');
  }

  const verification = otpService.verifySessionOtp(resetSessionId, otp, {
    expectedPurpose: 'reset_password',
  });
  if (!verification.success) {
    throw badRequest(verification.error || 'Mã OTP không hợp lệ.', { code: 'INVALID_OTP' });
  }

  const { userId } = verification.payload;
  const passwordHash = await bcrypt.hash(newPassword, 10);
  const updated = await dataService.updateUserPassword(userId, passwordHash);
  if (!updated) {
    throw badRequest('Không thể cập nhật mật khẩu cho tài khoản này.');
  }

  res.json({
    success: true,
    message: 'Đặt lại mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới.',
  });
});

module.exports = router;
