const { describe, it, before, after, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const multer = require('multer');

const app = require('../src/app');
const dataService = require('../src/services/dataService');
const { detectImageMagicExt } = require('../src/middleware/upload');
const { errorHandler } = require('../src/middleware/errorHandler');
const { badRequest } = require('../src/utils/apiError');
const { startTestServer, makeAuthCookie, makeSampleUser } = require('./_testHelpers');

describe('Upload magic-byte verification', () => {
  it('accepts valid JPEG, PNG, GIF, and WebP signatures and rejects HTML/SVG/text files', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'auction-upload-test-'));
    try {
      const files = {
        jpg: path.join(tmpDir, 'a.jpg'),
        png: path.join(tmpDir, 'b.png'),
        gif: path.join(tmpDir, 'c.gif'),
        webp: path.join(tmpDir, 'd.webp'),
        html: path.join(tmpDir, 'evil.png'),
        svg: path.join(tmpDir, 'evil2.jpg'),
      };

      fs.writeFileSync(files.jpg, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]));
      fs.writeFileSync(files.png, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]));
      fs.writeFileSync(files.gif, Buffer.from('GIF89a\x01\x00\x01\x00', 'ascii'));
      fs.writeFileSync(files.webp, Buffer.from('RIFF\x24\x00\x00\x00WEBP', 'ascii'));
      fs.writeFileSync(files.html, '<!doctype html><script>alert(1)</script>');
      fs.writeFileSync(files.svg, '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>');

      assert.equal(await detectImageMagicExt(files.jpg), '.jpg');
      assert.equal(await detectImageMagicExt(files.png), '.png');
      assert.equal(await detectImageMagicExt(files.gif), '.gif');
      assert.equal(await detectImageMagicExt(files.webp), '.webp');
      assert.equal(await detectImageMagicExt(files.html), null);
      assert.equal(await detectImageMagicExt(files.svg), null);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('CSRF Origin Guard & Private Invoice Upload Access Control', () => {
  let srv;

  before(async () => {
    srv = await startTestServer(app);
  });

  after(async () => {
    mock.restoreAll();
    await srv.close();
  });

  afterEach(() => mock.restoreAll());

  it('blocks mutating requests with untrusted Origin/Referer and allows trusted Origin', async () => {
    const evilOrigin = await srv.request('POST', '/api/auth/logout', {
      headers: { Origin: 'https://evil.example.com' },
    });
    assert.equal(evilOrigin.status, 403);
    assert.equal(evilOrigin.json.code, 'CSRF_ORIGIN_DENIED');

    const evilReferer = await srv.request('POST', '/api/auth/logout', {
      headers: { Referer: 'https://phish.example.com/form' },
    });
    assert.equal(evilReferer.status, 403);
    assert.equal(evilReferer.json.code, 'CSRF_ORIGIN_DENIED');

    const allowedOrigin = await srv.request('POST', '/api/auth/logout', {
      headers: { Origin: 'http://localhost:5173' },
    });
    assert.equal(allowedOrigin.status, 200);
  });

  it('protects /uploads/invoices/* from guests, non-participants, and path traversal', async () => {
    const buyer = makeSampleUser({ id: 1007, role: 'bidder' });
    const outsider = makeSampleUser({ id: 9999, role: 'bidder' });
    const order = { id: 8, buyerId: 1007, sellerId: 1001 };

    mock.method(dataService, 'getUserById', async (id) => {
      if (id === 1007) return buyer;
      if (id === 9999) return outsider;
      return null;
    });
    mock.method(dataService, 'getWatchlistProductIds', async () => []);
    mock.method(dataService, 'getOrderById', async () => order);

    // Unauthenticated blocked
    const guestRes = await srv.request('GET', '/uploads/invoices/8/1007/invoice_1.png');
    assert.equal(guestRes.status, 401);

    // Authenticated outsider blocked (IDOR prevented)
    const outsiderRes = await srv.request('GET', '/uploads/invoices/8/1007/invoice_1.png', {
      cookie: makeAuthCookie(outsider),
    });
    assert.equal(outsiderRes.status, 403);

    // Path traversal blocked
    const traversalRes = await srv.request('GET', '/uploads/invoices/8/..%2F..%2F.env', {
      cookie: makeAuthCookie(buyer),
    });
    assert.ok(traversalRes.status === 400 || traversalRes.status === 404);

    // Authorized participant allowed with security headers (if file exists, 200; else 404 — never 401/403)
    const buyerRes = await srv.request('GET', '/uploads/invoices/8/1007/invoice_1.png', {
      cookie: makeAuthCookie(buyer),
    });
    assert.ok(buyerRes.status === 200 || buyerRes.status === 404);
    if (buyerRes.status === 200) {
      assert.equal(buyerRes.headers.get('x-content-type-options'), 'nosniff');
      assert.match(buyerRes.headers.get('content-security-policy') || '', /sandbox/);
    }
  });
});

describe('Error handler mapping', () => {
  function runErrorHandler(err) {
    let statusCode = null;
    let payload = null;
    const res = {
      headersSent: false,
      status(code) {
        statusCode = code;
        return this;
      },
      json(body) {
        payload = body;
        return this;
      },
    };
    errorHandler(err, {}, res, () => {});
    return { statusCode, payload };
  }

  it('maps ApiError, MulterError, INVALID_FILE_TYPE, and PostgreSQL error codes cleanly', () => {
    const apiErr = runErrorHandler(badRequest('Bad input', { code: 'CUSTOM_BAD' }));
    assert.equal(apiErr.statusCode, 400);
    assert.equal(apiErr.payload.code, 'CUSTOM_BAD');

    const multerErr = runErrorHandler(new multer.MulterError('LIMIT_FILE_SIZE'));
    assert.equal(multerErr.statusCode, 400);
    assert.equal(multerErr.payload.code, 'LIMIT_FILE_SIZE');

    const invalidType = runErrorHandler(Object.assign(new Error('Invalid'), { code: 'INVALID_FILE_TYPE' }));
    assert.equal(invalidType.statusCode, 400);

    const uniqueErr = runErrorHandler(Object.assign(new Error('dup'), { code: '23505' }));
    assert.equal(uniqueErr.statusCode, 409);
    assert.equal(uniqueErr.payload.code, 'DUPLICATE_ENTRY');

    const syntaxErr = runErrorHandler(Object.assign(new Error('invalid bigint'), { code: '22P02' }));
    assert.equal(syntaxErr.statusCode, 400);
    assert.equal(syntaxErr.payload.code, 'INVALID_INPUT');
  });
});
