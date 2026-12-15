const dayjs = require('dayjs');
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

function stripHtml(value = '') {
  return String(value).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function sanitizeHtml(html = '') {
  if (!html || typeof html !== 'string') return '';

  const allowedTags = [
    'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'strike',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'ul', 'ol', 'li',
    'blockquote', 'pre', 'code',
    'a', 'span',
  ];

  const allowedAttrs = {
    a: ['href', 'target', 'rel'],
    span: ['style'],
    p: ['class'],
    li: ['class'],
  };

  const allowedStyles = ['color', 'background-color', 'text-align'];

  let sanitized = html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/on\w+\s*=\s*["'][^"']*["']/gi, '')
    .replace(/on\w+\s*=\s*[^\s>]*/gi, '')
    .replace(/javascript:/gi, '');

  sanitized = sanitized.replace(/<\/?([a-z][a-z0-9]*)\b[^>]*>/gi, (match, tagName) => {
    const tag = tagName.toLowerCase();
    if (!allowedTags.includes(tag)) return '';
    if (match.startsWith('</')) return `</${tag}>`;

    const attrMatch = match.match(/<[a-z][a-z0-9]*\s+([^>]*)>/i);
    if (!attrMatch || !allowedAttrs[tag]) {
      return tag === 'br' ? '<br>' : `<${tag}>`;
    }

    const attrString = attrMatch[1];
    const validAttrs = [];
    const attrRegex = /([a-z-]+)\s*=\s*["']([^"']*)["']/gi;
    let attrResult;
    while ((attrResult = attrRegex.exec(attrString)) !== null) {
      const attrName = attrResult[1].toLowerCase();
      const attrValue = attrResult[2];
      if (!allowedAttrs[tag].includes(attrName)) continue;

      if (attrName === 'href') {
        if (!/^https?:\/\//i.test(attrValue) && !attrValue.startsWith('/')) continue;
        validAttrs.push(`href="${attrValue}"`);
        validAttrs.push('target="_blank"');
        validAttrs.push('rel="noopener noreferrer"');
      } else if (attrName === 'style') {
        const styleProps = attrValue
          .split(';')
          .filter((prop) => {
            const propName = prop.split(':')[0]?.trim().toLowerCase();
            return allowedStyles.includes(propName);
          })
          .join(';');
        if (styleProps) validAttrs.push(`style="${styleProps}"`);
      } else {
        validAttrs.push(`${attrName}="${attrValue}"`);
      }
    }

    return validAttrs.length > 0 ? `<${tag} ${validAttrs.join(' ')}>` : `<${tag}>`;
  });

  return sanitized.trim();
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
  stripHtml,
  sanitizeHtml,
  normalizeAmount,
};
