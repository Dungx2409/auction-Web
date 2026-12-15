const { ACCESS_COOKIE_NAME, signAccessToken } = require('../src/utils/jwt');

async function startTestServer(app) {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const baseUrl = `http://127.0.0.1:${address.port}`;
      resolve({
        server,
        baseUrl,
        async close() {
          await new Promise((res) => server.close(() => res()));
        },
        async request(method, pathname, { body, headers = {}, cookie } = {}) {
          const reqHeaders = {
            Accept: 'application/json',
            ...headers,
          };
          if (cookie) {
            reqHeaders.Cookie = cookie;
          }
          let reqBody;
          if (body !== undefined) {
            reqHeaders['Content-Type'] = 'application/json';
            reqBody = JSON.stringify(body);
          }

          const response = await fetch(`${baseUrl}${pathname}`, {
            method,
            headers: reqHeaders,
            body: reqBody,
          });

          const text = await response.text();
          let json = null;
          try {
            json = text ? JSON.parse(text) : null;
          } catch {
            json = null;
          }

          const setCookies =
            typeof response.headers.getSetCookie === 'function'
              ? response.headers.getSetCookie()
              : [];

          return {
            status: response.status,
            headers: response.headers,
            setCookies,
            json,
            text,
          };
        },
      });
    });
    server.on('error', reject);
  });
}

function makeAuthCookie(user) {
  const token = signAccessToken(user);
  return `${ACCESS_COOKIE_NAME}=${token}`;
}

function makeSampleUser(overrides = {}) {
  return {
    id: 101,
    name: 'Nguyen Van A',
    email: 'bidder@example.com',
    address: '123 Le Loi, Q1, TP.HCM',
    dateOfBirth: '1998-05-10',
    role: 'bidder',
    status: 'active',
    ratingPlus: 9,
    ratingMinus: 1,
    passwordHash: '$2a$10$abcdefghijklmnopqrstuv',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeSampleProduct(overrides = {}) {
  const futureDate = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString();
  return {
    id: 500,
    title: 'Vintage Mechanical Watch Limited Edition',
    summary: 'Classic mechanical timepiece in mint condition with full box.',
    description: '<p>Authentic watch in <strong>mint condition</strong>.</p>',
    appendedDescriptions: [],
    startPrice: 1000000,
    currentPrice: 1500000,
    bidStep: 100000,
    buyNowPrice: 5000000,
    autoExtend: true,
    startDate: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    endDate: futureDate,
    status: 'active',
    bidCount: 2,
    categoryId: 10,
    categoryPath: [{ id: '1', name: 'Fashion' }, { id: '10', name: 'Watches' }],
    images: ['/uploads/products/seller_200/product_500/main.jpg'],
    watchers: 3,
    highestBid: 1500000,
    highestBidder: {
      id: 102,
      name: 'Tran Thi Bich',
      email: 'leader@example.com',
      ratingPlus: 10,
      ratingMinus: 0,
    },
    seller: {
      id: 200,
      name: 'Luxury Seller',
      email: 'seller@example.com',
      ratingPlus: 25,
      ratingMinus: 1,
      status: 'active',
    },
    bids: [
      {
        id: 1,
        bidderId: 102,
        userName: 'Tran Thi Bich',
        amount: 1500000,
        isAuto: false,
        time: new Date().toISOString(),
        ratingPlus: 10,
        ratingMinus: 0,
      },
    ],
    questions: [],
    ...overrides,
  };
}

module.exports = {
  startTestServer,
  makeAuthCookie,
  makeSampleUser,
  makeSampleProduct,
};
