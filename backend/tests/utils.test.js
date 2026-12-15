const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  formatCurrency,
  formatDate,
  maskName,
  resolveRoles,
  buildFrontendUrl,
  sanitizeSafeHttpUrl,
  stripHtml,
  sanitizeHtml,
  normalizeAmount,
} = require('../src/utils/format');
const {
  serializeSelfUser,
  serializeAdminUser,
  serializePublicSeller,
  serializePublicHighestBidder,
  serializeProductCard,
  serializeProductDetail,
} = require('../src/utils/serializer');
const { makeSampleUser, makeSampleProduct } = require('./_testHelpers');

describe('Utils: formatting & normalization', () => {
  it('formats VND currency and handles invalid values', () => {
    assert.match(formatCurrency(1500000), /1\.500\.000/);
    assert.equal(formatCurrency(null), '—');
    assert.equal(formatCurrency('not-a-number'), '—');
  });

  it('formats valid dates and returns empty string for invalid dates', () => {
    assert.match(formatDate('2026-06-15T10:30:00Z'), /\d{2}\/\d{2}\/2026/);
    assert.equal(formatDate(null), '');
    assert.equal(formatDate('invalid-date'), '');
  });

  it('masks bidder names showing only last 4 chars of final token', () => {
    assert.equal(maskName('Nguyen Van Khoa'), '****Khoa');
    assert.equal(maskName('An'), '****An');
    assert.equal(maskName(''), '****');
    assert.equal(maskName(null), '****');
  });

  it('resolves roles cleanly', () => {
    assert.deepEqual(resolveRoles({ role: 'Seller' }), ['seller']);
    assert.deepEqual(resolveRoles({ roles: ['bidder', 'seller'] }), ['bidder', 'seller']);
    assert.deepEqual(resolveRoles(null), []);
  });

  it('normalizes currency strings and strips HTML', () => {
    assert.equal(normalizeAmount('1,500,000 VND'), 1500000);
    assert.equal(normalizeAmount(250000), 250000);
    assert.ok(Number.isNaN(normalizeAmount('')));
    assert.equal(stripHtml('<p>Hello <strong>World</strong>!</p>'), 'Hello World !');
  });

  it('builds frontend URLs with leading slash normalization', () => {
    assert.ok(buildFrontendUrl('products/12').endsWith('/products/12'));
    assert.ok(buildFrontendUrl('/products/12').endsWith('/products/12'));
  });
});

describe('Security: sanitizeHtml & sanitizeSafeHttpUrl', () => {
  it('preserves safe Quill rich text and hardens external links', () => {
    const html =
      '<p class="ql-align-center"><strong>Mint</strong> <a href="https://example.com/item">Details</a></p>';
    const clean = sanitizeHtml(html);
    assert.match(clean, /<p class="ql-align-center">/);
    assert.match(clean, /<strong>Mint<\/strong>/);
    assert.match(clean, /href="https:\/\/example\.com\/item"/);
    assert.match(clean, /target="_blank"/);
    assert.match(clean, /rel="noopener noreferrer"/);
  });

  it('neutralizes stored XSS bypass payloads', () => {
    const payloads = [
      '<script>alert(1)</script>',
      '<scr<img src=x>ipt>alert(1)</scr<img src=x>ipt>',
      `<p class='x" oonmouseover=nmouseover="alert(1)'>hi</p>`,
      '<img src=x onerror=alert(1)>',
      '<a href="javascript:alert(1)">click</a>',
      '<a href="//evil.com/phish">click</a>',
      '<span style="color:red;background-color:url(javascript:alert(1))">x</span>',
      '<textarea></textarea/><script>alert(1)</script>',
      '<svg onload=alert(1)></svg>',
    ];

    for (const payload of payloads) {
      const clean = sanitizeHtml(payload);
      assert.doesNotMatch(clean, /<script/i, `Script survived: ${clean}`);
      assert.doesNotMatch(clean, /on\w+\s*=/i, `Event handler survived: ${clean}`);
      assert.doesNotMatch(clean, /javascript:/i, `javascript: survived: ${clean}`);
      assert.doesNotMatch(clean, /url\(/i, `CSS url() survived: ${clean}`);
      assert.doesNotMatch(clean, /\/\/evil\.com/i, `Protocol-relative URL survived: ${clean}`);
    }
  });

  it('validates http/https URLs strictly in sanitizeSafeHttpUrl', () => {
    assert.equal(sanitizeSafeHttpUrl('https://example.com/invoice.pdf'), 'https://example.com/invoice.pdf');
    assert.equal(sanitizeSafeHttpUrl('http://localhost:3000/doc'), 'http://localhost:3000/doc');
    assert.equal(sanitizeSafeHttpUrl('javascript:alert(1)'), null);
    assert.equal(sanitizeSafeHttpUrl('data:text/html,<script>1</script>'), null);
    assert.equal(sanitizeSafeHttpUrl('//evil.com'), null);
    assert.equal(sanitizeSafeHttpUrl(''), null);
    assert.equal(sanitizeSafeHttpUrl(`https://example.com/${'a'.repeat(2100)}`), null);
  });
});

describe('Serializers: PII stripping, name masking & output sanitization', () => {
  it('strips passwordHash from self and admin user payloads', () => {
    const user = makeSampleUser({ passwordHash: '$2a$10$supersecret' });
    const selfOut = serializeSelfUser(user);
    const adminOut = serializeAdminUser(user);

    assert.equal(selfOut.passwordHash, undefined);
    assert.equal(adminOut.passwordHash, undefined);
    assert.equal(selfOut.ratingPercent, 90);
    assert.equal(adminOut.ratingTotal, 10);
  });

  it('strips private email from public seller and masks highest bidder for non-leaders', () => {
    const product = makeSampleProduct();
    const publicSeller = serializePublicSeller(product.seller);
    assert.equal(publicSeller.email, undefined);

    const maskedBidder = serializePublicHighestBidder(product.highestBidder, { revealFullName: false });
    assert.equal(maskedBidder.name, '****Bich');
    assert.equal(maskedBidder.email, undefined);

    const leaderBidder = serializePublicHighestBidder(product.highestBidder, { revealFullName: true });
    assert.equal(leaderBidder.name, 'Tran Thi Bich');
  });

  it('masks bidder names for guests, reveals to seller, and sanitizes product descriptions', () => {
    const product = makeSampleProduct({
      description: '<p>Good</p><script>alert(1)</script>',
      appendedDescriptions: [
        { id: '1', content: '<p>Update</p><img src=x onerror=alert(1)>', createdAt: new Date().toISOString() },
      ],
    });

    const guestView = serializeProductDetail(product, { currentUser: null, isSellerOfProduct: false });
    assert.equal(guestView.bids[0].userName, '****Bich');
    assert.doesNotMatch(guestView.description, /<script/i);
    assert.doesNotMatch(guestView.appendedDescriptions[0].content, /onerror/i);

    const sellerView = serializeProductDetail(product, {
      currentUser: { id: 200 },
      isSellerOfProduct: true,
    });
    assert.equal(sellerView.bids[0].userName, 'Tran Thi Bich');

    const card = serializeProductCard(product, { currentUserId: '200' });
    assert.equal(card.isOwner, true);
  });
});
