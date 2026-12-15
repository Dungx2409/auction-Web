const express = require('express');

const dataService = require('../services/dataService');
const mailer = require('../services/mailer');
const auctionScheduler = require('../services/auctionScheduler');
const { requireAuth } = require('../middleware/auth');
const {
  formatCurrency,
  maskName,
  resolveRoles,
  buildFrontendUrl,
  normalizeAmount,
} = require('../utils/format');
const { serializeProductCard, serializeProductDetail } = require('../utils/serializer');
const { badRequest, forbidden, notFound, conflict } = require('../utils/apiError');
const {
  buildWatchSet,
  applyWatchState,
  computeAuctionState,
  buildBidState,
  buildBuyNowState,
} = require('./_helpers');

const router = express.Router();

function parsePositiveId(value, label = 'Mã sản phẩm') {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    throw badRequest(`${label} không hợp lệ.`);
  }
  return numeric;
}

async function sendAutoBidEmails({
  autoBidResult,
  product,
  productUrl,
  originalBidder,
  originalBidAmount,
}) {
  if (!autoBidResult?.processed) return;

  const { outbidEvents, finalPrice } = autoBidResult;
  const finalWinnerId = autoBidResult.autoBid?.bidderId;

  if (Array.isArray(outbidEvents) && outbidEvents.length > 0) {
    const uniqueLosers = new Map();
    for (const event of outbidEvents) {
      if (String(event.bidderId) !== String(finalWinnerId) && event.bidderEmail) {
        uniqueLosers.set(String(event.bidderId), event);
      }
    }

    for (const [, loser] of uniqueLosers) {
      mailer
        .sendOutbidNotificationEmail({
          to: loser.bidderEmail,
          previousBidderName: loser.bidderName,
          productTitle: product.title,
          productUrl,
          newBidAmount: formatCurrency(finalPrice),
          yourBidAmount: formatCurrency(loser.previousAmount),
        })
        .catch((err) => {
          console.error('[mailer] auto-bid outbid email failed:', err.message);
        });
    }
  }

  if (
    originalBidder?.email &&
    originalBidder?.id &&
    String(originalBidder.id) !== String(finalWinnerId)
  ) {
    mailer
      .sendOutbidNotificationEmail({
        to: originalBidder.email,
        previousBidderName: originalBidder.name,
        productTitle: product.title,
        productUrl,
        newBidAmount: formatCurrency(finalPrice),
        yourBidAmount: formatCurrency(originalBidAmount),
      })
      .catch((err) => {
        console.error('[mailer] original bidder outbid email failed:', err.message);
      });
  }
}

router.get('/', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const category = req.query.category || req.query.categoryId || undefined;
  const sort = typeof req.query.sort === 'string' ? req.query.sort : 'endingSoon';
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 12, 1), 60);

  const currentUserId = req.currentUser?.id ? String(req.currentUser.id) : null;
  const watchSet = buildWatchSet(req.watchlistProductIds);

  const result = await dataService.searchProducts(q, {
    categoryId: category,
    sort,
    page,
    limit,
  });

  const products = applyWatchState(result.products || [], watchSet).map((p) =>
    serializeProductCard(p, { currentUserId })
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

router.get('/:id', async (req, res) => {
  const productId = parsePositiveId(req.params.id);
  const user = req.currentUser;
  const currentUserId = user?.id ? String(user.id) : null;
  const watchSet = buildWatchSet(req.watchlistProductIds);

  let product = await dataService.getProductById(productId);
  if (!product) {
    throw notFound('Sản phẩm không tồn tại.');
  }

  const isSellerOfProduct = Boolean(
    user && String(product.seller?.id || '') === String(user.id)
  );
  const isAdmin = Boolean(user && resolveRoles(user).includes('admin'));

  if (String(product.status || '').toLowerCase() === 'draft' && !isSellerOfProduct && !isAdmin) {
    throw notFound('Sản phẩm không tồn tại.');
  }

  // Finalize expired active auction on-demand so detail page reflects closed state immediately
  if (
    String(product.status || '').toLowerCase() === 'active' &&
    product.endDate &&
    new Date(product.endDate).getTime() <= Date.now()
  ) {
    try {
      await auctionScheduler.finalizeProductAuction(product.id);
      const reloaded = await dataService.getProductById(productId);
      if (reloaded) {
        product = reloaded;
      }
    } catch (err) {
      console.error('[products:detail] finalizeProductAuction failed:', err.message);
    }
  }

  const isWinner = Boolean(
    user &&
      product.highestBidder?.id &&
      String(product.highestBidder.id) === String(user.id)
  );

  const [relatedProductsRaw, bidRequest, isRejected, autoBid, rejectedBidders] =
    await Promise.all([
      dataService.getRelatedProducts(product, 5),
      user && !isSellerOfProduct ? dataService.getBidRequest(product.id, user.id) : null,
      user && !isSellerOfProduct
        ? dataService.isBidderRejected(product.id, user.id)
        : false,
      user && !isSellerOfProduct ? dataService.getAutoBid(product.id, user.id) : null,
      isSellerOfProduct ? dataService.getRejectedBiddersForProduct(product.id) : [],
    ]);

  if (bidRequest) {
    product.bidRequest = bidRequest;
  }

  const rejectedBidderIds = (rejectedBidders || []).map((r) => String(r.bidderId));
  if (Array.isArray(product.bids) && rejectedBidderIds.length > 0) {
    product.bids = product.bids.map((bid) => ({
      ...bid,
      isRejected: rejectedBidderIds.includes(String(bid.bidderId)),
    }));
  }

  const { auctionClosed, auctionClosedReason } = computeAuctionState(product);

  const normalizedProductStatus = String(product.status || '').toLowerCase();
  let orderId = null;
  if (
    auctionClosed &&
    normalizedProductStatus !== 'draft' &&
    normalizedProductStatus !== 'removed' &&
    (isWinner || isSellerOfProduct) &&
    product.highestBidder?.id
  ) {
    try {
      const order = await dataService.ensureOrderForProduct(product);
      if (order?.id) {
        orderId = String(order.id);
      }
    } catch (err) {
      console.error('[products:detail] ensureOrderForProduct failed:', err.message);
    }
  }

  const watchedProduct = applyWatchState(product, watchSet);
  const relatedProducts = applyWatchState(relatedProductsRaw || [], watchSet).map((p) =>
    serializeProductCard(p, { currentUserId })
  );

  const bidContext = buildBidState(watchedProduct, user, { isRejected });
  const buyNowContext = buildBuyNowState(watchedProduct, user, {
    auctionClosed,
    isSellerOfProduct,
    isRejected,
  });

  const serializedProduct = serializeProductDetail(watchedProduct, {
    currentUser: user,
    isSellerOfProduct,
  });

  res.json({
    success: true,
    product: serializedProduct,
    relatedProducts,
    bidContext,
    buyNowContext,
    autoBid: autoBid
      ? {
          id: String(autoBid.id),
          maxPrice: autoBid.maxPrice,
          createdAt: autoBid.createdAt,
        }
      : null,
    auctionClosed,
    auctionClosedReason,
    isSellerOfProduct,
    isWinner,
    orderId,
    ...(isSellerOfProduct ? { rejectedBidderIds } : {}),
  });
});

router.post('/:id/bids', requireAuth, async (req, res) => {
  const user = req.currentUser;
  const productId = parsePositiveId(req.params.id);

  const product = await dataService.getProductById(productId);
  if (!product) {
    throw notFound('Sản phẩm không tồn tại.');
  }

  const [isRejected, bidRequest] = await Promise.all([
    dataService.isBidderRejected(productId, user.id),
    dataService.getBidRequest(productId, user.id),
  ]);
  if (bidRequest) {
    product.bidRequest = bidRequest;
  }

  const bidState = buildBidState(product, user, { isRejected });
  if (!bidState.canBid) {
    if (bidState.auctionClosed) {
      throw badRequest(bidState.reason || 'Phiên đấu giá đã kết thúc.');
    }
    throw forbidden(bidState.reason || 'Bạn không đủ điều kiện tham gia đấu giá sản phẩm này.');
  }

  const amount = normalizeAmount(req.body?.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw badRequest('Số tiền đặt giá không hợp lệ.');
  }

  const minBid = Number(bidState.nextMinimumBid || 0);
  if (Number.isFinite(minBid) && minBid > 0 && amount < minBid) {
    throw badRequest(`Giá đặt tối thiểu hiện tại là ${formatCurrency(minBid)}.`);
  }

  const step = Number(bidState.bidStep || 0);
  const bidBase = Number(bidState.bidBase || 0);
  if (step > 0 && Number.isFinite(bidBase)) {
    const delta = amount - bidBase;
    const remainder = delta % step;
    const tolerance = 0.01;
    const isValidStep = remainder < tolerance || step - remainder < tolerance;
    if (delta < 0 || !isValidStep) {
      throw badRequest('Giá đặt phải tăng theo đúng bước giá đã quy định.');
    }
  }

  const previousHighestBidder = product.highestBidder?.id
    ? { ...product.highestBidder }
    : null;
  const previousBidAmount = product.currentPrice;

  const bidResult = await dataService.placeBid({
    productId,
    bidderId: user.id,
    amount,
  });

  let autoBidResult = null;
  try {
    autoBidResult = await dataService.processAutoBids({
      productId,
      currentBidAmount: amount,
      currentBidderId: user.id,
    });
  } catch (err) {
    console.error('[bids] processAutoBids failed:', err.message);
  }

  const updatedProduct = await dataService.getProductById(productId);
  const productUrl = buildFrontendUrl(`/products/${productId}`);
  const formattedAmount = formatCurrency(amount);

  if (autoBidResult?.processed) {
    sendAutoBidEmails({
      autoBidResult,
      product,
      productUrl,
      originalBidder: { id: user.id, name: user.name, email: user.email },
      originalBidAmount: amount,
    }).catch((err) => {
      console.error('[bids] sendAutoBidEmails failed:', err.message);
    });
  }

  if (user.email) {
    mailer
      .sendBidSuccessEmail({
        to: user.email,
        bidderName: user.name,
        productTitle: product.title,
        productUrl,
        bidAmount: formattedAmount,
      })
      .catch((err) => {
        console.error('[mailer] sendBidSuccessEmail failed:', err.message);
      });
  }

  if (product.seller?.email && !autoBidResult?.processed) {
    mailer
      .sendBidNotificationToSeller({
        to: product.seller.email,
        sellerName: product.seller.name,
        productTitle: product.title,
        productUrl,
        bidderName: maskName(user.name),
        bidAmount: formattedAmount,
        bidCount: updatedProduct?.bidCount ?? Number(product.bidCount || 0) + 1,
      })
      .catch((err) => {
        console.error('[mailer] sendBidNotificationToSeller failed:', err.message);
      });
  }

  if (
    previousHighestBidder?.id &&
    String(previousHighestBidder.id) !== String(user.id) &&
    previousHighestBidder.email
  ) {
    mailer
      .sendOutbidNotificationEmail({
        to: previousHighestBidder.email,
        previousBidderName: previousHighestBidder.name,
        productTitle: product.title,
        productUrl,
        newBidAmount: formattedAmount,
        yourBidAmount: formatCurrency(previousBidAmount),
      })
      .catch((err) => {
        console.error('[mailer] sendOutbidNotificationEmail failed:', err.message);
      });
  }

  const watchSet = buildWatchSet(req.watchlistProductIds);
  const serializedProduct = serializeProductDetail(
    applyWatchState(updatedProduct, watchSet),
    { currentUser: user, isSellerOfProduct: false }
  );

  res.json({
    success: true,
    message: bidResult?.autoExtended
      ? 'Đặt giá thành công! Phiên đấu giá đã được tự động gia hạn thêm.'
      : 'Đặt giá thành công!',
    autoExtended: Boolean(bidResult?.autoExtended),
    product: serializedProduct,
  });
});

router.get('/:id/auto-bid', requireAuth, async (req, res) => {
  const productId = parsePositiveId(req.params.id);
  const autoBid = await dataService.getAutoBid(productId, req.currentUser.id);
  res.json({
    success: true,
    hasAutoBid: Boolean(autoBid),
    autoBid: autoBid
      ? {
          id: String(autoBid.id),
          maxPrice: autoBid.maxPrice,
          createdAt: autoBid.createdAt,
        }
      : null,
  });
});

router.post('/:id/auto-bid', requireAuth, async (req, res) => {
  const user = req.currentUser;
  const productId = parsePositiveId(req.params.id);

  const product = await dataService.getProductById(productId);
  if (!product) {
    throw notFound('Sản phẩm không tồn tại.');
  }

  const [isRejected, bidRequest] = await Promise.all([
    dataService.isBidderRejected(productId, user.id),
    dataService.getBidRequest(productId, user.id),
  ]);
  if (bidRequest) {
    product.bidRequest = bidRequest;
  }

  const bidState = buildBidState(product, user, { isRejected });
  if (!bidState.canBid) {
    if (bidState.auctionClosed) {
      throw badRequest(bidState.reason || 'Phiên đấu giá đã kết thúc.');
    }
    throw forbidden(
      bidState.reason || 'Bạn không đủ điều kiện thiết lập đấu giá tự động cho sản phẩm này.',
      {
        code: bidState.needsApproval ? 'APPROVAL_REQUIRED' : 'BID_NOT_ALLOWED',
      }
    );
  }

  const maxPrice = normalizeAmount(req.body?.maxPrice);
  if (!Number.isFinite(maxPrice) || maxPrice <= 0) {
    throw badRequest('Giá tối đa không hợp lệ.');
  }

  const minRequired = Number(bidState.nextMinimumBid || 0);
  if (maxPrice < minRequired) {
    throw badRequest(`Giá tối đa phải ít nhất ${formatCurrency(minRequired)}.`, {
      details: { minRequired },
    });
  }

  const savedAutoBid = await dataService.setAutoBid({
    productId,
    bidderId: user.id,
    maxPrice,
  });

  const productUrl = buildFrontendUrl(`/products/${productId}`);
  const isCurrentLeader = Boolean(
    product.highestBidder?.id && String(product.highestBidder.id) === String(user.id)
  );
  let initialBidPlaced = false;

  if (!isCurrentLeader && minRequired <= maxPrice) {
    const previousHighestBidder = product.highestBidder?.id
      ? { ...product.highestBidder }
      : null;
    const previousBidAmount = product.currentPrice;

    await dataService.placeBid({
      productId,
      bidderId: user.id,
      amount: minRequired,
    });
    initialBidPlaced = true;

    if (user.email) {
      mailer
        .sendBidSuccessEmail({
          to: user.email,
          bidderName: user.name,
          productTitle: product.title,
          productUrl,
          bidAmount: formatCurrency(minRequired),
        })
        .catch((err) => {
          console.error('[mailer] auto-bid initial confirmation failed:', err.message);
        });
    }

    if (
      previousHighestBidder?.id &&
      String(previousHighestBidder.id) !== String(user.id) &&
      previousHighestBidder.email
    ) {
      mailer
        .sendOutbidNotificationEmail({
          to: previousHighestBidder.email,
          previousBidderName: previousHighestBidder.name,
          productTitle: product.title,
          productUrl,
          newBidAmount: formatCurrency(minRequired),
          yourBidAmount: formatCurrency(previousBidAmount),
        })
        .catch((err) => {
          console.error('[mailer] auto-bid outbid email failed:', err.message);
        });
    }

    let autoBidResult = null;
    try {
      autoBidResult = await dataService.processAutoBids({
        productId,
        currentBidAmount: minRequired,
        currentBidderId: user.id,
      });
    } catch (err) {
      console.error('[auto-bid] processAutoBids failed:', err.message);
    }

    if (autoBidResult?.processed) {
      sendAutoBidEmails({
        autoBidResult,
        product,
        productUrl,
        originalBidder: { id: user.id, name: user.name, email: user.email },
        originalBidAmount: minRequired,
      }).catch((err) => {
        console.error('[auto-bid] sendAutoBidEmails failed:', err.message);
      });
    } else if (product.seller?.email) {
      mailer
        .sendBidNotificationToSeller({
          to: product.seller.email,
          sellerName: product.seller.name,
          productTitle: product.title,
          productUrl,
          bidderName: maskName(user.name),
          bidAmount: formatCurrency(minRequired),
          bidCount: Number(product.bidCount || 0) + 1,
        })
        .catch((err) => {
          console.error('[mailer] seller auto-bid notification failed:', err.message);
        });
    }
  }

  const updatedProduct = await dataService.getProductById(productId);
  const watchSet = buildWatchSet(req.watchlistProductIds);
  const serializedProduct = serializeProductDetail(
    applyWatchState(updatedProduct, watchSet),
    { currentUser: user, isSellerOfProduct: false }
  );

  res.json({
    success: true,
    message: initialBidPlaced
      ? 'Đã thiết lập đấu giá tự động và đặt giá khởi đầu!'
      : 'Đã thiết lập đấu giá tự động thành công!',
    autoBid: {
      maxPrice: savedAutoBid?.maxPrice ?? maxPrice,
    },
    initialBidPlaced,
    product: serializedProduct,
  });
});

router.delete('/:id/auto-bid', requireAuth, async (req, res) => {
  const productId = parsePositiveId(req.params.id);
  const removed = await dataService.removeAutoBid(productId, req.currentUser.id);
  res.json({
    success: true,
    removed: Boolean(removed),
    message: removed
      ? 'Đã hủy đấu giá tự động.'
      : 'Không có thiết lập đấu giá tự động nào.',
  });
});

router.post('/:id/buy-now', requireAuth, async (req, res) => {
  const user = req.currentUser;
  const roles = resolveRoles(user);
  if (!roles.includes('bidder') && !roles.includes('seller')) {
    throw forbidden('Chỉ tài khoản người mua hoặc người bán mới được phép Mua ngay.');
  }

  const productId = parsePositiveId(req.params.id);
  const product = await dataService.getProductById(productId);
  if (!product) {
    throw notFound('Sản phẩm không tồn tại.');
  }

  const isRejected = await dataService.isBidderRejected(productId, user.id);
  if (isRejected) {
    throw forbidden('Bạn đã bị người bán từ chối tham gia giao dịch sản phẩm này.');
  }

  let result;
  try {
    result = await dataService.buyProductNow({
      productId,
      buyerId: user.id,
    });
  } catch (err) {
    const code = err?.code;
    if (code === 'BUY_NOW_PRODUCT_NOT_FOUND') {
      throw notFound('Sản phẩm không tồn tại hoặc đã bị gỡ.');
    }
    if (code === 'BUY_NOW_ALREADY_COMPLETED') {
      throw conflict('Sản phẩm đã có người chốt mua trước đó.');
    }
    if (
      [
        'BUY_NOW_INVALID_INPUT',
        'BUY_NOW_SELF_PURCHASE',
        'BUY_NOW_NOT_AVAILABLE',
        'BUY_NOW_NOT_CONFIGURED',
      ].includes(code)
    ) {
      throw badRequest(err.message);
    }
    throw err;
  }

  const orderUrl = buildFrontendUrl(`/orders/${result.orderId}`);

  if (typeof mailer.sendBuyNowNotificationEmails === 'function') {
    mailer
      .sendBuyNowNotificationEmails({
        buyer: { id: user.id, name: user.name, email: user.email },
        seller: product.seller,
        productTitle: product.title,
        priceFormatted: formatCurrency(result.totalPrice),
        productUrl: orderUrl,
      })
      .catch((err) => {
        console.error('[mailer] sendBuyNowNotificationEmails failed:', err.message);
      });
  }

  res.json({
    success: true,
    message: 'Mua ngay thành công! Vui lòng hoàn tất thanh toán cho đơn hàng.',
    orderId: String(result.orderId),
    productId: String(productId),
  });
});

router.post('/:id/bid-requests', requireAuth, async (req, res) => {
  const user = req.currentUser;
  const roles = resolveRoles(user);
  if (!roles.includes('bidder')) {
    throw forbidden('Chỉ tài khoản người mua mới có thể gửi yêu cầu xin phép đấu giá.');
  }

  const ratingTotal = Number(user.ratingPlus || 0) + Number(user.ratingMinus || 0);
  if (ratingTotal > 0) {
    throw badRequest('Tính năng này chỉ dành cho tài khoản chưa có điểm đánh giá.');
  }

  const productId = parsePositiveId(req.params.id);
  const product = await dataService.getProductById(productId);
  if (!product) {
    throw notFound('Sản phẩm không tồn tại.');
  }
  if (String(product.seller?.id || '') === String(user.id)) {
    throw badRequest('Bạn không cần gửi yêu cầu cho sản phẩm của chính mình.');
  }

  const { auctionClosed } = computeAuctionState(product);
  if (auctionClosed) {
    throw badRequest('Phiên đấu giá đã kết thúc.');
  }

  const message = String(req.body?.message || '').trim().slice(0, 800);
  const result = await dataService.createBidRequest({
    productId,
    bidderId: user.id,
    message,
  });

  if ((result.created || result.updated) && product.seller?.email) {
    mailer
      .sendBidRequestNotificationEmail({
        to: product.seller.email,
        sellerName: product.seller.name,
        bidderName: user.name,
        bidderEmail: user.email,
        productTitle: product.title,
        productUrl: buildFrontendUrl('/seller'),
        message,
      })
      .catch((err) => {
        console.error('[mailer] sendBidRequestNotificationEmail failed:', err.message);
      });
  }

  res.status(201).json({
    success: true,
    status: result.status,
    request: result.request,
    message: 'Đã gửi yêu cầu xin phép đấu giá tới người bán.',
  });
});

router.post('/:id/watchlist', requireAuth, async (req, res) => {
  const user = req.currentUser;
  const productId = parsePositiveId(req.params.id);

  const product = await dataService.getProductById(productId);
  if (!product) {
    throw notFound('Không tìm thấy sản phẩm.');
  }

  const requestedAction = String(req.body?.action || 'toggle').toLowerCase();
  const watchSet = buildWatchSet(req.watchlistProductIds);
  const currentlyWatching = watchSet.has(String(productId));

  let shouldRemove = false;
  if (requestedAction === 'remove') {
    shouldRemove = true;
  } else if (requestedAction === 'add') {
    shouldRemove = false;
  } else {
    shouldRemove = currentlyWatching;
  }

  const result = shouldRemove
    ? await dataService.removeFromWatchlist(user.id, productId)
    : await dataService.addToWatchlist(user.id, productId);

  res.json({
    success: true,
    productId: String(productId),
    isWatching: Boolean(result.isWatching),
    watchers: Number(result.watchers || 0),
  });
});

router.post('/:id/questions', requireAuth, async (req, res) => {
  const user = req.currentUser;
  const productId = parsePositiveId(req.params.id);

  const product = await dataService.getProductById(productId);
  if (!product) {
    throw notFound('Sản phẩm không tồn tại.');
  }

  const questionText = String(req.body?.question || req.body?.text || '').trim();
  if (!questionText) {
    throw badRequest('Vui lòng nhập nội dung câu hỏi.');
  }
  if (questionText.length > 2000) {
    throw badRequest('Nội dung câu hỏi quá dài (tối đa 2000 ký tự).');
  }

  const isSeller = String(product.seller?.id || '') === String(user.id);
  const roles = resolveRoles(user);
  if (!isSeller && !roles.includes('bidder') && !roles.includes('seller')) {
    throw forbidden('Bạn không có quyền đặt câu hỏi cho sản phẩm này.');
  }

  const questionId = await dataService.createQuestion({
    productId: product.id,
    buyerId: user.id,
    questionText,
  });

  if (!isSeller && product.seller?.email) {
    mailer
      .sendQuestionNotificationEmail({
        to: product.seller.email,
        sellerName: product.seller.name,
        productTitle: product.title,
        questionText,
        productUrl: buildFrontendUrl(`/products/${product.id}#qa`),
        askerName: user.name,
      })
      .catch((err) => {
        console.error('[mailer] sendQuestionNotificationEmail failed:', err.message);
      });
  }

  res.status(201).json({
    success: true,
    questionId: String(questionId),
    message: 'Đã gửi câu hỏi thành công.',
  });
});

router.post('/:id/questions/:questionId/answers', requireAuth, async (req, res) => {
  const user = req.currentUser;
  const productId = parsePositiveId(req.params.id);
  const questionId = parsePositiveId(req.params.questionId, 'Mã câu hỏi');

  const product = await dataService.getProductById(productId);
  if (!product) {
    throw notFound('Sản phẩm không tồn tại.');
  }

  const isSellerOfProduct = String(product.seller?.id || '') === String(user.id);
  if (!isSellerOfProduct) {
    throw forbidden('Chỉ người bán của sản phẩm này mới có thể trả lời câu hỏi.');
  }

  const question = await dataService.getQuestionById(questionId);
  if (!question || String(question.productId) !== String(product.id)) {
    throw notFound('Câu hỏi không tồn tại hoặc không thuộc sản phẩm này.');
  }

  const answerText = String(req.body?.answer || req.body?.text || '').trim();
  if (!answerText) {
    throw badRequest('Vui lòng nhập nội dung câu trả lời.');
  }
  if (answerText.length > 3000) {
    throw badRequest('Nội dung câu trả lời quá dài (tối đa 3000 ký tự).');
  }

  const answerId = await dataService.createAnswer({
    questionId: question.id,
    sellerId: user.id,
    answerText,
  });

  // Notify all bidders and questioners participating in this product non-blocking
  const productUrl = buildFrontendUrl(`/products/${product.id}#qa`);
  dataService
    .getQuestionParticipantsForNotification(product.id, user.id)
    .then((participants) => {
      if (!Array.isArray(participants) || participants.length === 0) return;
      for (const participant of participants) {
        if (!participant?.email) continue;
        mailer
          .sendAnswerNotificationEmail({
            to: participant.email,
            recipientName: participant.name,
            sellerName: user.name,
            productTitle: product.title,
            questionText: question.text,
            answerText,
            productUrl,
          })
          .catch((err) => {
            console.error('[mailer] sendAnswerNotificationEmail failed:', err.message);
          });
      }
    })
    .catch((err) => {
      console.error('[qa] getQuestionParticipantsForNotification failed:', err.message);
    });

  res.status(201).json({
    success: true,
    answerId: String(answerId),
    message: 'Đã gửi câu trả lời thành công.',
  });
});

router.post('/:id/reject-bidder', requireAuth, async (req, res) => {
  const user = req.currentUser;
  const productId = parsePositiveId(req.params.id);
  const bidderId = parsePositiveId(req.body?.bidderId, 'Mã người mua');
  const reason = String(req.body?.reason || '').trim().slice(0, 500);

  const product = await dataService.getProductById(productId);
  if (!product) {
    throw notFound('Sản phẩm không tồn tại.');
  }
  if (String(product.seller?.id || '') !== String(user.id)) {
    throw forbidden('Chỉ người bán của sản phẩm này mới có thể từ chối người đấu giá.');
  }

  const result = await dataService.rejectBidder({
    productId,
    bidderId,
    sellerId: user.id,
    reason,
  });

  if (result.alreadyRejected) {
    return res.json({
      success: true,
      alreadyRejected: true,
      message: 'Người mua này đã bị từ chối trước đó.',
    });
  }

  const productUrl = buildFrontendUrl(`/products/${productId}`);

  if (result.rejectedBidder?.email) {
    mailer
      .sendBidRequestResponseEmail({
        to: result.rejectedBidder.email,
        bidderName: result.rejectedBidder.name,
        productTitle: result.productTitle || product.title,
        productUrl,
        approved: false,
        sellerNote: reason || 'Người bán đã từ chối quyền đấu giá của bạn cho sản phẩm này.',
      })
      .catch((err) => {
        console.error('[mailer] reject bidder email failed:', err.message);
      });
  }

  if (result.wasHighestBidder && result.newHighestBidder?.email) {
    mailer
      .sendBidSuccessEmail({
        to: result.newHighestBidder.email,
        bidderName: result.newHighestBidder.name,
        productTitle: result.productTitle || product.title,
        productUrl,
        bidAmount: formatCurrency(result.newHighestBidder.bidAmount),
      })
      .catch((err) => {
        console.error('[mailer] new highest bidder email failed:', err.message);
      });
  }

  return res.json({
    success: true,
    message: result.wasHighestBidder
      ? 'Đã từ chối người mua. Giá sản phẩm đã được cập nhật cho người đặt giá cao thứ nhì.'
      : 'Đã từ chối người mua. Họ không thể đấu giá sản phẩm này nữa.',
    wasHighestBidder: Boolean(result.wasHighestBidder),
    newHighestBidder: result.newHighestBidder
      ? {
          id: String(result.newHighestBidder.id),
          name: maskName(result.newHighestBidder.name),
          bidAmount: result.newHighestBidder.bidAmount,
        }
      : null,
  });
});

router.post('/:id/unreject-bidder', requireAuth, async (req, res) => {
  const user = req.currentUser;
  const productId = parsePositiveId(req.params.id);
  const bidderId = parsePositiveId(req.body?.bidderId, 'Mã người mua');

  const product = await dataService.getProductById(productId);
  if (!product) {
    throw notFound('Sản phẩm không tồn tại.');
  }
  if (String(product.seller?.id || '') !== String(user.id)) {
    throw forbidden('Chỉ người bán của sản phẩm này mới có thể hoàn tác từ chối.');
  }

  const result = await dataService.unrejectBidder({
    productId,
    bidderId,
    sellerId: user.id,
  });

  if (result.notFound) {
    return res.json({
      success: true,
      notFound: true,
      message: 'Người mua này chưa bị từ chối.',
    });
  }

  if (result.bidder?.email) {
    mailer
      .sendBidRequestResponseEmail({
        to: result.bidder.email,
        bidderName: result.bidder.name,
        productTitle: result.productTitle || product.title,
        productUrl: buildFrontendUrl(`/products/${productId}`),
        approved: true,
        sellerNote: 'Người bán đã cho phép bạn tiếp tục tham gia đấu giá sản phẩm này.',
      })
      .catch((err) => {
        console.error('[mailer] unreject bidder email failed:', err.message);
      });
  }

  return res.json({
    success: true,
    message: 'Đã hoàn tác từ chối. Người mua có thể tiếp tục đấu giá sản phẩm này.',
  });
});

module.exports = router;
