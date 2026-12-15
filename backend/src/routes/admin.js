const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const dataService = require('../services/dataService');
const userStore = require('../services/userStore');
const mailer = require('../services/mailer');
const { requireAuth, requireRole } = require('../middleware/auth');
const { serializeAdminUser, serializeProductCard } = require('../utils/serializer');
const { badRequest, forbidden, notFound } = require('../utils/apiError');
const { computeAuctionState } = require('./_helpers');

const router = express.Router();

router.use(requireAuth, requireRole('admin'));

function parsePositiveId(value, label = 'ID') {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    throw badRequest(`${label} không hợp lệ.`);
  }
  return numeric;
}

function generateSecurePassword(length = 12) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

function getEffectiveStatus(product) {
  const status = String(product.status || '').toLowerCase();
  if (status === 'active' && computeAuctionState(product).auctionClosed) {
    return 'ended';
  }
  return status;
}

router.get('/overview', async (req, res) => {
  const [
    users,
    upgradeRequestCounts,
    settings,
    recentProductsResult,
    activeProductsResult,
    endedProductsResult,
    removedProductsResult,
    upgradeRequests,
    categoriesForAdmin,
    parentCategories,
  ] = await Promise.all([
    dataService.getUsers(),
    dataService.getUpgradeRequestCounts(),
    dataService.getSettings(),
    dataService.getAdminProducts({ page: 1, limit: 10 }),
    dataService.getAdminProducts({ status: 'active', page: 1, limit: 1 }),
    dataService.getAdminProducts({ status: 'ended', page: 1, limit: 1 }),
    dataService.getAdminProducts({ status: 'removed', page: 1, limit: 1 }),
    dataService.getAllUpgradeRequests({ status: 'all', limit: 50 }),
    dataService.getCategoriesForAdmin(),
    dataService.getParentCategories(),
  ]);

  const userCounts = {
    total: users.length,
    bidder: 0,
    seller: 0,
    admin: 0,
    active: 0,
    banned: 0,
  };

  for (const u of users) {
    const role = String(u.role || '').toLowerCase();
    const status = String(u.status || 'active').toLowerCase();
    if (Object.prototype.hasOwnProperty.call(userCounts, role)) {
      userCounts[role] += 1;
    }
    if (status === 'banned') {
      userCounts.banned += 1;
    } else {
      userCounts.active += 1;
    }
  }

  const totalCategories = (categoriesForAdmin || []).reduce(
    (sum, cat) => sum + 1 + (cat.children?.length || 0),
    0
  );

  const recentProducts = (recentProductsResult?.products || []).map((p) =>
    serializeProductCard(p, { currentUserId: req.currentUser.id })
  );

  const stats = {
    totalUsers: userCounts.total,
    totalProducts: Number(recentProductsResult?.total || 0),
    activeProducts: Number(activeProductsResult?.total || 0),
    endedProducts: Number(endedProductsResult?.total || 0),
    removedProducts: Number(removedProductsResult?.total || 0),
    totalCategories,
    pendingUpgrades: Number(upgradeRequestCounts?.pending || 0),
  };

  res.json({
    success: true,
    stats,
    userCounts,
    upgradeRequestCounts,
    settings,
    recentProducts,
    upgradeRequests,
    categoriesForAdmin,
    parentCategories,
  });
});

// ========== Categories ==========
router.get('/categories', async (req, res) => {
  const [categories, parentCategories, flatCategories] = await Promise.all([
    dataService.getCategoriesForAdmin(),
    dataService.getParentCategories(),
    dataService.getAllCategoriesFlat(),
  ]);

  res.json({
    success: true,
    categories,
    parentCategories,
    flatCategories,
  });
});

router.post('/categories', async (req, res) => {
  const { name, parentId, description } = req.body || {};
  try {
    const category = await dataService.createCategory({
      name,
      parentId: parentId || null,
      description: description || '',
    });
    res.status(201).json({
      success: true,
      message: 'Tạo danh mục thành công.',
      category,
    });
  } catch (err) {
    throw badRequest(err.message || 'Không thể tạo danh mục.');
  }
});

router.put('/categories/:id', async (req, res) => {
  const categoryId = parsePositiveId(req.params.id, 'Mã danh mục');
  const { name, parentId, description } = req.body || {};
  try {
    const category = await dataService.updateCategory(categoryId, {
      name,
      parentId: parentId === '' ? null : parentId,
      description,
    });
    res.json({
      success: true,
      message: 'Cập nhật danh mục thành công.',
      category,
    });
  } catch (err) {
    throw badRequest(err.message || 'Không thể cập nhật danh mục.');
  }
});

router.delete('/categories/:id', async (req, res) => {
  const categoryId = parsePositiveId(req.params.id, 'Mã danh mục');
  try {
    const result = await dataService.deleteCategory(categoryId);
    res.json({
      success: true,
      message: `Đã xóa danh mục "${result.deletedName}".`,
      ...result,
    });
  } catch (err) {
    throw badRequest(err.message || 'Không thể xóa danh mục.');
  }
});

// ========== Products ==========
router.get('/products', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : 'all';
  const categoryId = req.query.categoryId || req.query.category || undefined;
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);

  const result = await dataService.getAdminProducts({
    q,
    status,
    categoryId,
    page,
    limit,
  });

  const products = (result.products || []).map((p) =>
    serializeProductCard(p, { currentUserId: req.currentUser.id })
  );

  res.json({
    success: true,
    products,
    total: Number(result.total || 0),
    page: Number(result.page || page),
    totalPages: Number(result.totalPages || 0),
    limit: Number(result.limit || limit),
  });
});

router.post('/products/:id/remove', async (req, res) => {
  const productId = parsePositiveId(req.params.id, 'Mã sản phẩm');
  const removed = await dataService.removeProduct(productId);
  if (!removed) {
    throw notFound('Không tìm thấy sản phẩm.');
  }
  res.json({
    success: true,
    message: 'Đã gỡ sản phẩm khỏi hệ thống.',
  });
});

router.post('/products/:id/restore', async (req, res) => {
  const productId = parsePositiveId(req.params.id, 'Mã sản phẩm');
  const nextStatus = req.body?.status === 'draft' ? 'draft' : 'active';
  const restored = await dataService.restoreProduct(productId, nextStatus);
  if (!restored) {
    throw notFound('Không tìm thấy sản phẩm.');
  }
  res.json({
    success: true,
    message: 'Đã khôi phục sản phẩm thành công.',
  });
});

// ========== Users ==========
router.get('/users', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const roleFilter =
    typeof req.query.role === 'string' ? req.query.role.trim().toLowerCase() : 'all';
  const statusFilter =
    typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : 'all';

  let users = await dataService.getUsers();
  if (q) {
    users = users.filter(
      (u) =>
        String(u.name || '').toLowerCase().includes(q) ||
        String(u.email || '').toLowerCase().includes(q)
    );
  }
  if (roleFilter && roleFilter !== 'all') {
    users = users.filter((u) => String(u.role || '').toLowerCase() === roleFilter);
  }
  if (statusFilter && statusFilter !== 'all') {
    users = users.filter(
      (u) => String(u.status || 'active').toLowerCase() === statusFilter
    );
  }

  res.json({
    success: true,
    users: users.map(serializeAdminUser),
    total: users.length,
  });
});

router.get('/users/:id/products', async (req, res) => {
  const userId = parsePositiveId(req.params.id, 'Mã người dùng');
  const user = await dataService.getUserById(userId);
  if (!user) {
    throw notFound('Không tìm thấy người dùng.');
  }

  const [sellerProductsRaw, biddingProductsRaw] = await Promise.all([
    dataService.getProductsBySeller(user.id),
    dataService.getProductsByBidder(user.id),
  ]);

  const sellerProducts = (sellerProductsRaw || []).map((p) => ({
    ...serializeProductCard(p, { currentUserId: req.currentUser.id }),
    effectiveStatus: getEffectiveStatus(p),
  }));

  const biddingProducts = (biddingProductsRaw || []).map((p) => ({
    ...serializeProductCard(p, { currentUserId: req.currentUser.id }),
    effectiveStatus: getEffectiveStatus(p),
  }));

  res.json({
    success: true,
    user: serializeAdminUser(user),
    sellerProducts,
    biddingProducts,
  });
});

router.post('/users/:id/ban', async (req, res) => {
  const userId = parsePositiveId(req.params.id, 'Mã người dùng');
  if (String(userId) === String(req.currentUser.id)) {
    throw badRequest('Bạn không thể tự khóa tài khoản của chính mình.');
  }

  const user = await dataService.getUserById(userId);
  if (!user) {
    throw notFound('Không tìm thấy người dùng.');
  }
  if (String(user.role || '').toLowerCase() === 'admin') {
    throw forbidden('Không thể khóa tài khoản quản trị viên khác.');
  }

  const updated = await userStore.updateUser(userId, { status: 'banned' });
  res.json({
    success: true,
    message: `Đã khóa tài khoản ${updated.name}.`,
    user: serializeAdminUser(updated),
  });
});

router.post('/users/:id/unban', async (req, res) => {
  const userId = parsePositiveId(req.params.id, 'Mã người dùng');
  const user = await dataService.getUserById(userId);
  if (!user) {
    throw notFound('Không tìm thấy người dùng.');
  }

  const updated = await userStore.updateUser(userId, { status: 'active' });
  res.json({
    success: true,
    message: `Đã mở khóa tài khoản ${updated.name}.`,
    user: serializeAdminUser(updated),
  });
});

router.post('/users/:id/reset-password', async (req, res) => {
  const userId = parsePositiveId(req.params.id, 'Mã người dùng');
  const user = await dataService.getUserById(userId);
  if (!user) {
    throw notFound('Không tìm thấy người dùng.');
  }

  const newPassword = generateSecurePassword(12);
  const passwordHash = await bcrypt.hash(newPassword, 10);
  await dataService.updateUserPassword(user.id, passwordHash);

  let mailResult = { skipped: true };
  if (user.email) {
    try {
      mailResult = await mailer.sendPasswordResetEmail({
        to: user.email,
        userName: user.name,
        newPassword,
      });
    } catch (err) {
      console.error('[admin:reset-password] sendPasswordResetEmail failed:', err.message);
      mailResult = { skipped: true, error: err.message };
    }
  }

  res.json({
    success: true,
    message: mailResult?.skipped
      ? `Đã đặt lại mật khẩu cho ${user.name} (SMTP chưa cấu hình nên email chưa được gửi).`
      : `Đã đặt lại mật khẩu và gửi email tới ${user.email}.`,
    mailSkipped: Boolean(mailResult?.skipped),
  });
});

// ========== Upgrade Requests ==========
router.get('/upgrade-requests', async (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : 'all';
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);

  const [requests, counts] = await Promise.all([
    dataService.getAllUpgradeRequests({ status, limit }),
    dataService.getUpgradeRequestCounts(),
  ]);

  res.json({
    success: true,
    requests,
    counts,
  });
});

router.post('/upgrade-requests/:id/approve', async (req, res) => {
  const requestId = parsePositiveId(req.params.id, 'Mã yêu cầu');
  const note = String(req.body?.note || '').trim().slice(0, 500);
  try {
    const request = await dataService.approveUpgradeRequest(requestId, note);
    res.json({
      success: true,
      message: 'Đã phê duyệt yêu cầu nâng cấp người bán.',
      request,
    });
  } catch (err) {
    throw badRequest(err.message || 'Không thể phê duyệt yêu cầu.');
  }
});

router.post('/upgrade-requests/:id/reject', async (req, res) => {
  const requestId = parsePositiveId(req.params.id, 'Mã yêu cầu');
  const note = String(req.body?.note || '').trim().slice(0, 500);
  try {
    const request = await dataService.rejectUpgradeRequest(requestId, note);
    res.json({
      success: true,
      message: 'Đã từ chối yêu cầu nâng cấp.',
      request,
    });
  } catch (err) {
    throw badRequest(err.message || 'Không thể từ chối yêu cầu.');
  }
});

// ========== Settings ==========
router.get('/settings', async (req, res) => {
  const settings = await dataService.getSettings();
  res.json({
    success: true,
    settings,
  });
});

router.patch('/settings', async (req, res) => {
  const triggerMinutes = Number(req.body?.triggerMinutes);
  const extendMinutes = Number(req.body?.extendMinutes);

  if (!Number.isInteger(triggerMinutes) || triggerMinutes < 1 || triggerMinutes > 120) {
    throw badRequest('Thời gian kích hoạt gia hạn (triggerMinutes) phải là số nguyên từ 1 đến 120 phút.');
  }
  if (!Number.isInteger(extendMinutes) || extendMinutes < 1 || extendMinutes > 120) {
    throw badRequest('Thời gian gia hạn thêm (extendMinutes) phải là số nguyên từ 1 đến 120 phút.');
  }

  const settings = await dataService.updateSettings({
    triggerMinutes,
    extendMinutes,
  });

  res.json({
    success: true,
    message: 'Cập nhật cấu hình tự động gia hạn thành công.',
    settings,
  });
});

module.exports = router;
