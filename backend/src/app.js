const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');

const config = require('./config');
const dataService = require('./services/dataService');
const { apiLimiter } = require('./middleware/rateLimit');
const { attachUser, requireAuth } = require('./middleware/auth');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const { resolveRoles } = require('./utils/format');
const apiRouter = require('./routes');

const app = express();

app.set('trust proxy', 1);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

app.use(
  cors({
    origin: config.corsOrigins,
    credentials: true,
  })
);

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const ALLOWED_ORIGIN_SET = new Set(config.corsOrigins);

function extractOrigin(headerValue) {
  if (!headerValue) return null;
  try {
    return new URL(String(headerValue)).origin;
  } catch {
    return null;
  }
}

function csrfOriginGuard(req, res, next) {
  if (!MUTATING_METHODS.has(req.method)) {
    return next();
  }

  const originHeader = req.get('origin');
  const refererHeader = req.get('referer');
  const sourceOrigin = extractOrigin(originHeader) || extractOrigin(refererHeader);

  if (!sourceOrigin) {
    return next();
  }

  const host = req.get('host');
  const sameOrigin = host ? `${req.protocol}://${host}` : null;
  if (ALLOWED_ORIGIN_SET.has(sourceOrigin) || (sameOrigin && sourceOrigin === sameOrigin)) {
    return next();
  }

  return res.status(403).json({
    success: false,
    error: 'Yêu cầu bị từ chối do nguồn gốc không hợp lệ.',
    code: 'CSRF_ORIGIN_DENIED',
  });
}

function applyStaticUploadSecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
}

// Public product catalog images (hardened headers, dotfiles ignored)
app.use(
  '/uploads/products',
  express.static(path.join(config.uploadsDir, 'products'), {
    dotfiles: 'ignore',
    setHeaders: (res) => {
      applyStaticUploadSecurityHeaders(res);
    },
  })
);

// Private order payment invoices & shipment proofs (restricted to order participants & admins)
app.use('/uploads/invoices', attachUser, requireAuth, async (req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return res.status(405).json({ success: false, error: 'Method Not Allowed', code: 'METHOD_NOT_ALLOWED' });
  }

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(req.path || '');
  } catch {
    return res.status(400).json({ success: false, error: 'Đường dẫn tệp không hợp lệ.', code: 'INVALID_PATH' });
  }

  if (!decodedPath || decodedPath.includes('\0')) {
    return res.status(400).json({ success: false, error: 'Đường dẫn tệp không hợp lệ.', code: 'INVALID_PATH' });
  }

  const relativePath = decodedPath.replace(/^\/+/, '');
  const segments = relativePath.split('/').filter(Boolean);
  if (segments.length < 2) {
    return res.status(404).json({ success: false, error: 'Không tìm thấy tệp.', code: 'NOT_FOUND' });
  }

  const orderMatch = /^(?:order_)?(\d+)$/.exec(segments[0]);
  if (!orderMatch) {
    return res.status(404).json({ success: false, error: 'Không tìm thấy tệp.', code: 'NOT_FOUND' });
  }

  const orderId = Number(orderMatch[1]);
  try {
    const order = await dataService.getOrderById(orderId, { chatLimit: 1 });
    if (!order) {
      return res.status(404).json({ success: false, error: 'Không tìm thấy đơn hàng.', code: 'NOT_FOUND' });
    }

    const userId = String(req.currentUser.id);
    const roles = resolveRoles(req.currentUser);
    const isAllowed =
      roles.includes('admin') ||
      String(order.buyerId || '') === userId ||
      String(order.sellerId || '') === userId;

    if (!isAllowed) {
      return res.status(403).json({
        success: false,
        error: 'Bạn không có quyền xem chứng từ của đơn hàng này.',
        code: 'FORBIDDEN',
      });
    }

    const invoicesRoot = path.resolve(config.uploadsDir, 'invoices');
    const resolvedTarget = path.resolve(invoicesRoot, relativePath);
    if (!resolvedTarget.startsWith(`${invoicesRoot}${path.sep}`)) {
      return res.status(400).json({ success: false, error: 'Đường dẫn tệp không hợp lệ.', code: 'INVALID_PATH' });
    }

    applyStaticUploadSecurityHeaders(res);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    return res.sendFile(resolvedTarget, (err) => {
      if (err && !res.headersSent) {
        res.status(err.statusCode || 404).json({
          success: false,
          error: 'Không tìm thấy tệp chứng từ.',
          code: 'NOT_FOUND',
        });
      }
    });
  } catch (err) {
    return next(err);
  }
});

// Apply rate limit, CSRF origin check & user attachment to API endpoints
app.use('/api', apiLimiter, csrfOriginGuard, attachUser);

app.use('/api/v1', apiRouter);
app.use('/api', apiRouter);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
