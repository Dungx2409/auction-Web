const { getKnex } = require('./shared/dbUtils');
const { baseProductQuery, applyActiveSellerFilter, hydrateProducts } = require('./productService');
const { ApiError } = require('../utils/apiError');

async function getWatchlistForUser(userId) {
  if (!userId) return [];
  const db = getKnex();
  const query = baseProductQuery(db)
    .innerJoin('watchlists as w', 'w.product_id', 'p.id')
    .where('w.user_id', userId)
    .orderBy('w.created_at', 'desc')
    .select('w.created_at as watch_created_at');
  applyActiveSellerFilter(query);
  const rows = await query;

  const products = await hydrateProducts(rows);
  return products.map((product, index) => ({
    addedAt: rows[index].watch_created_at,
    product: {
      ...product,
      isWatching: true,
    },
  }));
}

async function getWatchlistProductIds(userId) {
  if (!userId) return [];
  const db = getKnex();
  const rows = await db('watchlists').select('product_id').where('user_id', userId);
  return rows.map((row) => String(row.product_id));
}

async function countWatchersForProduct(productId) {
  if (!productId) return 0;
  const db = getKnex();
  const result = await db('watchlists')
    .where('product_id', productId)
    .count({ count: '*' })
    .first();
  return Number(result?.count ?? result?.cnt ?? result?.total ?? 0);
}

async function getWatchersForProduct(productId) {
  if (!productId) return [];
  const db = getKnex();
  const rows = await db('watchlists as w')
    .innerJoin('users as u', 'u.id', 'w.user_id')
    .select('u.id', 'u.full_name as name', 'u.email')
    .where('w.product_id', productId)
    .whereNotNull('u.email');
  return rows.map((row) => ({
    id: row.id,
    name: row.name || `User #${row.id}`,
    email: row.email,
  }));
}

async function getBiddersForProduct(productId) {
  if (!productId) return [];
  const db = getKnex();
  const rows = await db('bids as b')
    .innerJoin('users as u', 'u.id', 'b.bidder_id')
    .select('u.id', 'u.full_name as name', 'u.email')
    .where('b.product_id', productId)
    .whereNotNull('u.email')
    .groupBy('u.id', 'u.full_name', 'u.email');
  return rows.map((row) => ({
    id: row.id,
    name: row.name || `User #${row.id}`,
    email: row.email,
  }));
}

async function addToWatchlist(userId, productId) {
  if (!userId || !productId) return { isWatching: false, watchers: 0 };
  const db = getKnex();
  await db('watchlists')
    .insert({
      user_id: userId,
      product_id: productId,
      created_at: db.fn.now(),
    })
    .onConflict(['user_id', 'product_id'])
    .merge({ created_at: db.fn.now() });

  const watchers = await countWatchersForProduct(productId);
  return { isWatching: true, watchers };
}

async function removeFromWatchlist(userId, productId) {
  if (!userId || !productId) return { isWatching: false, watchers: 0 };
  const db = getKnex();
  await db('watchlists').where({ user_id: userId, product_id: productId }).del();
  const watchers = await countWatchersForProduct(productId);
  return { isWatching: false, watchers };
}

function mapBidRequest(row) {
  if (!row) return null;
  return {
    id: row.id,
    productId: row.product_id,
    bidderId: row.bidder_id,
    status: row.status,
    message: row.message,
    sellerNote: row.seller_note,
    approvedBy: row.approved_by,
    respondedAt: row.responded_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function getBidRequest(productId, bidderId) {
  if (!productId || !bidderId) return null;
  const db = getKnex();
  const row = await db('bid_requests')
    .where({ product_id: productId, bidder_id: bidderId })
    .first();
  return mapBidRequest(row);
}

async function getBidRequestsBySeller(sellerId, { status } = {}) {
  if (!sellerId) return [];
  const db = getKnex();
  const rows = await db('bid_requests as r')
    .leftJoin('products as p', 'p.id', 'r.product_id')
    .leftJoin('users as b', 'b.id', 'r.bidder_id')
    .select(
      'r.id',
      'r.product_id',
      'r.bidder_id',
      'r.status',
      'r.message',
      'r.seller_note',
      'r.created_at',
      'r.responded_at',
      'p.title as product_title',
      'b.full_name as bidder_name',
      'b.email as bidder_email',
      'b.rating_pos as bidder_rating_pos',
      'b.rating_neg as bidder_rating_neg'
    )
    .where('p.seller_id', sellerId)
    .modify((qb) => {
      if (status) {
        qb.where('r.status', status);
      }
    })
    .orderBy('r.created_at', 'asc');

  return rows.map((row) => ({
    id: row.id,
    status: row.status,
    message: row.message,
    productId: row.product_id,
    productTitle: row.product_title,
    bidderId: row.bidder_id,
    bidderName: row.bidder_name || 'Người mua',
    bidderEmail: row.bidder_email,
    bidderRatingPlus: Number(row.bidder_rating_pos || 0),
    bidderRatingMinus: Number(row.bidder_rating_neg || 0),
    createdAt: row.created_at,
    respondedAt: row.responded_at,
    sellerNote: row.seller_note,
  }));
}

async function createBidRequest({ productId, bidderId, message }) {
  if (!productId || !bidderId) {
    throw new ApiError(400, 'Thiếu thông tin yêu cầu đấu giá.', { code: 'MISSING_BID_REQUEST_INFO' });
  }
  const db = getKnex();
  const trimmedMessage = typeof message === 'string' ? message.trim().slice(0, 800) : null;
  const existing = await db('bid_requests')
    .where({ product_id: productId, bidder_id: bidderId })
    .first();

  if (existing) {
    if (existing.status === 'approved') {
      return { request: mapBidRequest(existing), status: 'approved', updated: false };
    }

    const nextPayload = {
      message: trimmedMessage,
      updated_at: db.fn.now(),
    };

    if (existing.status === 'rejected') {
      nextPayload.status = 'pending';
      nextPayload.seller_note = null;
      nextPayload.approved_by = null;
      nextPayload.responded_at = null;
    }

    await db('bid_requests').where({ id: existing.id }).update(nextPayload);
    const updatedRow = await db('bid_requests').where({ id: existing.id }).first();
    return { request: mapBidRequest(updatedRow), status: updatedRow.status, updated: true };
  }

  const [inserted] = await db('bid_requests')
    .insert({
      product_id: productId,
      bidder_id: bidderId,
      status: 'pending',
      message: trimmedMessage,
      created_at: db.fn.now(),
      updated_at: db.fn.now(),
    })
    .returning('*');
  return { request: mapBidRequest(inserted), status: 'pending', created: true };
}

async function updateBidRequestStatus({ requestId, sellerId, action, note }) {
  if (!requestId || !sellerId) {
    throw new ApiError(400, 'Thiếu thông tin xử lý yêu cầu đấu giá.', {
      code: 'MISSING_BID_REQUEST_INFO',
    });
  }
  const db = getKnex();
  const normalizedAction = action === 'approve' || action === 'approved' ? 'approved' : 'rejected';
  const row = await db('bid_requests as r')
    .leftJoin('products as p', 'p.id', 'r.product_id')
    .leftJoin('users as b', 'b.id', 'r.bidder_id')
    .select(
      'r.id',
      'r.product_id',
      'r.bidder_id',
      'p.seller_id',
      'p.title as product_title',
      'b.full_name as bidder_name',
      'b.email as bidder_email'
    )
    .where('r.id', requestId)
    .first();

  if (!row) {
    throw new ApiError(404, 'Không tìm thấy yêu cầu tham gia đấu giá.', {
      code: 'BID_REQUEST_NOT_FOUND',
    });
  }

  if (String(row.seller_id) !== String(sellerId)) {
    throw new ApiError(403, 'Bạn không phải chủ sở hữu sản phẩm này.', {
      code: 'NOT_PRODUCT_OWNER',
    });
  }

  const sellerNote = note ? note.trim().slice(0, 800) : null;

  await db('bid_requests')
    .where({ id: requestId })
    .update({
      status: normalizedAction,
      seller_note: sellerNote,
      approved_by: normalizedAction === 'approved' ? sellerId : null,
      responded_at: db.fn.now(),
      updated_at: db.fn.now(),
    });

  const updated = await db('bid_requests').where({ id: requestId }).first();
  return {
    ...mapBidRequest(updated),
    productId: row.product_id,
    productTitle: row.product_title,
    bidderId: row.bidder_id,
    bidderName: row.bidder_name,
    bidderEmail: row.bidder_email,
    sellerNote,
    approved: normalizedAction === 'approved',
  };
}

// ========== Auto-Extend Helper ==========

async function maybeAutoExtendProduct(trx, product) {
  if (!product || !Boolean(product.auto_extend) || !product.end_time) {
    return { autoExtended: false, endDate: product?.end_time || null };
  }

  const rows = await trx('system_settings')
    .whereIn('key', ['auto_extend_threshold_minutes', 'auto_extend_amount_minutes'])
    .select('key', 'value');

  const settings = {};
  rows.forEach((row) => {
    settings[row.key] = row.value;
  });

  const parsedThreshold = Number(settings.auto_extend_threshold_minutes);
  const parsedExtend = Number(settings.auto_extend_amount_minutes);
  const thresholdMinutes = Number.isFinite(parsedThreshold) && parsedThreshold > 0 ? parsedThreshold : 5;
  const extendMinutes = Number.isFinite(parsedExtend) && parsedExtend > 0 ? parsedExtend : 10;

  const currentEndMs = new Date(product.end_time).getTime();
  const remainingMs = currentEndMs - Date.now();

  if (remainingMs > 0 && remainingMs <= thresholdMinutes * 60 * 1000) {
    const newEndTime = new Date(currentEndMs + extendMinutes * 60 * 1000);
    await trx('products')
      .where({ id: product.id })
      .update({
        end_time: newEndTime,
        updated_at: trx.fn.now(),
      });
    return { autoExtended: true, endDate: newEndTime };
  }

  return { autoExtended: false, endDate: product.end_time };
}

// ========== Race-Safe Bid Placement ==========

async function placeBid({ productId, bidderId, amount }) {
  if (!productId || !bidderId || !Number.isFinite(Number(amount))) {
    throw new ApiError(400, 'Thông tin đặt giá không hợp lệ.', { code: 'INVALID_BID_INPUT' });
  }

  const numericAmount = Number(amount);
  const db = getKnex();

  return db.transaction(async (trx) => {
    const product = await trx('products').where({ id: productId }).forUpdate().first();
    if (!product) {
      throw new ApiError(404, 'Không tìm thấy sản phẩm.', { code: 'PRODUCT_NOT_FOUND' });
    }

    if (
      product.status !== 'active' ||
      (product.end_time && new Date(product.end_time).getTime() <= Date.now())
    ) {
      throw new ApiError(400, 'Phiên đấu giá đã kết thúc.', { code: 'AUCTION_ENDED' });
    }

    if (String(product.seller_id) === String(bidderId)) {
      throw new ApiError(400, 'Bạn không thể đặt giá sản phẩm của chính mình.', {
        code: 'CANNOT_BID_OWN_PRODUCT',
      });
    }

    const rejection = await trx('bid_rejections')
      .where({ product_id: productId, bidder_id: bidderId })
      .first();
    if (rejection) {
      throw new ApiError(403, 'Bạn đã bị từ chối tham gia đấu giá sản phẩm này.', {
        code: 'BIDDER_REJECTED',
      });
    }

    const currentBidCount = Number(product.bid_count || 0);
    const currentPrice = Number(product.current_price ?? product.start_price ?? 0);
    const startPrice = Number(product.start_price ?? 0);
    const step = Number(product.step_price || 0);

    const minBid = currentBidCount > 0 ? currentPrice + step : startPrice;
    if (numericAmount < minBid) {
      throw new ApiError(400, `Giá đặt phải tối thiểu ${minBid.toLocaleString('vi-VN')} ₫.`, {
        code: 'BID_TOO_LOW',
        details: { minBid },
      });
    }

    if (step > 0) {
      const diff = numericAmount - minBid;
      const remainder = ((diff % step) + step) % step;
      const distanceFromStep = Math.min(remainder, step - remainder);
      if (distanceFromStep > 0.01) {
        throw new ApiError(400, 'Giá đặt phải là bội số hợp lệ của bước giá.', {
          code: 'INVALID_BID_STEP',
          details: { minBid, step },
        });
      }
    }

    const nextBidCount = currentBidCount + 1;

    await trx('bids').insert({
      product_id: productId,
      bidder_id: bidderId,
      bid_price: numericAmount,
      is_auto: false,
      created_at: trx.fn.now(),
    });

    await trx('products')
      .where({ id: productId })
      .update({
        current_price: numericAmount,
        bid_count: nextBidCount,
        updated_at: trx.fn.now(),
      });

    const { autoExtended, endDate } = await maybeAutoExtendProduct(trx, product);

    return {
      productId,
      bidderId,
      amount: numericAmount,
      bidCount: nextBidCount,
      autoExtended,
      endDate,
    };
  });
}

// ========== Bidder Rejections ==========

async function isBidderRejected(productId, bidderId) {
  if (!productId || !bidderId) return false;
  const db = getKnex();
  const rejection = await db('bid_rejections')
    .where({ product_id: productId, bidder_id: bidderId })
    .first();
  return Boolean(rejection);
}

async function rejectBidder({ productId, bidderId, sellerId, reason }) {
  if (!productId || !bidderId || !sellerId) {
    throw new ApiError(400, 'Thiếu thông tin từ chối người đấu giá.', {
      code: 'MISSING_REJECT_INFO',
    });
  }

  const db = getKnex();

  return db.transaction(async (trx) => {
    const product = await trx('products').where({ id: productId }).forUpdate().first();
    if (!product) {
      throw new ApiError(404, 'Không tìm thấy sản phẩm.', { code: 'PRODUCT_NOT_FOUND' });
    }

    if (String(product.seller_id) !== String(sellerId)) {
      throw new ApiError(403, 'Bạn không phải chủ sở hữu sản phẩm này.', {
        code: 'NOT_PRODUCT_OWNER',
      });
    }

    const existing = await trx('bid_rejections')
      .where({ product_id: productId, bidder_id: bidderId })
      .first();
    if (existing) {
      return { alreadyRejected: true };
    }

    // Determine who was the highest valid bidder prior to this rejection
    const previousHighestBid = await trx('bids as b')
      .where('b.product_id', productId)
      .whereNotExists(function () {
        this.select(1)
          .from('bid_rejections as br')
          .whereRaw('br.product_id = b.product_id AND br.bidder_id = b.bidder_id');
      })
      .orderBy('b.bid_price', 'desc')
      .orderBy('b.created_at', 'asc')
      .first();

    const wasHighestBidder = Boolean(
      previousHighestBid && String(previousHighestBid.bidder_id) === String(bidderId)
    );
    const previousPrice = product.current_price;

    await trx('bid_rejections').insert({
      product_id: productId,
      bidder_id: bidderId,
      reason: reason ? String(reason).trim().slice(0, 500) : null,
      created_at: trx.fn.now(),
    });

    // Remove rejected bidder's auto-bid so they cannot proxy-bid anymore
    await trx('auto_bids').where({ product_id: productId, bidder_id: bidderId }).del();

    // Recompute highest valid bid and valid bid count excluding ALL rejected bidders
    const highestRemainingBid = await trx('bids as b')
      .where('b.product_id', productId)
      .whereNotExists(function () {
        this.select(1)
          .from('bid_rejections as br')
          .whereRaw('br.product_id = b.product_id AND br.bidder_id = b.bidder_id');
      })
      .orderBy('b.bid_price', 'desc')
      .orderBy('b.created_at', 'asc')
      .first();

    const remainingCountRow = await trx('bids as b')
      .where('b.product_id', productId)
      .whereNotExists(function () {
        this.select(1)
          .from('bid_rejections as br')
          .whereRaw('br.product_id = b.product_id AND br.bidder_id = b.bidder_id');
      })
      .count({ count: '*' })
      .first();

    const remainingBidCount = Number(remainingCountRow?.count || 0);
    const nextPrice = highestRemainingBid ? highestRemainingBid.bid_price : product.start_price;

    await trx('products')
      .where({ id: productId })
      .update({
        current_price: nextPrice,
        bid_count: remainingBidCount,
        updated_at: trx.fn.now(),
      });

    const rejectedBidder = await trx('users').where({ id: bidderId }).first();
    let newHighestBidder = null;

    if (wasHighestBidder && highestRemainingBid) {
      const nextBidderUser = await trx('users')
        .where({ id: highestRemainingBid.bidder_id })
        .first();
      newHighestBidder = {
        id: highestRemainingBid.bidder_id,
        name: nextBidderUser?.full_name || 'Ẩn danh',
        email: nextBidderUser?.email,
        bidAmount: highestRemainingBid.bid_price,
      };
    }

    return {
      rejected: true,
      rejectedBidder: {
        id: bidderId,
        name: rejectedBidder?.full_name || 'Ẩn danh',
        email: rejectedBidder?.email,
      },
      wasHighestBidder,
      newHighestBidder,
      previousPrice,
      productTitle: product.title,
    };
  });
}

async function getRejectedBiddersForProduct(productId) {
  if (!productId) return [];
  const db = getKnex();
  const rows = await db('bid_rejections as r')
    .leftJoin('users as u', 'u.id', 'r.bidder_id')
    .select(
      'r.id',
      'r.bidder_id',
      'r.reason',
      'r.created_at',
      'u.full_name as bidder_name',
      'u.email as bidder_email'
    )
    .where('r.product_id', productId)
    .orderBy('r.created_at', 'desc');

  return rows.map((row) => ({
    id: row.id,
    bidderId: row.bidder_id,
    bidderName: row.bidder_name || 'Người mua',
    bidderEmail: row.bidder_email,
    reason: row.reason,
    createdAt: row.created_at,
  }));
}

async function unrejectBidder({ productId, bidderId, sellerId }) {
  if (!productId || !bidderId || !sellerId) {
    throw new ApiError(400, 'Thiếu thông tin bỏ từ chối người đấu giá.', {
      code: 'MISSING_UNREJECT_INFO',
    });
  }

  const db = getKnex();

  const product = await db('products').where({ id: productId }).first();
  if (!product) {
    throw new ApiError(404, 'Không tìm thấy sản phẩm.', { code: 'PRODUCT_NOT_FOUND' });
  }

  if (String(product.seller_id) !== String(sellerId)) {
    throw new ApiError(403, 'Bạn không phải chủ sở hữu sản phẩm này.', {
      code: 'NOT_PRODUCT_OWNER',
    });
  }

  const existing = await db('bid_rejections')
    .where({ product_id: productId, bidder_id: bidderId })
    .first();

  if (!existing) {
    return { notFound: true };
  }

  await db('bid_rejections').where({ product_id: productId, bidder_id: bidderId }).del();

  const bidder = await db('users').where({ id: bidderId }).first();

  return {
    success: true,
    bidder: {
      id: bidderId,
      name: bidder?.full_name || 'Ẩn danh',
      email: bidder?.email,
    },
    productTitle: product.title,
  };
}

// ========== Auto-Bid Functions ==========

async function getAutoBid(productId, bidderId) {
  if (!productId || !bidderId) return null;
  const db = getKnex();
  const row = await db('auto_bids')
    .where({ product_id: productId, bidder_id: bidderId })
    .first();
  if (!row) return null;
  return {
    id: row.id,
    productId: row.product_id,
    bidderId: row.bidder_id,
    maxPrice: Number(row.max_price),
    createdAt: row.created_at,
  };
}

async function setAutoBid({ productId, bidderId, maxPrice }) {
  if (!productId || !bidderId || !Number.isFinite(Number(maxPrice))) {
    throw new ApiError(400, 'Thông tin đấu giá tự động không hợp lệ.', {
      code: 'INVALID_AUTO_BID_INPUT',
    });
  }

  const numericMaxPrice = Number(maxPrice);
  if (numericMaxPrice <= 0) {
    throw new ApiError(400, 'Giá tối đa phải lớn hơn 0.', { code: 'MAX_PRICE_MUST_BE_POSITIVE' });
  }

  const db = getKnex();

  const product = await db('products').where({ id: productId }).first();
  if (!product) {
    throw new ApiError(404, 'Không tìm thấy sản phẩm.', { code: 'PRODUCT_NOT_FOUND' });
  }

  if (product.status !== 'active') {
    throw new ApiError(400, 'Phiên đấu giá không còn hoạt động.', { code: 'AUCTION_NOT_ACTIVE' });
  }

  if (product.end_time && new Date(product.end_time) <= new Date()) {
    throw new ApiError(400, 'Phiên đấu giá đã kết thúc.', { code: 'AUCTION_ENDED' });
  }

  if (String(product.seller_id) === String(bidderId)) {
    throw new ApiError(400, 'Bạn không thể đặt giá sản phẩm của chính mình.', {
      code: 'CANNOT_BID_OWN_PRODUCT',
    });
  }

  const rejected = await isBidderRejected(productId, bidderId);
  if (rejected) {
    throw new ApiError(403, 'Bạn đã bị từ chối tham gia đấu giá sản phẩm này.', {
      code: 'BIDDER_REJECTED',
    });
  }

  const currentPrice = Number(product.current_price ?? product.start_price ?? 0);
  const bidStep = Number(product.step_price || 0);
  const minRequired = Number(product.bid_count || 0) > 0 ? currentPrice + bidStep : currentPrice;

  if (numericMaxPrice < minRequired) {
    const error = new ApiError(
      400,
      `Giá tối đa phải tối thiểu ${minRequired.toLocaleString('vi-VN')} ₫.`,
      {
        code: 'MAX_PRICE_TOO_LOW',
        details: { minRequired },
      }
    );
    error.minRequired = minRequired;
    throw error;
  }

  await db('auto_bids')
    .insert({
      product_id: productId,
      bidder_id: bidderId,
      max_price: numericMaxPrice,
      created_at: db.fn.now(),
    })
    .onConflict(['product_id', 'bidder_id'])
    .merge({
      max_price: numericMaxPrice,
      created_at: db.fn.now(),
    });

  return {
    productId,
    bidderId,
    maxPrice: numericMaxPrice,
  };
}

async function removeAutoBid(productId, bidderId) {
  if (!productId || !bidderId) return false;
  const db = getKnex();
  const deleted = await db('auto_bids')
    .where({ product_id: productId, bidder_id: bidderId })
    .del();
  return deleted > 0;
}

async function processAutoBids({ productId, currentBidAmount, currentBidderId }) {
  const db = getKnex();

  return db.transaction(async (trx) => {
    const latestProduct = await trx('products').where({ id: productId }).forUpdate().first();
    if (!latestProduct || latestProduct.status !== 'active') {
      return { processed: false, reason: 'PRODUCT_NOT_ACTIVE' };
    }

    if (latestProduct.end_time && new Date(latestProduct.end_time) <= new Date()) {
      return { processed: false, reason: 'AUCTION_ENDED' };
    }

    const allAutoBids = await trx('auto_bids as ab')
      .leftJoin('users as u', 'u.id', 'ab.bidder_id')
      .where('ab.product_id', productId)
      .whereNotExists(function () {
        this.select(1)
          .from('bid_rejections as br')
          .whereRaw('br.product_id = ab.product_id AND br.bidder_id = ab.bidder_id');
      })
      .andWhere((builder) => {
        builder.whereNull('u.status').orWhere('u.status', '<>', 'banned');
      })
      .select(
        'ab.bidder_id',
        'ab.max_price',
        'ab.created_at',
        'u.full_name as bidder_name',
        'u.email as bidder_email'
      )
      .orderBy('ab.max_price', 'desc')
      .orderBy('ab.created_at', 'asc');

    if (allAutoBids.length === 0) {
      return { processed: false, reason: 'NO_AUTO_BIDS' };
    }

    const currentPrice = Number(currentBidAmount);
    const step = Math.max(0, Number(latestProduct.step_price || 0));
    let runningBidCount = Number(latestProduct.bid_count || 0);

    // Build contender list combining all active auto-bids and the current bidder
    const contenders = allAutoBids.map((ab) => {
      const isCurrent = String(ab.bidder_id) === String(currentBidderId);
      const maxPrice = Number(ab.max_price);
      return {
        bidderId: ab.bidder_id,
        maxPrice,
        effectiveMax: isCurrent ? Math.max(currentPrice, maxPrice) : maxPrice,
        createdAt: new Date(ab.created_at).getTime(),
        name: ab.bidder_name || 'Ẩn danh',
        email: ab.bidder_email || null,
        isAutoBid: true,
      };
    });

    const currentBidderHasAutoBid = contenders.some(
      (c) => String(c.bidderId) === String(currentBidderId)
    );

    if (currentBidderId && !currentBidderHasAutoBid) {
      const currentUser = await trx('users')
        .where({ id: currentBidderId })
        .select('id', 'full_name', 'email')
        .first();
      contenders.push({
        bidderId: currentBidderId,
        maxPrice: currentPrice,
        effectiveMax: currentPrice,
        createdAt: 0,
        name: currentUser?.full_name || 'Ẩn danh',
        email: currentUser?.email || null,
        isAutoBid: false,
      });
    }

    // Sort contenders by highest effectiveMax DESC, then earliest createdAt ASC
    contenders.sort((a, b) => {
      if (b.effectiveMax !== a.effectiveMax) {
        return b.effectiveMax - a.effectiveMax;
      }
      return a.createdAt - b.createdAt;
    });

    const top = contenders[0];
    const second = contenders[1] || null;
    const minNextBid = currentPrice + step;

    const topIsNotCurrent = String(top.bidderId) !== String(currentBidderId);
    const topCanOutbid = top.isAutoBid && top.maxPrice >= minNextBid && (step > 0 || top.maxPrice > currentPrice);
    const secondCanChallengeCurrent =
      !topIsNotCurrent &&
      top.isAutoBid &&
      second &&
      second.isAutoBid &&
      second.maxPrice >= minNextBid &&
      (step > 0 || second.maxPrice > currentPrice);

    if (!(topIsNotCurrent && topCanOutbid) && !secondCanChallengeCurrent) {
      return { processed: false, reason: 'NO_BIDS_NEEDED' };
    }

    const secondMax = Math.max(currentPrice, second ? second.effectiveMax : currentPrice);
    let finalPrice;
    if (top.maxPrice === secondMax) {
      finalPrice = top.maxPrice;
    } else {
      finalPrice = Math.min(top.maxPrice, Math.max(minNextBid, secondMax + step));
    }

    const bidsPlaced = [];

    // Optionally record the runner-up's competing auto-bid for transparent history (at most 2 inserts total)
    if (
      second &&
      second.isAutoBid &&
      second.maxPrice > currentPrice &&
      second.maxPrice < finalPrice
    ) {
      runningBidCount += 1;
      await trx('bids').insert({
        product_id: productId,
        bidder_id: second.bidderId,
        bid_price: second.maxPrice,
        is_auto: true,
        created_at: trx.fn.now(),
      });
      bidsPlaced.push({
        bidderId: second.bidderId,
        bidderName: second.name,
        bidderEmail: second.email,
        amount: second.maxPrice,
      });
    }

    // Record the winning proxy bid
    runningBidCount += 1;
    await trx('bids').insert({
      product_id: productId,
      bidder_id: top.bidderId,
      bid_price: finalPrice,
      is_auto: true,
      created_at: trx.fn.now(),
    });
    bidsPlaced.push({
      bidderId: top.bidderId,
      bidderName: top.name,
      bidderEmail: top.email,
      amount: finalPrice,
    });

    await trx('products')
      .where({ id: productId })
      .update({
        current_price: finalPrice,
        bid_count: runningBidCount,
        updated_at: trx.fn.now(),
      });

    const { autoExtended, endDate } = await maybeAutoExtendProduct(trx, latestProduct);

    // Notify losing auto-bidders whose bidderId !== top.bidderId
    const outbidEvents = contenders
      .filter((c) => c.isAutoBid && String(c.bidderId) !== String(top.bidderId) && c.email)
      .map((loser) => ({
        bidderId: loser.bidderId,
        bidderName: loser.name,
        bidderEmail: loser.email,
        previousAmount: loser.maxPrice,
        newAmount: finalPrice,
        outbidBy: top.bidderId,
      }));

    return {
      processed: true,
      bidsPlaced,
      outbidEvents,
      finalPrice,
      finalBidCount: runningBidCount,
      autoExtended,
      endDate,
      autoBid: {
        bidderId: top.bidderId,
        bidderName: top.name,
        bidderEmail: top.email,
        amount: finalPrice,
        bidCount: runningBidCount,
      },
      productTitle: latestProduct.title,
    };
  });
}

async function getAutoBidsForProduct(productId) {
  if (!productId) return [];
  const db = getKnex();
  const rows = await db('auto_bids as ab')
    .leftJoin('users as u', 'u.id', 'ab.bidder_id')
    .where('ab.product_id', productId)
    .select(
      'ab.id',
      'ab.product_id',
      'ab.bidder_id',
      'ab.max_price',
      'ab.created_at',
      'u.full_name as bidder_name',
      'u.email as bidder_email'
    )
    .orderBy('ab.max_price', 'desc')
    .orderBy('ab.created_at', 'asc');

  return rows.map((row) => ({
    id: row.id,
    productId: row.product_id,
    bidderId: row.bidder_id,
    bidderName: row.bidder_name || `User #${row.bidder_id}`,
    bidderEmail: row.bidder_email,
    maxPrice: Number(row.max_price),
    createdAt: row.created_at,
  }));
}

module.exports = {
  getWatchlistForUser,
  getWatchlistProductIds,
  addToWatchlist,
  removeFromWatchlist,
  countWatchersForProduct,
  getWatchersForProduct,
  getBiddersForProduct,
  maybeAutoExtendProduct,
  placeBid,
  getBidRequest,
  getBidRequestsBySeller,
  createBidRequest,
  updateBidRequestStatus,
  isBidderRejected,
  rejectBidder,
  unrejectBidder,
  getRejectedBiddersForProduct,
  // Auto-bid functions
  getAutoBid,
  setAutoBid,
  removeAutoBid,
  processAutoBids,
  getAutoBidsForProduct,
};
