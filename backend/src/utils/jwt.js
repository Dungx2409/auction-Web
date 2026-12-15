const jwt = require('jsonwebtoken');
const config = require('../config');

const ACCESS_COOKIE_NAME = 'auction_access_token';
const REFRESH_COOKIE_NAME = 'auction_refresh_token';

function signAccessToken(user) {
  return jwt.sign(
    {
      sub: String(user.id),
      role: user.role,
      type: 'access',
    },
    config.jwt.accessSecret,
    { expiresIn: config.jwt.accessExpiresIn }
  );
}

function signRefreshToken(user, { remember = false } = {}) {
  return jwt.sign(
    {
      sub: String(user.id),
      remember: Boolean(remember),
      type: 'refresh',
    },
    config.jwt.refreshSecret,
    {
      expiresIn: remember
        ? config.jwt.rememberRefreshExpiresIn
        : config.jwt.refreshExpiresIn,
    }
  );
}

function verifyAccessToken(token) {
  try {
    const payload = jwt.verify(token, config.jwt.accessSecret);
    if (payload?.type !== 'access') return null;
    return payload;
  } catch {
    return null;
  }
}

function verifyRefreshToken(token) {
  try {
    const payload = jwt.verify(token, config.jwt.refreshSecret);
    if (payload?.type !== 'refresh') return null;
    return payload;
  } catch {
    return null;
  }
}

function buildCookieOptions(maxAgeMs) {
  return {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: 'lax',
    path: '/',
    ...(maxAgeMs ? { maxAge: maxAgeMs } : {}),
  };
}

function setAuthCookies(res, user, { remember = false } = {}) {
  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user, { remember });

  const accessMaxAge = 2 * 60 * 60 * 1000; // 2 hours
  const refreshMaxAge = remember
    ? 30 * 24 * 60 * 60 * 1000
    : 7 * 24 * 60 * 60 * 1000;

  res.cookie(ACCESS_COOKIE_NAME, accessToken, buildCookieOptions(accessMaxAge));
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, buildCookieOptions(refreshMaxAge));
  // Clear legacy insecure cookie if present
  res.clearCookie('userId', { path: '/' });
}

function clearAuthCookies(res) {
  const opts = {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: 'lax',
    path: '/',
  };
  res.clearCookie(ACCESS_COOKIE_NAME, opts);
  res.clearCookie(REFRESH_COOKIE_NAME, opts);
  res.clearCookie('userId', { path: '/' });
}

module.exports = {
  ACCESS_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  setAuthCookies,
  clearAuthCookies,
};
