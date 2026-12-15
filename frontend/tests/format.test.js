import { describe, it, expect } from 'vitest';
import {
  FALLBACK_IMAGE_URL,
  ORDER_STATUS_META,
  computeTimeLeft,
  formatCurrency,
  formatDate,
  formatDateShort,
  formatRating,
  getSafeHttpUrl,
  resolveImageUrl,
  sanitizeRichHtml,
} from '../src/lib/format';

describe('Frontend format helpers', () => {
  it('formats VND currency safely', () => {
    expect(formatCurrency(1500000)).toMatch(/1\.500\.000\s₫/);
    expect(formatCurrency(null)).toBe('0 ₫');
    expect(formatCurrency(NaN)).toBe('0 ₫');
  });

  it('formats dates and handles missing/invalid values', () => {
    expect(formatDate('2026-06-15T10:30:00Z')).toMatch(/\d{2}\/\d{2}\/2026/);
    expect(formatDateShort('2026-06-15T10:30:00Z')).toMatch(/\d{2}\/\d{2}\/2026/);
    expect(formatDate(null)).toBe('—');
    expect(formatDate('not-a-date')).toBe('—');
  });

  it('computes countdown timers for expired, urgent, within-3-days, and distant auctions', () => {
    const now = Date.UTC(2026, 5, 15, 12, 0, 0);

    const expired = computeTimeLeft(new Date(now - 5000).toISOString(), now);
    expect(expired.expired).toBe(true);
    expect(expired.compactText).toBe('Đã kết thúc');

    const urgent = computeTimeLeft(new Date(now + 30 * 60 * 1000).toISOString(), now);
    expect(urgent.expired).toBe(false);
    expect(urgent.urgent).toBe(true);
    expect(urgent.withinThreeDays).toBe(true);
    expect(urgent.minutes).toBe(30);

    const twoDays = computeTimeLeft(new Date(now + 2 * 24 * 60 * 60 * 1000).toISOString(), now);
    expect(twoDays.urgent).toBe(false);
    expect(twoDays.withinThreeDays).toBe(true);
    expect(twoDays.days).toBe(2);

    const tenDays = computeTimeLeft(new Date(now + 10 * 24 * 60 * 60 * 1000).toISOString(), now);
    expect(tenDays.withinThreeDays).toBe(false);
  });

  it('formats user rating summary and exposes order status metadata', () => {
    expect(formatRating(8, 2)).toEqual({
      plus: 8,
      minus: 2,
      total: 10,
      percent: 80,
      label: '80% (+8 / -2)',
    });
    expect(formatRating(0, 0).label).toBe('Chưa có đánh giá');
    expect(ORDER_STATUS_META.transaction_completed.label).toBe('Giao dịch hoàn tất');
  });
});

describe('Frontend XSS & URL security helpers', () => {
  it('validates safe HTTP/HTTPS URLs and rejects javascript:/data:/protocol-relative URLs', () => {
    expect(getSafeHttpUrl('https://shipping.example.com/123')).toBe('https://shipping.example.com/123');
    expect(getSafeHttpUrl('http://localhost:3000/file')).toBe('http://localhost:3000/file');
    expect(getSafeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(getSafeHttpUrl('data:text/html,<script>1</script>')).toBeNull();
    expect(getSafeHttpUrl('//evil.com')).toBeNull();
    expect(getSafeHttpUrl('')).toBeNull();
  });

  it('hardens resolveImageUrl against SVG data URIs and protocol-relative URLs', () => {
    expect(resolveImageUrl('/uploads/products/a.png')).toBe('/uploads/products/a.png');
    expect(resolveImageUrl('https://cdn.example.com/p.jpg')).toBe('https://cdn.example.com/p.jpg');
    expect(resolveImageUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(
      'data:image/png;base64,iVBORw0KGgo='
    );
    expect(resolveImageUrl('data:image/svg+xml,<svg onload=alert(1)>')).toBe(FALLBACK_IMAGE_URL);
    expect(resolveImageUrl('//evil.com/x.png')).toBe(FALLBACK_IMAGE_URL);
    expect(resolveImageUrl('')).toBe(FALLBACK_IMAGE_URL);
  });

  it('sanitizes rich HTML with DOMPurify while preserving safe Quill markup', () => {
    const safe = sanitizeRichHtml(
      '<p class="ql-align-center"><strong>Watch</strong> <a href="https://example.com" target="_blank" rel="noopener noreferrer">Info</a></p>'
    );
    expect(safe).toContain('<strong>Watch</strong>');
    expect(safe).toContain('href="https://example.com"');

    const malicious = sanitizeRichHtml(
      '<p>Item</p><script>alert(1)</script><img src="x" onerror="alert(1)"><a href="javascript:alert(1)">Bad</a><iframe src="https://evil.com"></iframe><p data-x="1">ok</p>'
    );
    expect(malicious).not.toMatch(/<script/i);
    expect(malicious).not.toMatch(/onerror/i);
    expect(malicious).not.toMatch(/javascript:/i);
    expect(malicious).not.toMatch(/<iframe/i);
    expect(malicious).not.toMatch(/data-x/i);
    expect(malicious).toContain('<p>Item</p>');
  });
});
