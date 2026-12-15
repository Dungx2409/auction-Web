const express = require('express');
const dayjs = require('dayjs');

const dataService = require('../services/dataService');
const mailer = require('../services/mailer');
const { requireAuth, requireRole } = require('../middleware/auth');
const {
  productImagesUpload,
  moveFilesToProductFolder,
  cleanupFiles,
} = require('../middleware/upload');
const {
  sanitizeHtml,
  stripHtml,
  normalizeAmount,
  buildFrontendUrl,
} = require('../utils/format');
const { serializeProductCard, serializeProductDetail } = require('../utils/serializer');
const { badRequest, forbidden, notFound } = require('../utils/apiError');
const { computeAuctionState } = require('./_helpers');

const router = express.Router();

router.use(requireAuth, requireRole('seller', 'admin'));

const MIN_TITLE_LENGTH = 8;
const MAX_TITLE_LENGTH = 120;
const MIN_SHORT_DESC_LENGTH = 20;
const MAX_SHORT_DESC_LENGTH = 240;
const MIN_FULL_DESC_LENGTH = 50;
const MIN_PRICE_VALUE = 1000;
const MIN_AUCTION_DURATION_MINUTES = 60;
const MAX_AUCTION_DURATION_DAYS = 30;
const MIN_IMAGES_REQUIRED = 3;

function parseBoolean(value, defaultValue = true) {
  if (value === undefined || value === null || value === '') return defaultValue;
  if (typeof value === 'boolean') return value;
  const normalized = String(value).trim().toLowerCase();
  return ['1', 'true', 'yes', 'on'].includes(normalized);
}

function parseImageUrls(raw) {
  if (!raw) return [];
  let list = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) list = parsed;
      } catch {
        list = trimmed.split(/[\r\n,]+/);
      }
    } else {
      list = trimmed.split(/[\r\n]+/);
    }
  }

  return list
    .map((u) => String(u || '').trim())
    .filter((u) => {
      if (!u) return false;
      if (u.startsWith('/uploads/')) return true;
      try {
        const parsed = new URL(u);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
      } catch {
        return false;
      }
    });
}

function parseHttpImageUrls(raw) {
  return parseImageUrls(raw).filter((u) => /^https?:\/\//i.test(u));
}

function parsePositiveId(value, label = 'ID') {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    throw badRequest(`${label} không hợp lệ.`);
  }
  return numeric;
}

router.get('/dashboard', async (req, res) => {
  const userId = req.currentUser.id;
  const [allProducts, bidRequests, settings, categories] = await Promise.all([
    dataService.getProductsBySeller(userId, { includeOrders: true }),
    dataService.getBidRequestsBySeller(userId),
    dataService.getSettings(),
    dataService.getCategories(),
  ]);

  const sellingProducts = [];
  const soldProducts = [];
  const draftProducts = [];

  for (const product of allProducts || []) {
    const status = String(product.status || '').toLowerCase();
    if (status === 'removed') continue;

    const { auctionClosed } = computeAuctionState(product);
    const card = serializeProductCard(
      { ...product, auctionEnded: auctionClosed },
      { currentUserId: userId }
    );

    if (status === 'draft') {
      draftProducts.push(card);
    } else if (status === 'active' && !auctionClosed) {
      sellingProducts.push(card);
    } else {
      soldProducts.push(card);
    }
  }

  const pendingBidRequestsCount = (bidRequests || []).filter(
    (r) => String(r.status || '').toLowerCase() === 'pending'
  ).length;

  res.json({
    success: true,
    sellingProducts,
    soldProducts,
    draftProducts,
    bidRequests: bidRequests || [],
    autoExtendSettings: settings?.autoExtend || { triggerMinutes: 5, extendMinutes: 5 },
    categories: categories || [],
    stats: {
      totalProducts: sellingProducts.length + soldProducts.length + draftProducts.length,
      sellingCount: sellingProducts.length,
      soldCount: soldProducts.length,
      draftCount: draftProducts.length,
      pendingBidRequestsCount,
    },
  });
});

router.post('/products', productImagesUpload, async (req, res) => {
  const files = req.files || [];
  const user = req.currentUser;

  try {
    const body = req.body || {};
    const errors = {};

    const title = String(body.title || '').trim();
    if (!title || title.length < MIN_TITLE_LENGTH || title.length > MAX_TITLE_LENGTH) {
      errors.title = `Tên sản phẩm phải từ ${MIN_TITLE_LENGTH} đến ${MAX_TITLE_LENGTH} ký tự.`;
    }

    const fullDescription = sanitizeHtml(body.fullDescription || body.description || '');
    const plainFullDesc = stripHtml(fullDescription);
    if (!plainFullDesc || plainFullDesc.length < MIN_FULL_DESC_LENGTH) {
      errors.fullDescription = `Mô tả chi tiết cần tối thiểu ${MIN_FULL_DESC_LENGTH} ký tự.`;
    }

    let shortDescription = String(body.shortDescription || body.summary || '').trim();
    if (!shortDescription && plainFullDesc) {
      shortDescription = plainFullDesc.slice(0, MAX_SHORT_DESC_LENGTH);
    }
    if (!shortDescription || shortDescription.length < MIN_SHORT_DESC_LENGTH) {
      errors.shortDescription = `Mô tả ngắn cần tối thiểu ${MIN_SHORT_DESC_LENGTH} ký tự.`;
    } else if (shortDescription.length > MAX_SHORT_DESC_LENGTH) {
      shortDescription = shortDescription.slice(0, MAX_SHORT_DESC_LENGTH);
    }

    const categoryId = Number(body.categoryId);
    if (!Number.isFinite(categoryId) || categoryId <= 0) {
      errors.categoryId = 'Vui lòng chọn danh mục hợp lệ.';
    } else {
      const category = await dataService.getCategoryById(categoryId);
      if (!category) {
        errors.categoryId = 'Danh mục đã chọn không tồn tại.';
      }
    }

    const startPrice = normalizeAmount(body.startPrice);
    if (!Number.isFinite(startPrice) || startPrice < MIN_PRICE_VALUE) {
      errors.startPrice = `Giá khởi điểm tối thiểu là ${MIN_PRICE_VALUE.toLocaleString('vi-VN')}đ.`;
    }

    const stepPrice = normalizeAmount(body.stepPrice ?? body.bidStep);
    if (!Number.isFinite(stepPrice) || stepPrice < MIN_PRICE_VALUE) {
      errors.stepPrice = `Bước giá tối thiểu là ${MIN_PRICE_VALUE.toLocaleString('vi-VN')}đ.`;
    } else if (Number.isFinite(startPrice) && stepPrice >= startPrice) {
      errors.stepPrice = 'Bước giá phải nhỏ hơn giá khởi điểm.';
    }

    let buyNowPrice = null;
    if (body.buyNowPrice !== undefined && body.buyNowPrice !== null && String(body.buyNowPrice).trim() !== '') {
      const parsedBuyNow = normalizeAmount(body.buyNowPrice);
      if (!Number.isFinite(parsedBuyNow) || parsedBuyNow <= 0) {
        errors.buyNowPrice = 'Giá mua ngay không hợp lệ.';
      } else if (
        Number.isFinite(startPrice) &&
        Number.isFinite(stepPrice) &&
        parsedBuyNow <= startPrice + stepPrice
      ) {
        errors.buyNowPrice = 'Giá mua ngay phải lớn hơn tổng giá khởi điểm và bước giá.';
      } else {
        buyNowPrice = parsedBuyNow;
      }
    }

    const startDateObj = body.startDate ? dayjs(body.startDate) : dayjs();
    if (!startDateObj.isValid()) {
      errors.startDate = 'Thời gian bắt đầu không hợp lệ.';
    }

    const endDateObj = body.endDate ? dayjs(body.endDate) : null;
    if (!endDateObj || !endDateObj.isValid()) {
      errors.endDate = 'Vui lòng chọn thời gian kết thúc hợp lệ.';
    } else if (startDateObj.isValid()) {
      const diffMinutes = endDateObj.diff(startDateObj, 'minute');
      const diffDays = endDateObj.diff(startDateObj, 'day', true);
      if (diffMinutes < MIN_AUCTION_DURATION_MINUTES) {
        errors.endDate = 'Thời gian đấu giá phải kéo dài ít nhất 1 giờ.';
      } else if (diffDays > MAX_AUCTION_DURATION_DAYS) {
        errors.endDate = `Thời gian đấu giá tối đa là ${MAX_AUCTION_DURATION_DAYS} ngày.`;
      }
    }

    const externalImageUrls = parseHttpImageUrls(body.imageUrls);
    const totalImages = files.length + externalImageUrls.length;
    if (totalImages < MIN_IMAGES_REQUIRED) {
      errors.images = `Vui lòng cung cấp tối thiểu ${MIN_IMAGES_REQUIRED} ảnh sản phẩm (hiện có ${totalImages}).`;
    }

    if (Object.keys(errors).length > 0) {
      await cleanupFiles(files);
      throw badRequest(Object.values(errors)[0], {
        code: 'VALIDATION_ERROR',
        details: errors,
      });
    }

    const autoExtend = parseBoolean(body.autoExtend, true);
    const status = body.status === 'draft' ? 'draft' : 'active';

    const created = await dataService.createProduct({
      sellerId: user.id,
      categoryId,
      title,
      shortDescription,
      fullDescription,
      startPrice,
      stepPrice,
      buyNowPrice,
      startDate: startDateObj.toDate(),
      endDate: endDateObj.toDate(),
      autoExtend,
      status,
      imageUrl: externalImageUrls[0] || null,
      galleryUrls: externalImageUrls.slice(1),
    });

    let finalProduct = created;
    if (files.length > 0) {
      const movedUrls = await moveFilesToProductFolder(files, user.id, created.id);
      const allUrls = [...movedUrls, ...externalImageUrls];
      finalProduct = await dataService.updateProduct({
        productId: created.id,
        sellerId: user.id,
        categoryId,
        title,
        shortDescription,
        fullDescription,
        startPrice,
        stepPrice,
        buyNowPrice,
        endDate: endDateObj.toDate(),
        autoExtend,
        imageUrl: allUrls[0] || null,
        galleryUrls: allUrls.slice(1),
      });
    }

    res.status(201).json({
      success: true,
      message: 'Đăng sản phẩm đấu giá thành công!',
      product: serializeProductDetail(finalProduct, {
        currentUser: user,
        isSellerOfProduct: true,
      }),
    });
  } catch (err) {
    await cleanupFiles(files);
    throw err;
  }
});

router.patch('/products/:id', productImagesUpload, async (req, res) => {
  const files = req.files || [];
  const user = req.currentUser;

  try {
    const productId = parsePositiveId(req.params.id, 'Mã sản phẩm');
    const existing = await dataService.getProductById(productId, {
      includeBannedSeller: true,
    });

    if (!existing) {
      await cleanupFiles(files);
      throw notFound('Sản phẩm không tồn tại.');
    }

    if (String(existing.seller?.id || '') !== String(user.id)) {
      await cleanupFiles(files);
      throw forbidden('Bạn không có quyền chỉnh sửa sản phẩm này.');
    }

    const body = req.body || {};
    const hasBids = Number(existing.bidCount || 0) > 0;
    const errors = {};

    const title =
      body.title !== undefined ? String(body.title).trim() : existing.title;
    if (!title || title.length < MIN_TITLE_LENGTH || title.length > MAX_TITLE_LENGTH) {
      errors.title = `Tên sản phẩm phải từ ${MIN_TITLE_LENGTH} đến ${MAX_TITLE_LENGTH} ký tự.`;
    }

    const shortDescription =
      body.shortDescription !== undefined || body.summary !== undefined
        ? String(body.shortDescription ?? body.summary ?? '').trim()
        : existing.summary || '';
    if (!shortDescription || shortDescription.length < MIN_SHORT_DESC_LENGTH) {
      errors.shortDescription = `Mô tả ngắn cần tối thiểu ${MIN_SHORT_DESC_LENGTH} ký tự.`;
    }

    const categoryId =
      body.categoryId !== undefined ? Number(body.categoryId) : Number(existing.categoryId);
    if (!Number.isFinite(categoryId) || categoryId <= 0) {
      errors.categoryId = 'Vui lòng chọn danh mục hợp lệ.';
    }

    const autoExtend =
      body.autoExtend !== undefined
        ? parseBoolean(body.autoExtend, existing.autoExtend)
        : Boolean(existing.autoExtend);

    let startPrice = Number(existing.startPrice);
    let stepPrice = Number(existing.bidStep);
    let buyNowPrice = existing.buyNowPrice != null ? Number(existing.buyNowPrice) : null;
    let endDate = existing.endDate;

    if (!hasBids) {
      if (body.startPrice !== undefined && body.startPrice !== '') {
        const parsed = normalizeAmount(body.startPrice);
        if (!Number.isFinite(parsed) || parsed < MIN_PRICE_VALUE) {
          errors.startPrice = `Giá khởi điểm tối thiểu là ${MIN_PRICE_VALUE.toLocaleString('vi-VN')}đ.`;
        } else {
          startPrice = parsed;
        }
      }

      if (body.stepPrice !== undefined || body.bidStep !== undefined) {
        const parsed = normalizeAmount(body.stepPrice ?? body.bidStep);
        if (!Number.isFinite(parsed) || parsed < MIN_PRICE_VALUE) {
          errors.stepPrice = `Bước giá tối thiểu là ${MIN_PRICE_VALUE.toLocaleString('vi-VN')}đ.`;
        } else if (parsed >= startPrice) {
          errors.stepPrice = 'Bước giá phải nhỏ hơn giá khởi điểm.';
        } else {
          stepPrice = parsed;
        }
      }

      if (body.buyNowPrice !== undefined) {
        if (body.buyNowPrice === null || String(body.buyNowPrice).trim() === '') {
          buyNowPrice = null;
        } else {
          const parsed = normalizeAmount(body.buyNowPrice);
          if (!Number.isFinite(parsed) || parsed <= startPrice + stepPrice) {
            errors.buyNowPrice = 'Giá mua ngay phải lớn hơn tổng giá khởi điểm và bước giá.';
          } else {
            buyNowPrice = parsed;
          }
        }
      }

      if (body.endDate !== undefined && body.endDate !== '') {
        const parsedEnd = dayjs(body.endDate);
        const startRef = dayjs(existing.startDate || new Date());
        if (!parsedEnd.isValid()) {
          errors.endDate = 'Thời gian kết thúc không hợp lệ.';
        } else if (parsedEnd.diff(startRef, 'minute') < MIN_AUCTION_DURATION_MINUTES) {
          errors.endDate = 'Thời gian đấu giá phải kéo dài ít nhất 1 giờ.';
        } else if (parsedEnd.diff(startRef, 'day', true) > MAX_AUCTION_DURATION_DAYS) {
          errors.endDate = `Thời gian đấu giá tối đa là ${MAX_AUCTION_DURATION_DAYS} ngày.`;
        } else {
          endDate = parsedEnd.toDate();
        }
      }
    }

    const hasImageChanges =
      files.length > 0 || body.imageUrls !== undefined || body.keepImages !== undefined;

    let imagePayload = {};
    if (hasImageChanges) {
      const keptUrls =
        body.keepImages !== undefined
          ? parseImageUrls(body.keepImages)
          : body.imageUrls !== undefined
            ? parseImageUrls(body.imageUrls)
            : existing.images || [];
      const extraHttpUrls =
        body.keepImages !== undefined && body.imageUrls !== undefined
          ? parseHttpImageUrls(body.imageUrls)
          : [];
      const totalNextImages = keptUrls.length + extraHttpUrls.length + files.length;
      if (totalNextImages < MIN_IMAGES_REQUIRED) {
        errors.images = `Sản phẩm cần tối thiểu ${MIN_IMAGES_REQUIRED} ảnh (hiện có ${totalNextImages}).`;
      } else {
        const movedUrls =
          files.length > 0
            ? await moveFilesToProductFolder(files, user.id, productId)
            : [];
        const allUrls = [...keptUrls, ...movedUrls, ...extraHttpUrls];
        imagePayload = {
          imageUrl: allUrls[0] || null,
          galleryUrls: allUrls.slice(1),
        };
      }
    }

    if (Object.keys(errors).length > 0) {
      await cleanupFiles(files);
      throw badRequest(Object.values(errors)[0], {
        code: 'VALIDATION_ERROR',
        details: errors,
      });
    }

    const updated = await dataService.updateProduct({
      productId,
      sellerId: user.id,
      categoryId,
      title,
      shortDescription: shortDescription.slice(0, MAX_SHORT_DESC_LENGTH),
      fullDescription: existing.description || '',
      startPrice,
      stepPrice,
      buyNowPrice,
      endDate,
      autoExtend,
      ...imagePayload,
    });

    res.json({
      success: true,
      message: 'Cập nhật sản phẩm thành công!',
      product: serializeProductDetail(updated, {
        currentUser: user,
        isSellerOfProduct: true,
      }),
    });
  } catch (err) {
    await cleanupFiles(files);
    throw err;
  }
});

router.post('/products/:id/descriptions', async (req, res) => {
  const user = req.currentUser;
  const productId = parsePositiveId(req.params.id, 'Mã sản phẩm');

  const product = await dataService.getProductById(productId, {
    includeBannedSeller: true,
  });
  if (!product) {
    throw notFound('Sản phẩm không tồn tại.');
  }
  if (String(product.seller?.id || '') !== String(user.id)) {
    throw forbidden('Bạn không có quyền bổ sung mô tả cho sản phẩm này.');
  }

  const sanitized = sanitizeHtml(req.body?.content || '');
  const plainText = stripHtml(sanitized);
  if (!plainText || plainText.length < 10) {
    throw badRequest('Nội dung bổ sung mô tả cần tối thiểu 10 ký tự.');
  }

  const entry = await dataService.appendProductDescription({
    productId,
    sellerId: user.id,
    content: sanitized,
  });

  // Notify watchers and bidders non-blocking
  const productUrl = buildFrontendUrl(`/products/${productId}`);
  Promise.all([
    dataService.getWatchersForProduct(productId),
    dataService.getBiddersForProduct(productId),
  ])
    .then(([watchers, bidders]) => {
      const recipients = new Map();
      for (const person of [...(watchers || []), ...(bidders || [])]) {
        if (!person?.email) continue;
        if (String(person.id) === String(user.id)) continue;
        recipients.set(String(person.email).toLowerCase(), person);
      }

      for (const recipient of recipients.values()) {
        mailer
          .sendProductDescriptionUpdateEmail({
            to: recipient.email,
            watcherName: recipient.name,
            sellerName: user.name,
            productTitle: product.title,
            productUrl,
          })
          .catch((err) => {
            console.error('[mailer] sendProductDescriptionUpdateEmail failed:', err.message);
          });
      }
    })
    .catch((err) => {
      console.error('[seller:descriptions] notify error:', err.message);
    });

  res.status(201).json({
    success: true,
    message: 'Đã bổ sung mô tả sản phẩm thành công.',
    entry,
  });
});

router.delete('/products/:id', async (req, res) => {
  const user = req.currentUser;
  const productId = parsePositiveId(req.params.id, 'Mã sản phẩm');

  const product = await dataService.getProductById(productId, {
    includeBannedSeller: true,
  });
  if (!product) {
    throw notFound('Sản phẩm không tồn tại.');
  }

  if (String(product.seller?.id || '') !== String(user.id)) {
    throw forbidden('Bạn không có quyền xóa sản phẩm này.');
  }

  if (Number(product.bidCount || 0) > 0) {
    throw badRequest('Không thể xóa sản phẩm đã có người tham gia đấu giá.');
  }

  await dataService.removeProduct(productId);

  res.json({
    success: true,
    message: 'Đã xóa sản phẩm thành công.',
  });
});

router.patch('/bid-requests/:requestId', async (req, res) => {
  const user = req.currentUser;
  const requestId = parsePositiveId(req.params.requestId, 'Mã yêu cầu');
  const action = String(req.body?.action || '').trim().toLowerCase();
  const note = String(req.body?.note || '').trim().slice(0, 800);

  if (!['approve', 'approved', 'reject', 'rejected'].includes(action)) {
    throw badRequest('Hành động không hợp lệ (chỉ chấp nhận approve hoặc reject).');
  }

  let updated;
  try {
    updated = await dataService.updateBidRequestStatus({
      requestId,
      sellerId: user.id,
      action,
      note,
    });
  } catch (err) {
    if (err.code === 'BID_REQUEST_NOT_FOUND') {
      throw notFound('Không tìm thấy yêu cầu xin phép đấu giá.');
    }
    if (err.code === 'NOT_PRODUCT_OWNER') {
      throw forbidden('Bạn không phải là người bán của sản phẩm này.');
    }
    throw err;
  }

  if (updated.bidderEmail) {
    mailer
      .sendBidRequestResponseEmail({
        to: updated.bidderEmail,
        bidderName: updated.bidderName,
        productTitle: updated.productTitle,
        productUrl: buildFrontendUrl(`/products/${updated.productId}`),
        approved: Boolean(updated.approved),
        sellerNote: updated.sellerNote,
      })
      .catch((err) => {
        console.error('[mailer] sendBidRequestResponseEmail failed:', err.message);
      });
  }

  res.json({
    success: true,
    message: updated.approved
      ? 'Đã chấp thuận yêu cầu tham gia đấu giá.'
      : 'Đã từ chối yêu cầu tham gia đấu giá.',
    request: updated,
  });
});

module.exports = router;
