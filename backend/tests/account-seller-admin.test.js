const { describe, it, before, after, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');

const app = require('../src/app');
const dataService = require('../src/services/dataService');
const userStore = require('../src/services/userStore');
const mailer = require('../src/services/mailer');
const {
  startTestServer,
  makeAuthCookie,
  makeSampleUser,
  makeSampleProduct,
} = require('./_testHelpers');

describe('Account, Seller, Admin & Public User routes', () => {
  let srv;

  before(async () => {
    srv = await startTestServer(app);
  });

  after(async () => {
    mock.restoreAll();
    await srv.close();
  });

  afterEach(() => mock.restoreAll());

  it('prevents mass assignment and requires current password to change email/password', async () => {
    const hash = await bcrypt.hash('oldpass123', 4);
    const bidder = makeSampleUser({
      id: 101,
      email: 'bidder@example.com',
      role: 'bidder',
      passwordHash: hash,
    });

    let lastUpdates = null;
    mock.method(dataService, 'getUserById', async () => bidder);
    mock.method(dataService, 'getWatchlistProductIds', async () => []);
    mock.method(dataService, 'getUserByEmail', async () => null);
    mock.method(userStore, 'updateUser', async (uid, updates) => {
      lastUpdates = updates;
      return { ...bidder, ...updates };
    });

    // Attempting to inject role/status via profile PATCH is ignored
    const profileRes = await srv.request('PATCH', '/api/account/profile', {
      cookie: makeAuthCookie(bidder),
      body: {
        name: 'Updated Bidder',
        address: '999 Tran Hung Dao',
        role: 'admin',
        status: 'active',
        ratingPlus: 9999,
      },
    });
    assert.equal(profileRes.status, 200);
    assert.equal(lastUpdates.role, undefined);
    assert.equal(lastUpdates.status, undefined);
    assert.equal(lastUpdates.ratingPlus, undefined);

    // Changing email without currentPassword rejected
    const noPassEmail = await srv.request('PATCH', '/api/account/profile', {
      cookie: makeAuthCookie(bidder),
      body: {
        name: 'Updated Bidder',
        address: '999 Tran Hung Dao',
        email: 'newemail@example.com',
      },
    });
    assert.equal(noPassEmail.status, 400);

    // Password change validates old password and max length 128
    const badOldPass = await srv.request('PATCH', '/api/account/password', {
      cookie: makeAuthCookie(bidder),
      body: {
        currentPassword: 'wrongpassword',
        newPassword: 'newpassword123',
        confirmPassword: 'newpassword123',
      },
    });
    assert.equal(badOldPass.status, 400);

    const tooLongPass = await srv.request('PATCH', '/api/account/password', {
      cookie: makeAuthCookie(bidder),
      body: {
        currentPassword: 'oldpass123',
        newPassword: 'a'.repeat(129),
        confirmPassword: 'a'.repeat(129),
      },
    });
    assert.equal(tooLongPass.status, 400);

    const okPass = await srv.request('PATCH', '/api/account/password', {
      cookie: makeAuthCookie(bidder),
      body: {
        currentPassword: 'oldpass123',
        newPassword: 'newpassword123',
        confirmPassword: 'newpassword123',
      },
    });
    assert.equal(okPass.status, 200);
  });

  it('enforces seller RBAC, ownership, append-only description sanitization, and bid-protected deletion', async () => {
    const bidder = makeSampleUser({ id: 101, role: 'bidder' });
    const sellerA = makeSampleUser({ id: 200, role: 'seller' });
    const sellerB = makeSampleUser({ id: 201, role: 'seller' });
    const product = makeSampleProduct({ id: 500, bidCount: 2 });

    mock.method(dataService, 'getUserById', async (id) => {
      if (id === 101) return bidder;
      if (id === 200) return sellerA;
      if (id === 201) return sellerB;
      return null;
    });
    mock.method(dataService, 'getWatchlistProductIds', async () => []);
    mock.method(dataService, 'getProductById', async () => product);
    mock.method(dataService, 'getWatchersForProduct', async () => []);
    mock.method(dataService, 'getBiddersForProduct', async () => []);
    mock.method(mailer, 'sendProductDescriptionUpdateEmail', async () => ({ skipped: true }));

    let savedAddendum = null;
    mock.method(dataService, 'appendProductDescription', async ({ content }) => {
      savedAddendum = content;
      return { id: '1', content, createdAt: new Date().toISOString() };
    });

    // Bidder blocked from seller routes
    const bidderForbidden = await srv.request('POST', '/api/seller/products/500/descriptions', {
      cookie: makeAuthCookie(bidder),
      body: { content: '<p>Valid addendum text here.</p>' },
    });
    assert.equal(bidderForbidden.status, 403);

    // Other seller blocked by ownership check
    const otherSellerForbidden = await srv.request('POST', '/api/seller/products/500/descriptions', {
      cookie: makeAuthCookie(sellerB),
      body: { content: '<p>Trying to hijack another listing.</p>' },
    });
    assert.equal(otherSellerForbidden.status, 403);

    // Owner addendum sanitized cleanly before saving
    const okAddendum = await srv.request('POST', '/api/seller/products/500/descriptions', {
      cookie: makeAuthCookie(sellerA),
      body: { content: '<p>Extra warranty info</p><script>alert(1)</script>' },
    });
    assert.equal(okAddendum.status, 201);
    assert.doesNotMatch(savedAddendum, /<script/i);
    assert.match(savedAddendum, /Extra warranty info/);

    // Cannot delete product that already has bids
    const delWithBids = await srv.request('DELETE', '/api/seller/products/500', {
      cookie: makeAuthCookie(sellerA),
    });
    assert.equal(delWithBids.status, 400);
  });

  it('enforces admin RBAC, prevents self-ban/admin-ban, and validates auto-extend settings', async () => {
    const seller = makeSampleUser({ id: 200, role: 'seller' });
    const admin1 = makeSampleUser({ id: 1, role: 'admin', name: 'Admin One' });
    const admin2 = makeSampleUser({ id: 2, role: 'admin', name: 'Admin Two' });
    const target = makeSampleUser({ id: 101, role: 'bidder', name: 'Target User' });

    mock.method(dataService, 'getUserById', async (id) => {
      if (id === 200) return seller;
      if (id === 1) return admin1;
      if (id === 2) return admin2;
      if (id === 101) return target;
      return null;
    });
    mock.method(dataService, 'getWatchlistProductIds', async () => []);
    mock.method(userStore, 'updateUser', async (id, updates) => ({ ...target, ...updates }));
    mock.method(dataService, 'updateSettings', async (s) => ({ autoExtend: s }));

    // Non-admin blocked
    const nonAdmin = await srv.request('GET', '/api/admin/settings', {
      cookie: makeAuthCookie(seller),
    });
    assert.equal(nonAdmin.status, 403);

    // Admin cannot self-ban
    const selfBan = await srv.request('POST', '/api/admin/users/1/ban', {
      cookie: makeAuthCookie(admin1),
    });
    assert.equal(selfBan.status, 400);

    // Admin cannot ban another admin
    const banOtherAdmin = await srv.request('POST', '/api/admin/users/2/ban', {
      cookie: makeAuthCookie(admin1),
    });
    assert.equal(banOtherAdmin.status, 403);

    // Admin can ban regular bidder
    const banBidder = await srv.request('POST', '/api/admin/users/101/ban', {
      cookie: makeAuthCookie(admin1),
    });
    assert.equal(banBidder.status, 200);
    assert.equal(banBidder.json.user.status, 'banned');

    // Settings validation (1..120 integer)
    const badSettings = await srv.request('PATCH', '/api/admin/settings', {
      cookie: makeAuthCookie(admin1),
      body: { triggerMinutes: 0, extendMinutes: 200 },
    });
    assert.equal(badSettings.status, 400);

    const okSettings = await srv.request('PATCH', '/api/admin/settings', {
      cookie: makeAuthCookie(admin1),
      body: { triggerMinutes: 5, extendMinutes: 10 },
    });
    assert.equal(okSettings.status, 200);
  });

  it('validates user ID and omits private fields on GET /api/users/:id/ratings', async () => {
    const profile = makeSampleUser({ id: 101, email: 'private@example.com' });
    mock.method(dataService, 'getUserById', async () => profile);
    mock.method(dataService, 'getRatingsReceivedByUser', async () => []);

    const invalidId = await srv.request('GET', '/api/users/abc/ratings');
    assert.equal(invalidId.status, 400);

    const okRes = await srv.request('GET', '/api/users/101/ratings');
    assert.equal(okRes.status, 200);
    assert.equal(okRes.json.profileUser.email, undefined);
    assert.equal(okRes.json.profileUser.passwordHash, undefined);
  });
});
