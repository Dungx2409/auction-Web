const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const rootDir = path.join(__dirname, '..', '..', '..');
const envCandidates = [
  path.join(__dirname, '..', '..', '.env'),
  path.join(rootDir, '.env'),
];

for (const envPath of envCandidates) {
  if (fs.existsSync(envPath)) {
    require('dotenv').config({ path: envPath });
    break;
  }
}

function parseBool(value, defaultValue = false) {
  if (value == null) return defaultValue;
  const normalized = String(value).trim().toLowerCase();
  return ['1', 'true', 'yes', 'on'].includes(normalized);
}

function getEnvString(key, defaultValue = '') {
  const value = process.env[key];
  if (value == null) return defaultValue;
  return String(value);
}

function resolveDatabasePassword() {
  const passwordFileRaw = process.env.DATABASE_PASSWORD_FILE;
  const passwordFile = typeof passwordFileRaw === 'string' ? passwordFileRaw.trim() : '';
  if (passwordFile) {
    const filePath = path.isAbsolute(passwordFile)
      ? passwordFile
      : path.join(rootDir, passwordFile);
    try {
      return fs.readFileSync(filePath, 'utf8').trim();
    } catch (error) {
      console.warn(`Unable to read DATABASE_PASSWORD_FILE at ${filePath}: ${error.message}`);
    }
  }
  return getEnvString('DATABASE_PASSWORD');
}

function resolveJwtSecret(envKey, salt) {
  const explicit = getEnvString(envKey).trim();
  if (explicit) {
    if (process.env.NODE_ENV === 'production' && explicit.length < 32) {
      console.warn(`[security] ${envKey} should be at least 32 characters in production!`);
    }
    return explicit;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error(`[security] Missing required environment variable ${envKey} in production.`);
  }
  // Deterministic fallback for local dev only so restart doesn't invalidate local dev cookies
  const seed = `${getEnvString('DATABASE_HOST')}:${getEnvString('DATABASE_USER')}:${resolveDatabasePassword()}:${salt}`;
  return crypto.createHash('sha256').update(seed).digest('hex');
}

const isProduction = process.env.NODE_ENV === 'production';

const config = {
  env: process.env.NODE_ENV || 'development',
  isProduction,
  port: Number(process.env.PORT || 3000),
  frontendUrl: getEnvString('FRONTEND_URL', 'http://localhost:5173').replace(/\/+$/, ''),
  corsOrigins: getEnvString('CORS_ORIGINS', 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  uploadsDir: path.join(rootDir, 'uploads'),
  jwt: {
    accessSecret: resolveJwtSecret('JWT_ACCESS_SECRET', 'auction-web-access-v2'),
    refreshSecret: resolveJwtSecret('JWT_REFRESH_SECRET', 'auction-web-refresh-v2'),
    accessExpiresIn: getEnvString('JWT_ACCESS_EXPIRES_IN', '2h'),
    refreshExpiresIn: getEnvString('JWT_REFRESH_EXPIRES_IN', '7d'),
    rememberRefreshExpiresIn: getEnvString('JWT_REMEMBER_REFRESH_EXPIRES_IN', '30d'),
  },
  scheduler: {
    enabled: parseBool(process.env.AUCTION_SCHEDULER_ENABLED, true),
    intervalMs: Math.max(15000, Number(process.env.AUCTION_SCHEDULER_INTERVAL_MS || 60000)),
  },
  recaptchaSiteKey: getEnvString('RECAPTCHA_SITE_KEY'),
  recaptchaSecret: getEnvString('RECAPTCHA_SECRET'),
  mailer: {
    host: getEnvString('SMTP_HOST'),
    port: Number(process.env.SMTP_PORT || 587),
    secure: parseBool(process.env.SMTP_SECURE, false),
    user: getEnvString('SMTP_USER'),
    pass: getEnvString('SMTP_PASS'),
    fromName: getEnvString('EMAIL_FROM_NAME', 'Auction Web'),
    fromAddress: getEnvString('EMAIL_FROM_ADDRESS') || getEnvString('SMTP_USER'),
  },
  database: {
    host: getEnvString('DATABASE_HOST', 'localhost'),
    port: Number(process.env.DATABASE_PORT || 5432),
    database: getEnvString('DATABASE_NAME', 'postgres'),
    user: getEnvString('DATABASE_USER', 'postgres'),
    password: String(resolveDatabasePassword() || ''),
    ssl: parseBool(process.env.DATABASE_SSL, true)
      ? { rejectUnauthorized: false }
      : false,
  },
};

module.exports = config;
