const dayjs = require('dayjs');
const sanitizeHtmlLib = require('sanitize-html');
const config = require('../config');

const currencyFormatter = new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: 'VND',
  maximumFractionDigits: 0,
});

function formatCurrency(value) {
  if (value == null || Number.isNaN(Number(value))) return '—';
  return currencyFormatter.format(Number(value));
}

function formatDate(value, format = 'DD/MM/YYYY HH:mm') {
  if (!value) return '';
  const d = dayjs(value);
  return d.isValid() ? d.format(format) : '';
}

function maskName(name) {
  if (!name) return '****';
  const text = String(name).trim();
  if (!text) return '****';
  const parts = text.split(/\s+/);
  const last = parts.pop() || '';
  const visible = last.slice(-4);
  return `****${visible}`;
}

function resolveRoles(user) {
  if (!user) return [];
  if (Array.isArray(user.roles) && user.roles.length > 0) {
    return user.roles;
  }
  return user.role ? [String(user.role).toLowerCase()] : [];
}

function buildFrontendUrl(pathname = '') {
  const normalized = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `${config.frontendUrl}${normalized}`;
}

function sanitizeSafeHttpUrl(rawUrl, { maxLength = 2048 } = {}) {
  if (rawUrl == null) return null;
  const trimmed = String(rawUrl).trim();
  if (!trimmed || trimmed.length > maxLength) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

function stripHtml(value = '') {
  return String(value).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

const COLOR_STYLE_PATTERNS = [
  /^#[0-9a-f]{3,8}$/i,
  /^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/i,
  /^rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(?:0|1|0?\.\d+)\s*\)$/i,
  /^[a-z]{3,20}$/i,
];

const SANITIZE_HTML_OPTIONS = {
  allowedTags: [
    'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'strike',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'ul', 'ol', 'li',
    'blockquote', 'pre', 'code',
    'a', 'span',
  ],
  allowedAttributes: {
    a: ['href', 'target', 'rel'],
    span: ['style'],
    p: ['class'],
    li: ['class'],
  },
  allowedClasses: {
    p: [/^ql-[a-z0-9-]+$/],
    li: [/^ql-[a-z0-9-]+$/],
  },
  allowedStyles: {
    span: {
      color: COLOR_STYLE_PATTERNS,
      'background-color': COLOR_STYLE_PATTERNS,
      'text-align': [/^(?:left|right|center|justify)$/i],
    },
  },
  allowedSchemes: ['http', 'https'],
  allowedSchemesAppliedToAttributes: ['href'],
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
  transformTags: {
    a: (tagName, attribs) => {
      const safeHref = sanitizeSafeHttpUrl(attribs.href);
      if (!safeHref) {
        return { tagName: 'span', attribs: {} };
      }
      return {
        tagName,
        attribs: {
          href: safeHref,
          target: '_blank',
          rel: 'noopener noreferrer',
        },
      };
    },
  },
};

function sanitizeHtml(html = '') {
  if (!html || typeof html !== 'string') return '';
  return sanitizeHtmlLib(html, SANITIZE_HTML_OPTIONS).trim();
}

function normalizeAmount(value) {
  if (typeof value === 'number') return value;
  if (value == null || value === '') return NaN;
  return Number(String(value).replace(/[^0-9.-]/g, ''));
}

module.exports = {
  formatCurrency,
  formatDate,
  maskName,
  resolveRoles,
  buildFrontendUrl,
  sanitizeSafeHttpUrl,
  stripHtml,
  sanitizeHtml,
  normalizeAmount,
};
