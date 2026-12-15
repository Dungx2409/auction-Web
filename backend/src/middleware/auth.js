const dataService = require('../services/dataService');
const {
  ACCESS_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  verifyAccessToken,
  verifyRefreshToken,
  setAuthCookies,
  clearAuthCookies,
} = require('../utils/jwt');
const { resolveRoles } = require('../utils/format');
const { unauthorized, forbidden } = require('../utils/apiError');

async function attachUser(req, res, next) {
  try {
    req.currentUser = null;
    req.watchlistProductIds = [];

    const accessToken = req.cookies?.[ACCESS_COOKIE_NAME];
    const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME];

    let userId = null;
    let needsRefresh = false;
    let rememberFlag = false;

    if (accessToken) {
      const payload = verifyAccessToken(accessToken);
      if (payload?.sub) {
        userId = payload.sub;
      }
    }

    if (!userId && refreshToken) {
      const refreshPayload = verifyRefreshToken(refreshToken);
      if (refreshPayload?.sub) {
        userId = refreshPayload.sub;
        needsRefresh = true;
        rememberFlag = Boolean(refreshPayload.remember);
      } else {
        clearAuthCookies(res);
      }
    }

    if (!userId) {
      return next();
    }

    const numericId = Number(userId);
    const lookupId = Number.isNaN(numericId) ? userId : numericId;
    const user = await dataService.getUserById(lookupId);

    if (!user) {
      clearAuthCookies(res);
      return next();
    }

    // Block banned users immediately even with a valid token
    if (String(user.status || '').toLowerCase() === 'banned') {
      clearAuthCookies(res);
      req.bannedUserBlocked = true;
      return next();
    }

    if (needsRefresh) {
      setAuthCookies(res, user, { remember: rememberFlag });
    }

    const watchlistProductIds = await dataService.getWatchlistProductIds(user.id);
    user.watchlistIds = watchlistProductIds;
    req.currentUser = user;
    req.watchlistProductIds = watchlistProductIds;

    return next();
  } catch (error) {
    return next(error);
  }
}

function requireAuth(req, res, next) {
  if (req.bannedUserBlocked) {
    return next(
      forbidden('Tài khoản của bạn đã bị tạm khóa. Vui lòng liên hệ quản trị viên.', {
        code: 'ACCOUNT_BANNED',
      })
    );
  }
  if (!req.currentUser?.id) {
    return next(unauthorized('Vui lòng đăng nhập để thực hiện thao tác này.', { code: 'UNAUTHORIZED' }));
  }
  return next();
}

function requireRole(...allowedRoles) {
  const normalizedAllowed = allowedRoles.map((r) => String(r).toLowerCase());
  return (req, res, next) => {
    if (req.bannedUserBlocked) {
      return next(
        forbidden('Tài khoản của bạn đã bị tạm khóa. Vui lòng liên hệ quản trị viên.', {
          code: 'ACCOUNT_BANNED',
        })
      );
    }
    if (!req.currentUser?.id) {
      return next(unauthorized('Vui lòng đăng nhập để tiếp tục.', { code: 'UNAUTHORIZED' }));
    }
    const userRoles = resolveRoles(req.currentUser);
    const hasAccess = userRoles.some((role) => normalizedAllowed.includes(role));
    if (!hasAccess) {
      return next(forbidden('Bạn không có quyền thực hiện thao tác này.', { code: 'FORBIDDEN' }));
    }
    return next();
  };
}

module.exports = {
  attachUser,
  requireAuth,
  requireRole,
};
