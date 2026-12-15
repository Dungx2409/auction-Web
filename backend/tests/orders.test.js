const { describe, it, before, after, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');

const app = require('../src/app');
const dataService = require('../src/services/dataService');
const {
  ORDER_STATUSES,
  translateOrderStatus,
  canSellerCancelOrder,
  getOrderWorkflowMetadata,
} = require('../src/services/orderService');
const {
  startTestServer,
  makeAuthCookie,
  makeSampleUser,
  makeSampleProduct,
} = require('./_testHelpers');

function makeSampleOrder(overrides = {}) {
  return {
    id: 700,
    productId: 500,
    sellerId: 200,
    buyerId: 101,
    status: ORDER_STATUSES.PAYMENT_CONFIRMED_AWAITING_DELIVERY,
    totalPrice: 1500000,
    cancelReason: null,
    buyer: { id: 101, name: 'Buyer One', ratingPlus: 5, ratingMinus: 0 },
    seller: { id: 200, name: 'Seller One', ratingPlus: 20, ratingMinus: 1 },
    invoice: null,
    shipment: null,
    chatMessages: [],
    ratings: { buyerToSeller: null, sellerToBuyer: null },
    ...overrides,
  };
}

describe('Order service helpers', () => {
  it('translates statuses, checks cancelability, and returns 4-step workflow metadata', () => {
    assert.equal(translateOrderStatus(ORDER_STATUSES.AWAITING_PAYMENT_DETAILS), 'Chờ thông tin thanh toán');
    assert.equal(translateOrderStatus('unknown_status'), 'Không xác định');

    assert.equal(canSellerCancelOrder(ORDER_STATUSES.AWAITING_PAYMENT_DETAILS), true);
    assert.equal(canSellerCancelOrder(ORDER_STATUSES.PAYMENT_CONFIRMED_AWAITING_DELIVERY), true);
    assert.equal(canSellerCancelOrder(ORDER_STATUSES.DELIVERY_CONFIRMED_READY_TO_RATE), true);
    assert.equal(canSellerCancelOrder(ORDER_STATUSES.TRANSACTION_COMPLETED), false);
    assert.equal(canSellerCancelOrder(ORDER_STATUSES.CANCELED_BY_SELLER), false);

    const steps = getOrderWorkflowMetadata();
    assert.equal(steps.length, 4);
  });
});

describe('Orders HTTP routes (/api/orders)', () => {
  let srv;
  const buyer = makeSampleUser({ id: 101, role: 'bidder' });
  const seller = makeSampleUser({ id: 200, role: 'seller' });
  const outsider = makeSampleUser({ id: 999, role: 'bidder' });

  before(async () => {
    srv = await startTestServer(app);
  });

  after(async () => {
    mock.restoreAll();
    await srv.close();
  });

  afterEach(() => mock.restoreAll());

  function stubUsers() {
    mock.method(dataService, 'getUserById', async (id) => {
      if (id === 101) return buyer;
      if (id === 200) return seller;
      if (id === 999) return outsider;
      return null;
    });
    mock.method(dataService, 'getWatchlistProductIds', async () => []);
  }

  it('enforces participant access on GET /api/orders/:orderId', async () => {
    stubUsers();
    mock.method(dataService, 'getOrderById', async () => makeSampleOrder());
    mock.method(dataService, 'getProductById', async () => makeSampleProduct());

    const guestRes = await srv.request('GET', '/api/orders/700');
    assert.equal(guestRes.status, 401);

    const outsiderRes = await srv.request('GET', '/api/orders/700', {
      cookie: makeAuthCookie(outsider),
    });
    assert.equal(outsiderRes.status, 403);

    const buyerRes = await srv.request('GET', '/api/orders/700', {
      cookie: makeAuthCookie(buyer),
    });
    assert.equal(buyerRes.status, 200);
    assert.equal(buyerRes.json.permissions.isBuyer, true);
    assert.equal(buyerRes.json.permissions.isSeller, false);
  });

  it('rejects javascript: invoiceUrl and buyer access on payment-confirmation', async () => {
    stubUsers();
    let capturedInvoiceUrl = null;
    mock.method(dataService, 'getOrderById', async () => makeSampleOrder());
    mock.method(dataService, 'getProductById', async () => makeSampleProduct());
    mock.method(dataService, 'sellerConfirmPaymentAndShipment', async (payload) => {
      capturedInvoiceUrl = payload.invoiceUrl;
    });

    // Buyer cannot confirm shipment
    const buyerForbidden = await srv.request('POST', '/api/orders/700/payment-confirmation', {
      cookie: makeAuthCookie(buyer),
      body: { carrier: 'GHN', trackingNumber: 'GHN123' },
    });
    assert.equal(buyerForbidden.status, 403);

    // Malicious javascript: URL rejected
    const xssRes = await srv.request('POST', '/api/orders/700/payment-confirmation', {
      cookie: makeAuthCookie(seller),
      body: {
        carrier: 'GHN',
        trackingNumber: 'GHN123',
        invoiceUrl: 'javascript:alert(document.domain)',
      },
    });
    assert.equal(xssRes.status, 400);

    // Valid https URL accepted
    const okRes = await srv.request('POST', '/api/orders/700/payment-confirmation', {
      cookie: makeAuthCookie(seller),
      body: {
        carrier: 'GHN',
        trackingNumber: 'GHN123',
        invoiceUrl: 'https://shipping.example.com/waybill/123',
      },
    });
    assert.equal(okRes.status, 200);
    assert.equal(capturedInvoiceUrl, 'https://shipping.example.com/waybill/123');
  });

  it('enforces buyer-only delivery confirmation and seller-only cancel with reason', async () => {
    stubUsers();
    mock.method(dataService, 'getOrderById', async () =>
      makeSampleOrder({ status: ORDER_STATUSES.DELIVERY_CONFIRMED_READY_TO_RATE })
    );
    mock.method(dataService, 'getProductById', async () => makeSampleProduct());
    mock.method(dataService, 'buyerConfirmDelivery', async () => {});
    mock.method(dataService, 'cancelOrderBySeller', async () => {});

    const sellerDelivery = await srv.request('POST', '/api/orders/700/delivery-confirmation', {
      cookie: makeAuthCookie(seller),
    });
    assert.equal(sellerDelivery.status, 403);

    const buyerDelivery = await srv.request('POST', '/api/orders/700/delivery-confirmation', {
      cookie: makeAuthCookie(buyer),
    });
    assert.equal(buyerDelivery.status, 200);

    const emptyCancel = await srv.request('POST', '/api/orders/700/cancel', {
      cookie: makeAuthCookie(seller),
      body: { reason: '   ' },
    });
    assert.equal(emptyCancel.status, 400);

    const validCancel = await srv.request('POST', '/api/orders/700/cancel', {
      cookie: makeAuthCookie(seller),
      body: { reason: 'Người thắng không thanh toán' },
    });
    assert.equal(validCancel.status, 200);
  });

  it('validates order feedback state/score and chat length limits', async () => {
    stubUsers();
    const orderStub = mock.method(dataService, 'getOrderById', async () =>
      makeSampleOrder({ status: ORDER_STATUSES.AWAITING_PAYMENT_DETAILS })
    );
    mock.method(dataService, 'getProductById', async () => makeSampleProduct());
    mock.method(dataService, 'upsertOrderRating', async () => {});
    mock.method(dataService, 'appendOrderMessage', async () => {});

    // Cannot rate before completion
    const earlyRate = await srv.request('POST', '/api/orders/700/feedback', {
      cookie: makeAuthCookie(buyer),
      body: { score: 1, comment: 'Great!' },
    });
    assert.equal(earlyRate.status, 400);

    // Completed order: invalid score rejected, +1 accepted
    orderStub.mock.mockImplementation(async () =>
      makeSampleOrder({ status: ORDER_STATUSES.TRANSACTION_COMPLETED })
    );
    const badScore = await srv.request('POST', '/api/orders/700/feedback', {
      cookie: makeAuthCookie(buyer),
      body: { score: 5, comment: 'Invalid' },
    });
    assert.equal(badScore.status, 400);

    const goodScore = await srv.request('POST', '/api/orders/700/feedback', {
      cookie: makeAuthCookie(buyer),
      body: { score: 1, comment: 'Fast shipping!' },
    });
    assert.equal(goodScore.status, 200);

    // Chat validation
    const emptyChat = await srv.request('POST', '/api/orders/700/chat', {
      cookie: makeAuthCookie(buyer),
      body: { message: '' },
    });
    assert.equal(emptyChat.status, 400);

    const longChat = await srv.request('POST', '/api/orders/700/chat', {
      cookie: makeAuthCookie(buyer),
      body: { message: 'x'.repeat(2001) },
    });
    assert.equal(longChat.status, 400);

    const okChat = await srv.request('POST', '/api/orders/700/chat', {
      cookie: makeAuthCookie(buyer),
      body: { message: 'Mình đã chuyển khoản xong.' },
    });
    assert.equal(okChat.status, 201);
  });
});
