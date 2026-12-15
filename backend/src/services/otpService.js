const crypto = require('crypto');

const OTP_LIFETIME_MS = 10 * 60 * 1000; // 10 minutes
const RESEND_COOLDOWN_MS = 45 * 1000; // 45 seconds
const MAX_ATTEMPTS = 5;

const store = new Map();

function generateOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

function purgeExpired() {
  const now = Date.now();
  for (const [key, item] of store.entries()) {
    if (now > item.expiresAt) {
      store.delete(key);
    }
  }
}

setInterval(purgeExpired, 5 * 60 * 1000).unref();

function createSession({ purpose = 'register', payload }) {
  purgeExpired();
  const id = crypto.randomUUID();
  const otp = generateOtp();
  const now = Date.now();
  const expiresAt = now + OTP_LIFETIME_MS;

  store.set(id, {
    id,
    purpose,
    otp,
    payload,
    attempts: 0,
    createdAt: now,
    lastSentAt: now,
    expiresAt,
  });

  return { id, otp, expiresAt };
}

function getSession(id, expectedPurpose = null) {
  if (!id) return null;
  const item = store.get(id);
  if (!item) return null;
  if (Date.now() > item.expiresAt) {
    store.delete(id);
    return null;
  }
  if (expectedPurpose && item.purpose !== expectedPurpose) {
    return null;
  }
  return item;
}

function resendSessionOtp(id, expectedPurpose = null) {
  const item = getSession(id, expectedPurpose);
  if (!item) {
    return { success: false, error: 'Phiên xác minh đã hết hạn hoặc không tồn tại.' };
  }
  const now = Date.now();
  const elapsed = now - item.lastSentAt;
  if (elapsed < RESEND_COOLDOWN_MS) {
    const waitSeconds = Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000);
    return {
      success: false,
      error: `Vui lòng đợi ${waitSeconds} giây trước khi yêu cầu gửi lại mã OTP.`,
      retryAfterSeconds: waitSeconds,
    };
  }

  item.otp = generateOtp();
  item.attempts = 0;
  item.lastSentAt = now;
  item.expiresAt = now + OTP_LIFETIME_MS;

  return {
    success: true,
    id: item.id,
    purpose: item.purpose,
    otp: item.otp,
    expiresAt: item.expiresAt,
    payload: item.payload,
  };
}

function verifySessionOtp(id, otp, { expectedPurpose = null, consume = true } = {}) {
  const item = getSession(id, expectedPurpose);
  if (!item) {
    return { success: false, error: 'Mã xác minh đã hết hạn hoặc không tồn tại.' };
  }

  if (item.attempts >= MAX_ATTEMPTS) {
    store.delete(id);
    return {
      success: false,
      error: 'Bạn đã nhập sai OTP quá số lần cho phép. Vui lòng yêu cầu mã mới.',
    };
  }

  const normalizedOtp = String(otp || '').trim();
  if (!normalizedOtp || item.otp !== normalizedOtp) {
    item.attempts += 1;
    const remaining = Math.max(0, MAX_ATTEMPTS - item.attempts);
    if (remaining === 0) {
      store.delete(id);
      return {
        success: false,
        error: 'Mã OTP không chính xác. Phiên xác minh đã bị hủy do nhập sai quá nhiều lần.',
      };
    }
    return {
      success: false,
      error: `Mã OTP không chính xác. Còn ${remaining} lần thử.`,
    };
  }

  const payload = item.payload;
  if (consume) {
    store.delete(id);
  }
  return { success: true, payload };
}

module.exports = {
  createSession,
  getSession,
  resendSessionOtp,
  verifySessionOtp,
};
