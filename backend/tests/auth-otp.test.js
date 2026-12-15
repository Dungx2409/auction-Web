const { describe, it, before, after, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');

const app = require('../src/app');
const config = require('../src/config');
const dataService = require('../src/services/dataService');
const userStore = require('../src/services/userStore');
const mailer = require('../src/services/mailer');
const otpService = require('../src/services/otpService');
const { verifyRecaptcha } = require('../src/services/recaptcha');
const {
  ACCESS_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  setAuthCookies,
  clearAuthCookies,
} = require('../src/utils/jwt');
const { attachUser, requireAuth, requireRole } = require('../src/middleware/auth');
const { startTestServer, makeAuthCookie, makeSampleUser } = require('./_testHelpers');

describe('JWT utilities', () => {
  it('signs and verifies access & refresh tokens with strict type separation', () => {
    const user = makeSampleUser({ id: 42, role: 'seller' });
    const access = signAccessToken(user);
    const refresh = signRefreshToken(user, { remember: true });

    const accessPayload = verifyAccessToken(access);
    assert.equal(accessPayload.sub, '42');
    assert.equal(accessPayload.role, 'seller');
    assert.equal(verifyRefreshToken(access), null);

    const refreshPayload = verifyRefreshToken(refresh);
    assert.equal(refreshPayload.sub, '42');
    assert.equal(refreshPayload.remember, true);
    assert.equal(verifyAccessToken(refresh), null);
  });

  it('sets HttpOnly SameSite=Lax cookies and clears legacy userId cookie', () => {
    const cookies = [];
    const cleared = [];
    const res = {
      cookie: (name, value, opts) => cookies.push({ name, value, opts }),
      clearCookie: (name, opts) => cleared.push({ name, opts }),
    };

    setAuthCookies(res, makeSampleUser({ id: 7 }), { remember: false });
    assert.equal(cookies.length, 2);
    assert.equal(cookies[0].name, ACCESS_COOKIE_NAME);
    assert.equal(cookies[0].opts.httpOnly, true);
    assert.equal(cookies[0].opts.sameSite, 'lax');
    assert.equal(cookies[1].name, REFRESH_COOKIE_NAME);
    assert.ok(cleared.some((c) => c.name === 'userId'));

    clearAuthCookies(res);
    assert.ok(cleared.some((c) => c.name === ACCESS_COOKIE_NAME));
    assert.ok(cleared.some((c) => c.name === REFRESH_COOKIE_NAME));
  });
});

describe('OTP service', () => {
  it('creates 6-digit OTP, enforces purpose, max attempts, cooldown, and single-use consumption', () => {
    const session = otpService.createSession({
      purpose: 'register',
      payload: { email: 'new@example.com', name: 'New User' },
    });
    assert.match(session.otp, /^\d{6}$/);

    // Wrong purpose rejected
    assert.equal(otpService.getSession(session.id, 'reset_password'), null);
    assert.ok(otpService.getSession(session.id, 'register'));

    // Immediate resend hits 45s cooldown
    const resendTooEarly = otpService.resendSessionOtp(session.id, 'register');
    assert.equal(resendTooEarly.success, false);
    assert.ok(resendTooEarly.retryAfterSeconds > 0);

    // Wrong OTP decrements attempts and eventually invalidates session
    const s2 = otpService.createSession({ purpose: 'reset_password', payload: { userId: 9 } });
    for (let i = 0; i < 4; i += 1) {
      const bad = otpService.verifySessionOtp(s2.id, '000000', { expectedPurpose: 'reset_password' });
      assert.equal(bad.success, false);
    }
    const fifth = otpService.verifySessionOtp(s2.id, '000000', { expectedPurpose: 'reset_password' });
    assert.equal(fifth.success, false);
    assert.equal(otpService.getSession(s2.id), null);

    // Valid OTP succeeds and consumes session
    const ok = otpService.verifySessionOtp(session.id, session.otp, { expectedPurpose: 'register' });
    assert.equal(ok.success, true);
    assert.equal(ok.payload.email, 'new@example.com');
    assert.equal(otpService.getSession(session.id), null);
  });
});

describe('reCAPTCHA dev fallback', () => {
  it('accepts test-pass and rejects invalid tokens when RECAPTCHA_SECRET is empty', async () => {
    const originalSecret = config.recaptchaSecret;
    config.recaptchaSecret = '';
    try {
      const missing = await verifyRecaptcha('');
      assert.equal(missing.success, false);

      const ok = await verifyRecaptcha('test-pass');
      assert.equal(ok.success, true);

      const bad = await verifyRecaptcha('wrong-token');
      assert.equal(bad.success, false);
    } finally {
      config.recaptchaSecret = originalSecret;
    }
  });
});

describe('Auth middleware (attachUser, requireAuth, requireRole)', () => {
  afterEach(() => mock.restoreAll());

  it('blocks banned user immediately even with a valid JWT cookie', async () => {
    const bannedUser = makeSampleUser({ id: 55, status: 'banned', role: 'seller' });
    mock.method(dataService, 'getUserById', async () => bannedUser);

    const cleared = [];
    const req = { cookies: { [ACCESS_COOKIE_NAME]: signAccessToken(bannedUser) } };
    const res = {
      cookie: () => {},
      clearCookie: (name) => cleared.push(name),
    };

    await new Promise((resolve) => attachUser(req, res, resolve));
    assert.equal(req.currentUser, null);
    assert.equal(req.bannedUserBlocked, true);
    assert.ok(cleared.includes(ACCESS_COOKIE_NAME));

    let authErr = null;
    requireAuth(req, res, (err) => { authErr = err; });
    assert.equal(authErr.statusCode, 403);
    assert.equal(authErr.code, 'ACCOUNT_BANNED');

    let roleErr = null;
    requireRole('seller')(req, res, (err) => { roleErr = err; });
    assert.equal(roleErr.statusCode, 403);
    assert.equal(roleErr.code, 'ACCOUNT_BANNED');
  });

  it('silently refreshes access token when refresh cookie is valid', async () => {
    const user = makeSampleUser({ id: 88, role: 'bidder' });
    mock.method(dataService, 'getUserById', async () => user);
    mock.method(dataService, 'getWatchlistProductIds', async () => ['10']);

    const setCalls = [];
    const req = { cookies: { [REFRESH_COOKIE_NAME]: signRefreshToken(user, { remember: true }) } };
    const res = {
      cookie: (name) => setCalls.push(name),
      clearCookie: () => {},
    };

    await new Promise((resolve) => attachUser(req, res, resolve));
    assert.equal(req.currentUser.id, 88);
    assert.ok(setCalls.includes(ACCESS_COOKIE_NAME));
    assert.deepEqual(req.watchlistProductIds, ['10']);
  });
});

describe('Auth HTTP routes (/api/auth)', () => {
  let srv;

  before(async () => {
    srv = await startTestServer(app);
  });

  after(async () => {
    mock.restoreAll();
    await srv.close();
  });

  afterEach(() => {
    mock.restoreAll();
  });

  it('logs in valid user, rejects bad password, rejects banned user, and enforces max password length', async () => {
    const hash = await bcrypt.hash('secret123', 4);
    const activeUser = makeSampleUser({ id: 101, email: 'ok@example.com', passwordHash: hash });
    const bannedUser = makeSampleUser({ id: 102, email: 'ban@example.com', status: 'banned', passwordHash: hash });

    mock.method(dataService, 'getUserByEmail', async (email) => {
      if (email === 'ok@example.com') return activeUser;
      if (email === 'ban@example.com') return bannedUser;
      return null;
    });
    mock.method(dataService, 'getWatchlistProductIds', async () => []);

    const okRes = await srv.request('POST', '/api/auth/login', {
      body: { email: 'ok@example.com', password: 'secret123' },
    });
    assert.equal(okRes.status, 200);
    assert.equal(okRes.json.user.email, 'ok@example.com');
    assert.equal(okRes.json.user.passwordHash, undefined);
    assert.ok(okRes.setCookies.some((c) => c.startsWith(`${ACCESS_COOKIE_NAME}=`)));

    const badPass = await srv.request('POST', '/api/auth/login', {
      body: { email: 'ok@example.com', password: 'wrong' },
    });
    assert.equal(badPass.status, 401);

    const longPass = await srv.request('POST', '/api/auth/login', {
      body: { email: 'ok@example.com', password: 'a'.repeat(129) },
    });
    assert.equal(longPass.status, 401);

    const bannedRes = await srv.request('POST', '/api/auth/login', {
      body: { email: 'ban@example.com', password: 'secret123' },
    });
    assert.equal(bannedRes.status, 403);
    assert.equal(bannedRes.json.code, 'ACCOUNT_BANNED');
  });

  it('handles register -> verify-otp and forgot-password -> reset-password flows', async () => {
    const originalSecret = config.recaptchaSecret;
    config.recaptchaSecret = '';

    try {
      let capturedRegisterOtp = null;
      let capturedResetOtp = null;
      let passwordUpdated = false;
      const existingUser = makeSampleUser({ id: 300, email: 'reset@example.com' });

      mock.method(dataService, 'getUserByEmail', async (email) =>
        email === 'reset@example.com' ? existingUser : null
      );
      mock.method(mailer, 'sendOtpEmail', async ({ otp }) => {
        capturedRegisterOtp = otp;
        return { success: true };
      });
      mock.method(mailer, 'sendPasswordResetOtpEmail', async ({ otp }) => {
        capturedResetOtp = otp;
        return { success: true };
      });
      mock.method(userStore, 'createUser', async (payload) =>
        makeSampleUser({ id: 301, ...payload })
      );
      mock.method(dataService, 'updateUserPassword', async (uid) => {
        passwordUpdated = uid === 300;
        return true;
      });

      const regRes = await srv.request('POST', '/api/auth/register', {
        body: {
          name: 'Le Minh',
          email: 'leminh@example.com',
          address: '456 Nguyen Hue, TP.HCM',
          password: 'password123',
          confirmPassword: 'password123',
          captchaToken: 'test-pass',
        },
      });
      assert.equal(regRes.status, 201);
      assert.ok(regRes.json.registrationId);
      assert.match(capturedRegisterOtp, /^\d{6}$/);

      const verifyRes = await srv.request('POST', '/api/auth/verify-otp', {
        body: { registrationId: regRes.json.registrationId, otp: capturedRegisterOtp },
      });
      assert.equal(verifyRes.status, 201);
      assert.equal(verifyRes.json.user.email, 'leminh@example.com');

      const forgotRes = await srv.request('POST', '/api/auth/forgot-password', {
        body: { email: 'reset@example.com' },
      });
      assert.equal(forgotRes.status, 200);
      assert.match(capturedResetOtp, /^\d{6}$/);

      const resetRes = await srv.request('POST', '/api/auth/reset-password', {
        body: {
          resetSessionId: forgotRes.json.resetSessionId,
          otp: capturedResetOtp,
          newPassword: 'newpassword123',
          confirmPassword: 'newpassword123',
        },
      });
      assert.equal(resetRes.status, 200);
      assert.equal(passwordUpdated, true);
    } finally {
      config.recaptchaSecret = originalSecret;
    }
  });

  it('returns current user on /me and clears cookies on /logout', async () => {
    const user = makeSampleUser({ id: 77 });
    mock.method(dataService, 'getUserById', async () => user);
    mock.method(dataService, 'getWatchlistProductIds', async () => ['500']);

    const meRes = await srv.request('GET', '/api/auth/me', {
      cookie: makeAuthCookie(user),
    });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.json.user.id, '77');

    const logoutRes = await srv.request('POST', '/api/auth/logout');
    assert.equal(logoutRes.status, 200);
    assert.ok(logoutRes.setCookies.some((c) => c.startsWith(`${ACCESS_COOKIE_NAME}=;`)));
  });
});
