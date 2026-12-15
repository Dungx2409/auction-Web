const express = require('express');

const dataService = require('../services/dataService');
const { requireAuth } = require('../middleware/auth');
const {
  invoiceImagesUpload,
  shipmentProofImagesUpload,
  cleanupFiles,
  buildPublicUploadPath,
} = require('../middleware/upload');
const { serializeProductCard } = require('../utils/serializer');
const { sanitizeSafeHttpUrl } = require('../utils/format');
const { badRequest, forbidden, notFound } = require('../utils/apiError');
const { computeAuctionState } = require('./_helpers');

const router = express.Router();

router.use(requireAuth);

const ORDER_ERROR_MESSAGES = {
  ORDER_PAYMENT_DETAILS_REQUIRED:
    'Vui lòng nhập phương thức thanh toán và địa chỉ giao hàng.',
  ORDER_INVALID_STATE: 'Trạng thái đơn hàng không hợp lệ cho thao tác này.',
  ORDER_FORBIDDEN: 'Bạn không có quyền thực hiện thao tác này.',
  ORDER_NOT_FOUND: 'Đơn hàng không tồn tại hoặc đã bị xoá.',
  RATING_INVALID_SCORE: 'Điểm đánh giá không hợp lệ (chỉ chấp nhận +1 hoặc -1).',
  ORDER_CHAT_EMPTY: 'Vui lòng nhập nội dung tin nhắn.',
};

function mapOrderError(err, fallback) {
  const key = String(err?.code || err?.message || '').toUpperCase();
  if (key === 'ORDER_NOT_FOUND') return notFound(ORDER_ERROR_MESSAGES[key]);
  if (key === 'ORDER_FORBIDDEN') return forbidden(ORDER_ERROR_MESSAGES[key]);
  if (ORDER_ERROR_MESSAGES[key]) return badRequest(ORDER_ERROR_MESSAGES[key], { code: key });
  return badRequest(err?.message || fallback);
}

function buildOrderResponse(order, product, userId) {
  const { ORDER_STATUSES } = dataService;
  const isBuyer = String(order.buyerId || '') === String(userId || '');
  const isSeller = String(order.sellerId || '') === String(userId || '');
  const isCanceled = order.status === ORDER_STATUSES.CANCELED_BY_SELLER;

  const permissions = {
    isBuyer,
    isSeller,
    canSubmitPayment:
      isBuyer && order.status === ORDER_STATUSES.AWAITING_PAYMENT_DETAILS,
    canSellerConfirmShipment:
      isSeller && order.status === ORDER_STATUSES.PAYMENT_CONFIRMED_AWAITING_DELIVERY,
    canBuyerConfirmDelivery:
      isBuyer && order.status === ORDER_STATUSES.DELIVERY_CONFIRMED_READY_TO_RATE,
    canCancelOrder: isSeller && dataService.canSellerCancelOrder(order.status),
    canRate:
      (isBuyer || isSeller) &&
      order.status === ORDER_STATUSES.TRANSACTION_COMPLETED,
    isCanceled,
  };

  const steps = dataService.getOrderWorkflowMetadata();

  return {
    success: true,
    product: product ? serializeProductCard(product, { currentUserId: userId }) : null,
    order: {
      ...order,
      id: String(order.id),
      productId: String(order.productId),
      buyerId: order.buyerId != null ? String(order.buyerId) : null,
      sellerId: order.sellerId != null ? String(order.sellerId) : null,
      statusLabel: dataService.translateOrderStatus(order.status),
    },
    steps,
    permissions,
  };
}

async function loadOrder(req, res, next) {
  const orderId = Number(req.params.orderId);
  if (!Number.isFinite(orderId) || orderId <= 0) {
    return next(badRequest('Mã đơn hàng không hợp lệ.'));
  }
  const order = await dataService.getOrderById(orderId, { chatLimit: 100 });
  if (!order) {
    return next(notFound('Đơn hàng không tồn tại.'));
  }
  req.orderContext = order;
  return next();
}

function ensureParticipant(req, res, next) {
  const userId = String(req.currentUser?.id || '');
  const order = req.orderContext;
  if (
    String(order?.buyerId || '') !== userId &&
    String(order?.sellerId || '') !== userId
  ) {
    return next(forbidden('Bạn không có quyền truy cập đơn hàng này.'));
  }
  return next();
}

function ensureBuyer(req, res, next) {
  if (String(req.orderContext?.buyerId || '') !== String(req.currentUser?.id || '')) {
    return next(forbidden('Chỉ người thắng đấu giá mới thao tác được bước này.'));
  }
  return next();
}

function ensureSeller(req, res, next) {
  if (String(req.orderContext?.sellerId || '') !== String(req.currentUser?.id || '')) {
    return next(forbidden('Chỉ người bán mới thao tác được bước này.'));
  }
  return next();
}

router.get('/by-product/:productId', async (req, res) => {
  const productId = Number(req.params.productId);
  if (!Number.isFinite(productId) || productId <= 0) {
    throw badRequest('Mã sản phẩm không hợp lệ.');
  }

  const product = await dataService.getProductById(productId, {
    includeBannedSeller: true,
  });
  if (!product) {
    throw notFound('Sản phẩm không tồn tại.');
  }

  const { auctionClosed } = computeAuctionState(product);
  if (!auctionClosed) {
    throw badRequest('Phiên đấu giá chưa kết thúc nên chưa có đơn hàng.');
  }

  const userId = String(req.currentUser.id);
  const isSeller = String(product.seller?.id || '') === userId;
  const isWinner =
    product.highestBidder?.id && String(product.highestBidder.id) === userId;

  if (!isSeller && !isWinner) {
    throw forbidden('Bạn không có quyền truy cập đơn hàng của sản phẩm này.');
  }

  const order = await dataService.ensureOrderForProduct(product, { chatLimit: 100 });
  if (!order) {
    throw badRequest('Phiên đấu giá này không có người thắng nên không có đơn hàng.');
  }

  res.json(buildOrderResponse(order, product, userId));
});

router.get('/:orderId', loadOrder, ensureParticipant, async (req, res) => {
  const order = req.orderContext;
  const product = await dataService.getProductById(order.productId, {
    includeBannedSeller: true,
  });
  res.json(buildOrderResponse(order, product, req.currentUser.id));
});

router.post(
  '/:orderId/payment-details',
  loadOrder,
  ensureBuyer,
  invoiceImagesUpload,
  async (req, res) => {
    const uploadedFiles = req.files || [];
    try {
      const { paymentMethod, billingAddress, shippingAddress, note } = req.body || {};
      const proofPaths = uploadedFiles
        .map((file) => buildPublicUploadPath(file.path))
        .filter(Boolean);

      if (proofPaths.length === 0) {
        await cleanupFiles(uploadedFiles);
        throw badRequest('Vui lòng tải lên ít nhất một ảnh hoá đơn thanh toán.');
      }

      await dataService.submitOrderPaymentDetails({
        orderId: req.orderContext.id,
        buyerId: req.currentUser.id,
        paymentMethod,
        billingAddress,
        shippingAddress,
        paymentProof: JSON.stringify(proofPaths),
        note: note ? String(note).trim() : null,
      });

      const [updatedOrder, product] = await Promise.all([
        dataService.getOrderById(req.orderContext.id, { chatLimit: 100 }),
        dataService.getProductById(req.orderContext.productId, {
          includeBannedSeller: true,
        }),
      ]);

      res.json({
        ...buildOrderResponse(updatedOrder, product, req.currentUser.id),
        message: 'Đã gửi thông tin thanh toán và hoá đơn thành công.',
      });
    } catch (err) {
      await cleanupFiles(uploadedFiles);
      if (err.statusCode) throw err;
      throw mapOrderError(err, 'Không thể gửi thông tin thanh toán.');
    }
  }
);

router.post(
  '/:orderId/payment-confirmation',
  loadOrder,
  ensureSeller,
  shipmentProofImagesUpload,
  async (req, res) => {
    const uploadedFiles = req.files || [];
    try {
      const { carrier, trackingNumber, shippingDate, invoiceUrl } = req.body || {};
      const trimmedInvoiceUrl = invoiceUrl ? String(invoiceUrl).trim() : '';
      let safeInvoiceUrl = null;
      if (trimmedInvoiceUrl) {
        safeInvoiceUrl = sanitizeSafeHttpUrl(trimmedInvoiceUrl);
        if (!safeInvoiceUrl) {
          await cleanupFiles(uploadedFiles);
          throw badRequest('Liên kết chứng từ không hợp lệ (chỉ chấp nhận URL http:// hoặc https://).');
        }
      }
      const proofPaths = uploadedFiles
        .map((file) => buildPublicUploadPath(file.path))
        .filter(Boolean);

      await dataService.sellerConfirmPaymentAndShipment({
        orderId: req.orderContext.id,
        sellerId: req.currentUser.id,
        carrier: carrier ? String(carrier).trim() : null,
        trackingNumber: trackingNumber ? String(trackingNumber).trim() : null,
        shippingDate: shippingDate || null,
        invoiceUrl: safeInvoiceUrl,
        shipmentProofImages: proofPaths.length ? JSON.stringify(proofPaths) : null,
      });

      const [updatedOrder, product] = await Promise.all([
        dataService.getOrderById(req.orderContext.id, { chatLimit: 100 }),
        dataService.getProductById(req.orderContext.productId, {
          includeBannedSeller: true,
        }),
      ]);

      res.json({
        ...buildOrderResponse(updatedOrder, product, req.currentUser.id),
        message: 'Đã xác nhận thanh toán và cập nhật thông tin giao hàng.',
      });
    } catch (err) {
      await cleanupFiles(uploadedFiles);
      if (err.statusCode) throw err;
      throw mapOrderError(err, 'Không thể xác nhận thanh toán và giao hàng.');
    }
  }
);

router.post(
  '/:orderId/delivery-confirmation',
  loadOrder,
  ensureBuyer,
  async (req, res) => {
    try {
      await dataService.buyerConfirmDelivery({
        orderId: req.orderContext.id,
        buyerId: req.currentUser.id,
      });

      const [updatedOrder, product] = await Promise.all([
        dataService.getOrderById(req.orderContext.id, { chatLimit: 100 }),
        dataService.getProductById(req.orderContext.productId, {
          includeBannedSeller: true,
        }),
      ]);

      res.json({
        ...buildOrderResponse(updatedOrder, product, req.currentUser.id),
        message: 'Đã xác nhận nhận hàng thành công. Bạn có thể đánh giá giao dịch ngay bây giờ.',
      });
    } catch (err) {
      throw mapOrderError(err, 'Không thể xác nhận đã nhận hàng.');
    }
  }
);

router.post('/:orderId/cancel', loadOrder, ensureSeller, async (req, res) => {
  const reason = String(req.body?.reason || '').trim();
  if (!reason) {
    throw badRequest('Vui lòng nhập lý do hủy giao dịch.');
  }

  try {
    await dataService.cancelOrderBySeller({
      orderId: req.orderContext.id,
      sellerId: req.currentUser.id,
      reason,
    });

    const [updatedOrder, product] = await Promise.all([
      dataService.getOrderById(req.orderContext.id, { chatLimit: 100 }),
      dataService.getProductById(req.orderContext.productId, {
        includeBannedSeller: true,
      }),
    ]);

    res.json({
      ...buildOrderResponse(updatedOrder, product, req.currentUser.id),
      message: 'Đã hủy đơn hàng và cập nhật đánh giá cho người mua.',
    });
  } catch (err) {
    throw mapOrderError(err, 'Không thể hủy đơn hàng.');
  }
});

router.post('/:orderId/feedback', loadOrder, ensureParticipant, async (req, res) => {
  const order = req.orderContext;
  const userId = String(req.currentUser.id);
  const { ORDER_STATUSES } = dataService;

  if (order.status !== ORDER_STATUSES.TRANSACTION_COMPLETED) {
    throw badRequest('Chỉ có thể đánh giá sau khi giao dịch hoàn tất.');
  }

  const score = Number(req.body?.score);
  if (![1, -1].includes(score)) {
    throw badRequest('Điểm đánh giá không hợp lệ (chọn +1 hoặc -1).');
  }

  const comment = String(req.body?.comment || '').trim().slice(0, 1000);
  const isBuyer = String(order.buyerId || '') === userId;
  const toUserId = isBuyer ? order.sellerId : order.buyerId;

  if (!toUserId) {
    throw badRequest('Không xác định được đối tác giao dịch để đánh giá.');
  }

  try {
    await dataService.upsertOrderRating({
      orderId: order.id,
      productId: order.productId,
      fromUserId: req.currentUser.id,
      toUserId,
      score,
      comment,
    });

    const [updatedOrder, product] = await Promise.all([
      dataService.getOrderById(order.id, { chatLimit: 100 }),
      dataService.getProductById(order.productId, { includeBannedSeller: true }),
    ]);

    res.json({
      ...buildOrderResponse(updatedOrder, product, req.currentUser.id),
      message: 'Đã lưu đánh giá giao dịch thành công.',
    });
  } catch (err) {
    throw mapOrderError(err, 'Không thể lưu đánh giá.');
  }
});

router.post('/:orderId/chat', loadOrder, ensureParticipant, async (req, res) => {
  const message = String(req.body?.message || '').trim();
  if (!message) {
    throw badRequest('Vui lòng nhập nội dung tin nhắn.');
  }
  if (message.length > 2000) {
    throw badRequest('Tin nhắn quá dài (tối đa 2000 ký tự).');
  }

  try {
    await dataService.appendOrderMessage({
      orderId: req.orderContext.id,
      senderId: req.currentUser.id,
      message,
    });

    const [updatedOrder, product] = await Promise.all([
      dataService.getOrderById(req.orderContext.id, { chatLimit: 100 }),
      dataService.getProductById(req.orderContext.productId, {
        includeBannedSeller: true,
      }),
    ]);

    res.status(201).json(buildOrderResponse(updatedOrder, product, req.currentUser.id));
  } catch (err) {
    throw mapOrderError(err, 'Không thể gửi tin nhắn.');
  }
});

module.exports = router;
