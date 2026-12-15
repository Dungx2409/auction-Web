const express = require('express');
const bcrypt = require('bcryptjs');

const dataService = require('../services/dataService');
const userStore = require('../services/userStore');
const { requireAuth } = require('../middleware/auth');
const { serializeSelfUser, serializeProductCard } = require('../utils/serializer');
const { badRequest, conflict } = require('../utils/apiError');
const { buildWatchSet, applyWatchState, computeAuctionState } = require('./_helpers');

const router = express.Router();
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.use(requireAuth);

function buildRatingSummary(user) {
  const plus = Number(user?.ratingPlus || 0);
  const minus = Number(user?.ratingMinus || 0);
  const total = plus + minus;
  const percent = total > 0 ? Math.round((plus / total) * 100) : null;
  return { plus, minus, total, percent };
}

router.get('/overview', async (req, res) => {
  const user = req.currentUser;
  const [history, upgradeRequest, showUpgradeSuccessNotification] = await Promise.all([
    dataService.getRatingsReceivedByUser(user.id, { limit: 30 }),
    dataService.getUpgradeRequestByUser(user.id),
    dataService.hasUnseenUpgradeNotification(user.id),
  ]);

  res.json({
    success: true,
    user: serializeSelfUser(user),
    ratings: {
      summary: buildRatingSummary(user),
      history,
    },
    upgradeRequest,
    showUpgradeSuccessNotification: Boolean(showUpgradeSuccessNotification),
  });
});

router.patch('/profile', async (req, res) => {
  const user = req.currentUser;
  const name = String(req.body?.name ?? user.name ?? '').trim();
  const address = String(req.body?.address ?? user.address ?? '').trim();
  const rawEmail = req.body?.email !== undefined ? String(req.body.email).trim().toLowerCase() : user.email;
  const dateOfBirth =
    req.body?.dateOfBirth !== undefined
      ? req.body.dateOfBirth
        ? String(req.body.dateOfBirth).trim()
        : null
      : user.dateOfBirth;
  const currentPassword = String(req.body?.currentPassword || '');

  if (!name || name.length < 2) {
    throw badRequest('Họ và tên phải có ít nhất 2 ký tự.');
  }
  if (!address || address.length < 4) {
    throw badRequest('Vui lòng nhập địa chỉ hợp lệ.');
  }

  const updates = {
    name,
    address,
    dateOfBirth,
  };

  const currentEmailNormalized = String(user.email || '').trim().toLowerCase();
  if (rawEmail && rawEmail !== currentEmailNormalized) {
    if (!EMAIL_REGEX.test(rawEmail)) {
      throw badRequest('Địa chỉ email mới không hợp lệ.');
    }
    if (!currentPassword) {
      throw badRequest('Vui lòng nhập mật khẩu hiện tại để thay đổi email.');
    }
    const isPasswordValid = user.passwordHash
      ? await bcrypt.compare(currentPassword, user.passwordHash)
      : false;
    if (!isPasswordValid) {
      throw badRequest('Mật khẩu hiện tại không chính xác.');
    }
    const existing = await dataService.getUserByEmail(rawEmail);
    if (existing && String(existing.id) !== String(user.id)) {
      throw conflict('Email này đã được sử dụng bởi tài khoản khác.');
    }
    updates.email = rawEmail;
  }

  const updated = await userStore.updateUser(user.id, updates);
  updated.watchlistIds = req.watchlistProductIds || [];

  res.json({
    success: true,
    message: 'Cập nhật thông tin tài khoản thành công.',
    user: serializeSelfUser(updated),
  });
});

router.patch('/password', async (req, res) => {
  const user = req.currentUser;
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');
  const confirmPassword = String(req.body?.confirmPassword || '');

  if (!currentPassword || currentPassword.length > 128) {
    throw badRequest('Vui lòng nhập mật khẩu hiện tại hợp lệ.');
  }
  if (newPassword.length < 6 || newPassword.length > 128) {
    throw badRequest('Mật khẩu mới phải có từ 6 đến 128 ký tự.');
  }
  if (newPassword !== confirmPassword) {
    throw badRequest('Mật khẩu xác nhận không khớp.');
  }

  const isPasswordValid = user.passwordHash
    ? await bcrypt.compare(currentPassword, user.passwordHash)
    : false;
  if (!isPasswordValid) {
    throw badRequest('Mật khẩu hiện tại không chính xác.');
  }

  const passwordHash = await bcrypt.hash(newPassword, 10);
  await userStore.updateUser(user.id, { passwordHash });

  res.json({
    success: true,
    message: 'Đổi mật khẩu thành công.',
  });
});

router.get('/watchlist', async (req, res) => {
  const userId = req.currentUser.id;
  const rows = await dataService.getWatchlistForUser(userId);
  const items = rows.map((entry) => ({
    ...serializeProductCard(
      { ...(entry.product || entry), isWatching: true },
      { currentUserId: userId }
    ),
    addedAt: entry.addedAt || null,
  }));

  res.json({
    success: true,
    items,
  });
});

router.get('/bidding', async (req, res) => {
  const user = req.currentUser;
  const watchSet = buildWatchSet(req.watchlistProductIds);

  const [biddingRaw, winsRaw, history] = await Promise.all([
    dataService.getProductsByBidder(user.id),
    dataService.getProductsWonByBidder(user.id),
    dataService.getRatingsReceivedByUser(user.id, { limit: 30 }),
  ]);

  const activeBids = applyWatchState(biddingRaw, watchSet)
    .filter((product) => !computeAuctionState(product).auctionClosed)
    .map((product) =>
      serializeProductCard(
        {
          ...product,
          bidStatus: product.isWinning ? 'leading' : 'outbid',
        },
        { currentUserId: user.id }
      )
    );

  const wins = applyWatchState(winsRaw, watchSet).map((product) =>
    serializeProductCard(
      {
        ...product,
        auctionEnded: true,
      },
      { currentUserId: user.id }
    )
  );

  res.json({
    success: true,
    activeBids,
    wins,
    ratings: {
      summary: buildRatingSummary(user),
      history,
    },
  });
});

router.get('/upgrade-request', async (req, res) => {
  const [upgradeRequest, showUpgradeSuccessNotification] = await Promise.all([
    dataService.getUpgradeRequestByUser(req.currentUser.id),
    dataService.hasUnseenUpgradeNotification(req.currentUser.id),
  ]);

  res.json({
    success: true,
    upgradeRequest,
    showUpgradeSuccessNotification: Boolean(showUpgradeSuccessNotification),
  });
});

router.post('/upgrade-request', async (req, res) => {
  try {
    const request = await dataService.createUpgradeRequest(req.currentUser.id);
    res.status(201).json({
      success: true,
      message: 'Đã gửi yêu cầu nâng cấp tài khoản người bán. Vui lòng chờ quản trị viên phê duyệt.',
      upgradeRequest: request,
    });
  } catch (err) {
    throw badRequest(err.message || 'Không thể gửi yêu cầu nâng cấp.');
  }
});

router.post('/upgrade-notification/seen', async (req, res) => {
  const updated = await dataService.markUpgradeNotificationSeen(req.currentUser.id);
  res.json({
    success: true,
    marked: Boolean(updated),
  });
});

module.exports = router;
