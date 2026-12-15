const { maskName, resolveRoles, sanitizeHtml } = require('./format');

function serializeSelfUser(user) {
  if (!user) return null;
  const ratingPlus = Number(user.ratingPlus || 0);
  const ratingMinus = Number(user.ratingMinus || 0);
  const ratingTotal = ratingPlus + ratingMinus;
  const ratingPercent = ratingTotal > 0 ? Math.round((ratingPlus / ratingTotal) * 100) : null;

  return {
    id: String(user.id),
    name: user.name,
    email: user.email,
    address: user.address || '',
    dateOfBirth: user.dateOfBirth || null,
    role: user.role,
    roles: resolveRoles(user),
    status: user.status || 'active',
    ratingPlus,
    ratingMinus,
    ratingTotal,
    ratingPercent,
    watchlistIds: Array.isArray(user.watchlistIds) ? user.watchlistIds : [],
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function serializeAdminUser(user) {
  if (!user) return null;
  const ratingPlus = Number(user.ratingPlus || 0);
  const ratingMinus = Number(user.ratingMinus || 0);
  const ratingTotal = ratingPlus + ratingMinus;
  return {
    id: String(user.id),
    name: user.name,
    email: user.email,
    address: user.address || '',
    dateOfBirth: user.dateOfBirth || null,
    role: user.role,
    status: user.status || 'active',
    ratingPlus,
    ratingMinus,
    ratingTotal,
    ratingPercent: ratingTotal > 0 ? Math.round((ratingPlus / ratingTotal) * 100) : null,
    createdAt: user.createdAt,
  };
}

function serializePublicSeller(seller) {
  if (!seller) return null;
  return {
    id: seller.id != null ? String(seller.id) : null,
    name: seller.name || 'Người bán',
    ratingPlus: Number(seller.ratingPlus || 0),
    ratingMinus: Number(seller.ratingMinus || 0),
    ratingScore: seller.ratingScore ?? 100,
    status: seller.status || 'active',
    responseTime: seller.responseTime || '12 giờ',
    badges: seller.badges || [],
  };
}

function serializePublicHighestBidder(bidder, { revealFullName = false } = {}) {
  if (!bidder || !bidder.id) {
    return null;
  }
  const ratingPlus = Number(bidder.ratingPlus || 0);
  const ratingMinus = Number(bidder.ratingMinus || 0);
  const total = ratingPlus + ratingMinus;
  return {
    id: String(bidder.id),
    name: revealFullName ? bidder.name : maskName(bidder.name),
    maskedName: maskName(bidder.name),
    ratingPlus,
    ratingMinus,
    ratingPercent: total > 0 ? Math.round((ratingPlus / total) * 100) : null,
  };
}

function serializeProductCard(product, { currentUserId = null } = {}) {
  if (!product) return null;
  const isOwner = currentUserId && String(product.seller?.id) === String(currentUserId);
  const isLeader = currentUserId && product.highestBidder?.id && String(product.highestBidder.id) === String(currentUserId);

  return {
    id: String(product.id),
    title: product.title,
    summary: product.summary || '',
    startPrice: product.startPrice,
    currentPrice: product.currentPrice,
    bidStep: product.bidStep,
    buyNowPrice: product.buyNowPrice,
    autoExtend: Boolean(product.autoExtend),
    startDate: product.startDate,
    endDate: product.endDate,
    status: product.status,
    bidCount: Number(product.bidCount || 0),
    categoryId: product.categoryId != null ? String(product.categoryId) : null,
    categoryPath: product.categoryPath || [],
    images: product.images || [],
    thumbnail: product.images?.[0] || null,
    watchers: Number(product.watchers || 0),
    isWatching: Boolean(product.isWatching),
    isNew: Boolean(product.isNew),
    highestBid: product.highestBid ?? null,
    highestBidder: serializePublicHighestBidder(product.highestBidder, { revealFullName: Boolean(isLeader) }),
    seller: serializePublicSeller(product.seller),
    isOwner: Boolean(isOwner),
    ...(product.myBid !== undefined ? { myBid: product.myBid } : {}),
    ...(product.isWinning !== undefined ? { isWinning: product.isWinning } : {}),
    ...(product.bidStatus !== undefined ? { bidStatus: product.bidStatus } : {}),
    ...(product.order !== undefined ? { order: product.order } : {}),
    ...(product.auctionEnded !== undefined ? { auctionEnded: product.auctionEnded } : {}),
  };
}

function serializeProductDetail(product, { currentUser = null, isSellerOfProduct = false } = {}) {
  if (!product) return null;
  const currentUserId = currentUser?.id ? String(currentUser.id) : null;
  const card = serializeProductCard(product, { currentUserId });

  const bids = (product.bids || []).map((bid) => {
    const isSelf = currentUserId && String(bid.bidderId) === currentUserId;
    const plus = Number(bid.ratingPlus || 0);
    const minus = Number(bid.ratingMinus || 0);
    const total = plus + minus;
    return {
      id: String(bid.id),
      bidderId: String(bid.bidderId),
      userName: isSellerOfProduct || isSelf ? bid.userName : maskName(bid.userName),
      maskedName: maskName(bid.userName),
      amount: bid.amount,
      isAuto: Boolean(bid.isAuto),
      time: bid.time,
      isRejected: Boolean(bid.isRejected),
      isSelf: Boolean(isSelf),
      ratingPlus: plus,
      ratingMinus: minus,
      ratingPercent: total > 0 ? Math.round((plus / total) * 100) : null,
    };
  });

  const questions = (product.questions || []).map((q) => ({
    id: String(q.id),
    question: q.question,
    askedBy: q.askedRole === 'seller' ? q.askedBy : q.askedBy,
    askedById: q.askedById != null ? String(q.askedById) : null,
    askedAt: q.askedAt,
    askedRole: q.askedRole,
    answers: (q.answers || []).map((a) => ({
      id: String(a.id),
      text: a.text,
      answeredBy: a.answeredBy,
      answeredById: a.answeredById != null ? String(a.answeredById) : null,
      answeredAt: a.answeredAt,
    })),
  }));

  return {
    ...card,
    description: sanitizeHtml(product.description || ''),
    appendedDescriptions: (product.appendedDescriptions || []).map((entry) => ({
      ...entry,
      content: sanitizeHtml(entry.content || ''),
    })),
    shippingOptions: product.shippingOptions || [],
    paymentMethods: product.paymentMethods || [],
    bids,
    questions,
  };
}

module.exports = {
  serializeSelfUser,
  serializeAdminUser,
  serializePublicSeller,
  serializePublicHighestBidder,
  serializeProductCard,
  serializeProductDetail,
};
