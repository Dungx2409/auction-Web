const { describe, it, before, after, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');

const app = require('../src/app');
const dataService = require('../src/services/dataService');
const mailer = require('../src/services/mailer');
const { ApiError } = require('../src/utils/apiError');
const {
  computeAuctionState,
  buildBidState,
  buildBuyNowState,
  applyWatchState,
} = require('../src/routes/_helpers');
const {
  startTestServer,
  makeAuthCookie,
  makeSampleUser,
  makeSampleProduct,
} = require('./_testHelpers');

describe('Auction helpers: state, bid eligibility & buy-now rules', () => {
  it('computes auction state for active, expired, draft, removed and ended products', () => {
    const active = makeSampleProduct();
    assert.equal(computeAuctionState(active).auctionClosed, false);

    const expired = makeSampleProduct({ endDate: new Date(Date.now() - 1000).toISOString() });
    assert.equal(computeAuctionState(expired).auctionClosed, true);
    assert.equal(computeAuctionState(expired).isExpiredByTime, true);

    assert.equal(computeAuctionState(makeSampleProduct({ status: 'draft' })).auctionClosed, true);
    assert.equal(computeAuctionState(makeSampleProduct({ status: 'removed' })).auctionClosed, true);
    assert.equal(computeAuctionState(makeSampleProduct({ status: 'ended' })).auctionClosed, true);
  });

  it('enforces >= 80% rating rule, 0-rating seller approval, owner/admin/rejected blocks', () => {
    const product = makeSampleProduct();

    // Guest
    assert.equal(buildBidState(product, null).requiresLogin, true);

    // Owner cannot bid
    assert.equal(buildBidState(product, makeSampleUser({ id: 200, role: 'seller' })).canBid, false);

    // Rejected bidder blocked
    assert.equal(buildBidState(product, makeSampleUser({ id: 101 }), { isRejected: true }).canBid, false);

    // Admin cannot bid
    assert.equal(buildBidState(product, makeSampleUser({ id: 1, role: 'admin' })).canBid, false);

    // Rating < 80% blocked (7/10 = 70%)
    const lowRated = makeSampleUser({ id: 103, ratingPlus: 7, ratingMinus: 3 });
    assert.equal(buildBidState(product, lowRated).canBid, false);

    // Rating >= 80% allowed (8/10 = 80%)
    const goodRated = makeSampleUser({ id: 104, ratingPlus: 8, ratingMinus: 2 });
    const goodState = buildBidState(product, goodRated);
    assert.equal(goodState.canBid, true);
    assert.equal(goodState.nextMinimumBid, 1600000);

    // 0-rating bidder needs approval unless approved
    const newBidder = makeSampleUser({ id: 105, ratingPlus: 0, ratingMinus: 0 });
    assert.equal(buildBidState(product, newBidder).needsApproval, true);
    assert.equal(buildBidState(product, newBidder).canBid, false);

    const approvedProduct = makeSampleProduct({ bidRequest: { status: 'approved' } });
    assert.equal(buildBidState(approvedProduct, newBidder).canBid, true);

    // First bid minimum equals startPrice when bidCount === 0
    const freshProduct = makeSampleProduct({ bidCount: 0, startPrice: 1000000, currentPrice: 1000000 });
    assert.equal(buildBidState(freshProduct, goodRated).nextMinimumBid, 1000000);
  });

  it('hides Buy Now when currentPrice >= buyNowPrice and blocks owner/admin/rejected', () => {
    const bidder = makeSampleUser({ id: 101 });
    const overpriced = makeSampleProduct({ currentPrice: 5000000, buyNowPrice: 5000000 });
    assert.equal(buildBuyNowState(overpriced, bidder), null);

    const normal = makeSampleProduct({ currentPrice: 1500000, buyNowPrice: 5000000 });
    assert.equal(buildBuyNowState(normal, bidder).canBuyNow, true);
    assert.equal(buildBuyNowState(normal, bidder, { isSellerOfProduct: true }).canBuyNow, false);
    assert.equal(buildBuyNowState(normal, bidder, { isRejected: true }).canBuyNow, false);
    assert.equal(buildBuyNowState(normal, makeSampleUser({ id: 1, role: 'admin' })).canBuyNow, false);
  });

  it('applies watchlist state to arrays and single objects', () => {
    const items = applyWatchState([{ id: 1 }, { id: 2 }], new Set(['2']));
    assert.equal(items[0].isWatching, false);
    assert.equal(items[1].isWatching, true);
  });
});

describe('Product & Bidding HTTP routes (/api/products)', () => {
  let srv;

  before(async () => {
    srv = await startTestServer(app);
  });

  after(async () => {
    mock.restoreAll();
    await srv.close();
  });

  afterEach(() => mock.restoreAll());

  it('hides draft products from guests/other users but shows to owner and admin', async () => {
    const draftProduct = makeSampleProduct({ id: 600, status: 'draft', highestBidder: null });
    const owner = makeSampleUser({ id: 200, role: 'seller' });
    const other = makeSampleUser({ id: 101, role: 'bidder' });
    const admin = makeSampleUser({ id: 1, role: 'admin' });

    mock.method(dataService, 'getProductById', async () => draftProduct);
    mock.method(dataService, 'getRelatedProducts', async () => []);
    mock.method(dataService, 'getRejectedBiddersForProduct', async () => []);
    mock.method(dataService, 'getBidRequest', async () => null);
    mock.method(dataService, 'isBidderRejected', async () => false);
    mock.method(dataService, 'getAutoBid', async () => null);
    mock.method(dataService, 'getWatchlistProductIds', async () => []);
    mock.method(dataService, 'ensureOrderForProduct', async () => null);
    mock.method(dataService, 'getUserById', async (id) => {
      if (id === 200) return owner;
      if (id === 101) return other;
      if (id === 1) return admin;
      return null;
    });

    const guestRes = await srv.request('GET', '/api/products/600');
    assert.equal(guestRes.status, 404);

    const otherRes = await srv.request('GET', '/api/products/600', { cookie: makeAuthCookie(other) });
    assert.equal(otherRes.status, 404);

    const ownerRes = await srv.request('GET', '/api/products/600', { cookie: makeAuthCookie(owner) });
    assert.equal(ownerRes.status, 200);

    const adminRes = await srv.request('GET', '/api/products/600', { cookie: makeAuthCookie(admin) });
    assert.equal(adminRes.status, 200);
  });

  it('validates bid amount and step increment on POST /api/products/:id/bids', async () => {
    const bidder = makeSampleUser({ id: 101, ratingPlus: 9, ratingMinus: 1 });
    const product = makeSampleProduct({ id: 500, currentPrice: 1500000, bidStep: 100000, bidCount: 2 });

    mock.method(dataService, 'getUserById', async () => bidder);
    mock.method(dataService, 'getWatchlistProductIds', async () => []);
    mock.method(dataService, 'getProductById', async () => product);
    mock.method(dataService, 'isBidderRejected', async () => false);
    mock.method(dataService, 'getBidRequest', async () => null);
    mock.method(dataService, 'placeBid', async () => ({ autoExtended: true }));
    mock.method(dataService, 'processAutoBids', async () => ({ processed: false }));
    mock.method(mailer, 'sendBidSuccessEmail', async () => ({ skipped: true }));
    mock.method(mailer, 'sendBidNotificationToSeller', async () => ({ skipped: true }));
    mock.method(mailer, 'sendOutbidNotificationEmail', async () => ({ skipped: true }));

    // Below minimum (1,550,000 < 1,600,000)
    const tooLow = await srv.request('POST', '/api/products/500/bids', {
      cookie: makeAuthCookie(bidder),
      body: { amount: 1550000 },
    });
    assert.equal(tooLow.status, 400);

    // Wrong step increment (1,650,000 not multiple of 100,000 above 1,500,000)
    const badStep = await srv.request('POST', '/api/products/500/bids', {
      cookie: makeAuthCookie(bidder),
      body: { amount: 1650000 },
    });
    assert.equal(badStep.status, 400);

    // Valid bid succeeds
    const valid = await srv.request('POST', '/api/products/500/bids', {
      cookie: makeAuthCookie(bidder),
      body: { amount: 1600000 },
    });
    assert.equal(valid.status, 200);
    assert.equal(valid.json.autoExtended, true);
  });

  it('handles buy-now eligibility, rejects when price >= buyNowPrice, and creates order', async () => {
    const bidder = makeSampleUser({ id: 101, role: 'bidder' });
    const admin = makeSampleUser({ id: 1, role: 'admin' });
    const product = makeSampleProduct({ id: 500 });

    mock.method(dataService, 'getUserById', async (id) => (id === 1 ? admin : bidder));
    mock.method(dataService, 'getWatchlistProductIds', async () => []);
    mock.method(dataService, 'getProductById', async () => product);
    mock.method(dataService, 'isBidderRejected', async () => false);
    mock.method(mailer, 'sendBuyNowNotificationEmails', async () => ({ skipped: true }));

    const adminRes = await srv.request('POST', '/api/products/500/buy-now', {
      cookie: makeAuthCookie(admin),
    });
    assert.equal(adminRes.status, 403);

    const buyNowStub = mock.method(dataService, 'buyProductNow', async () => {
      throw new ApiError(400, 'Giá đấu hiện tại đã đạt hoặc vượt giá Mua ngay.', {
        code: 'BUY_NOW_NOT_AVAILABLE',
      });
    });

    const unavailableRes = await srv.request('POST', '/api/products/500/buy-now', {
      cookie: makeAuthCookie(bidder),
    });
    assert.equal(unavailableRes.status, 400);

    buyNowStub.mock.mockImplementation(async () => ({ orderId: 999, totalPrice: 5000000 }));
    const okRes = await srv.request('POST', '/api/products/500/buy-now', {
      cookie: makeAuthCookie(bidder),
    });
    assert.equal(okRes.status, 200);
    assert.equal(okRes.json.orderId, '999');
  });

  it('enforces seller ownership on Q&A answers and supports watchlist toggle', async () => {
    const bidder = makeSampleUser({ id: 101, role: 'bidder' });
    const seller = makeSampleUser({ id: 200, role: 'seller' });
    const product = makeSampleProduct({ id: 500 });

    mock.method(dataService, 'getUserById', async (id) => (id === 200 ? seller : bidder));
    mock.method(dataService, 'getWatchlistProductIds', async () => []);
    mock.method(dataService, 'getProductById', async () => product);
    mock.method(dataService, 'getQuestionById', async () => ({ id: 12, productId: 500, text: 'Box included?' }));
    mock.method(dataService, 'createAnswer', async () => 55);
    mock.method(dataService, 'getQuestionParticipantsForNotification', async () => []);
    mock.method(dataService, 'addToWatchlist', async () => ({ isWatching: true, watchers: 4 }));

    const forbiddenAnswer = await srv.request('POST', '/api/products/500/questions/12/answers', {
      cookie: makeAuthCookie(bidder),
      body: { answer: 'Not my product' },
    });
    assert.equal(forbiddenAnswer.status, 403);

    const okAnswer = await srv.request('POST', '/api/products/500/questions/12/answers', {
      cookie: makeAuthCookie(seller),
      body: { answer: 'Yes, full box and papers.' },
    });
    assert.equal(okAnswer.status, 201);
    assert.equal(okAnswer.json.answerId, '55');

    const watchRes = await srv.request('POST', '/api/products/500/watchlist', {
      cookie: makeAuthCookie(bidder),
      body: { action: 'add' },
    });
    assert.equal(watchRes.status, 200);
    assert.equal(watchRes.json.isWatching, true);
  });
});
