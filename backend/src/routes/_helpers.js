const { resolveRoles } = require('../utils/format');

function buildWatchSet(ids = []) {
  return new Set((Array.isArray(ids) ? ids : []).map((id) => String(id)));
}

function applyWatchState(productsOrOne, watchSet) {
  const set = watchSet instanceof Set ? watchSet : buildWatchSet(watchSet);
  if (Array.isArray(productsOrOne)) {
    return productsOrOne.map((item) =>
      item ? { ...item, isWatching: set.has(String(item.id)) } : item
    );
  }
  if (!productsOrOne) return productsOrOne;
  return {
    ...productsOrOne,
    isWatching: set.has(String(productsOrOne.id)),
  };
}

function computeAuctionState(product) {
  if (!product) {
    return {
      auctionClosed: true,
      auctionClosedReason: 'Sản phẩm không tồn tại.',
      isExpiredByTime: false,
    };
  }
  const normalizedStatus = String(product.status || 'active').toLowerCase();
  const isExpiredByTime = Boolean(
    product.endDate && new Date(product.endDate).getTime() <= Date.now()
  );

  if (normalizedStatus === 'removed') {
    return {
      auctionClosed: true,
      auctionClosedReason: 'Sản phẩm đã bị gỡ khỏi hệ thống.',
      isExpiredByTime,
    };
  }
  if (normalizedStatus === 'draft') {
    return {
      auctionClosed: true,
      auctionClosedReason: 'Sản phẩm đang ở trạng thái nháp và chưa mở đấu giá.',
      isExpiredByTime,
    };
  }
  if (normalizedStatus !== 'active') {
    return {
      auctionClosed: true,
      auctionClosedReason: 'Phiên đấu giá đã kết thúc.',
      isExpiredByTime,
    };
  }
  if (isExpiredByTime) {
    return {
      auctionClosed: true,
      auctionClosedReason: 'Phiên đấu giá đã hết thời gian.',
      isExpiredByTime: true,
    };
  }

  return {
    auctionClosed: false,
    auctionClosedReason: null,
    isExpiredByTime: false,
  };
}

function buildBidState(product, user, { isRejected = false } = {}) {
  const bidStep = Number(product?.bidStep || 100000);
  const bidCount = Number(product?.bidCount || 0);
  const startPrice = Number(product?.startPrice || 0);
  const currentPrice = Number(product?.currentPrice ?? startPrice);
  const bidBase = bidCount > 0 ? currentPrice : startPrice;
  const nextMinimumBid = bidCount > 0 ? currentPrice + bidStep : startPrice;
  const suggestedBid = nextMinimumBid;
  const { auctionClosed, auctionClosedReason } = computeAuctionState(product);

  const base = {
    canBid: false,
    requiresLogin: false,
    isOwner: false,
    isRejected: Boolean(isRejected),
    auctionClosed,
    auctionClosedReason,
    reason: null,
    bidBase,
    bidStep,
    nextMinimumBid,
    suggestedBid,
    ratingPlus: 0,
    ratingMinus: 0,
    ratingTotal: 0,
    ratingPercent: null,
    meetsRatingRequirement: false,
    needsApproval: false,
    approvalStatus: product?.bidRequest?.status || null,
    bidRequest: product?.bidRequest || null,
    canRequestApproval: false,
  };

  if (!user) {
    return {
      ...base,
      requiresLogin: true,
      reason: auctionClosed
        ? auctionClosedReason
        : 'Vui lòng đăng nhập để tham gia đấu giá.',
    };
  }

  const ratingPlus = Number(user.ratingPlus || 0);
  const ratingMinus = Number(user.ratingMinus || 0);
  const ratingTotal = ratingPlus + ratingMinus;
  const ratingPercent =
    ratingTotal > 0 ? Math.round((ratingPlus / ratingTotal) * 100) : null;
  const hasRatings = ratingTotal > 0;
  const meetsRatingRequirement = hasRatings ? ratingPlus / ratingTotal >= 0.8 : false;

  const withRatings = {
    ...base,
    ratingPlus,
    ratingMinus,
    ratingTotal,
    ratingPercent,
    meetsRatingRequirement,
  };

  if (String(product?.seller?.id || '') === String(user.id)) {
    return {
      ...withRatings,
      isOwner: true,
      reason: 'Bạn không thể tự đấu giá sản phẩm của chính mình.',
    };
  }

  if (isRejected) {
    return {
      ...withRatings,
      isRejected: true,
      reason: 'Bạn đã bị người bán từ chối tham gia đấu giá sản phẩm này.',
    };
  }

  if (auctionClosed) {
    return {
      ...withRatings,
      reason: auctionClosedReason || 'Phiên đấu giá đã kết thúc.',
    };
  }

  const roles = resolveRoles(user);
  const isSellerRole = roles.includes('seller');
  const isAllowedRole = roles.includes('bidder') || isSellerRole;

  if (!isAllowedRole) {
    return {
      ...withRatings,
      reason: 'Tài khoản quản trị viên không thể tham gia đấu giá.',
    };
  }

  const approvalStatus = product?.bidRequest?.status || null;
  const hasApproval = approvalStatus === 'approved';
  const eligibleByRating = hasRatings
    ? meetsRatingRequirement
    : isSellerRole || hasApproval;
  const needsApproval = !hasRatings && !isSellerRole && !hasApproval;
  const canRequestApproval = needsApproval && approvalStatus !== 'pending';

  let reason = null;
  if (hasRatings && !meetsRatingRequirement) {
    reason =
      'Điểm đánh giá của bạn dưới 80%, không đủ điều kiện tham gia đấu giá sản phẩm này.';
  } else if (needsApproval) {
    if (approvalStatus === 'pending') {
      reason = 'Yêu cầu xin phép đấu giá của bạn đang chờ người bán xét duyệt.';
    } else if (approvalStatus === 'rejected') {
      reason = 'Người bán đã từ chối yêu cầu xin phép đấu giá của bạn.';
    } else {
      reason =
        'Bạn chưa có điểm đánh giá nào. Vui lòng gửi yêu cầu xin phép người bán trước khi đấu giá.';
    }
  }

  return {
    ...withRatings,
    canBid: eligibleByRating,
    needsApproval,
    approvalStatus,
    canRequestApproval,
    reason,
  };
}

function buildBuyNowState(
  product,
  user,
  { auctionClosed = false, isSellerOfProduct = false, isRejected = false } = {}
) {
  const buyNowPrice = Number(product?.buyNowPrice || 0);
  if (
    !product ||
    !Number.isFinite(buyNowPrice) ||
    buyNowPrice <= 0 ||
    auctionClosed ||
    Number(product.currentPrice || 0) >= buyNowPrice
  ) {
    return null;
  }

  if (!user) {
    return {
      available: true,
      canBuyNow: false,
      requiresLogin: true,
      isOwner: false,
      isRejected: false,
      price: buyNowPrice,
      reason: 'Vui lòng đăng nhập để mua ngay.',
    };
  }

  if (isSellerOfProduct) {
    return {
      available: true,
      canBuyNow: false,
      requiresLogin: false,
      isOwner: true,
      isRejected: false,
      price: buyNowPrice,
      reason: 'Bạn không thể mua ngay sản phẩm của chính mình.',
    };
  }

  if (isRejected) {
    return {
      available: true,
      canBuyNow: false,
      requiresLogin: false,
      isOwner: false,
      isRejected: true,
      price: buyNowPrice,
      reason: 'Bạn đã bị người bán từ chối tham gia sản phẩm này.',
    };
  }

  const roles = resolveRoles(user);
  const isAllowedRole = roles.includes('bidder') || roles.includes('seller');
  if (!isAllowedRole) {
    return {
      available: true,
      canBuyNow: false,
      requiresLogin: false,
      isOwner: false,
      isRejected: false,
      price: buyNowPrice,
      reason: 'Tài khoản quản trị viên không thể thực hiện mua ngay.',
    };
  }

  return {
    available: true,
    canBuyNow: true,
    requiresLogin: false,
    isOwner: false,
    isRejected: false,
    price: buyNowPrice,
    reason: null,
  };
}

module.exports = {
  buildWatchSet,
  applyWatchState,
  computeAuctionState,
  buildBidState,
  buildBuyNowState,
};
