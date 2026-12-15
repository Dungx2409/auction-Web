import dayjs from 'dayjs';
import DOMPurify from 'dompurify';

export function getSafeHttpUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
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

export function sanitizeRichHtml(html) {
  if (!html || typeof html !== 'string') return '';
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'strike',
      'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      'ul', 'ol', 'li',
      'blockquote', 'pre', 'code',
      'a', 'span',
    ],
    ALLOWED_ATTR: ['href', 'target', 'rel', 'class', 'style'],
    ALLOWED_URI_REGEXP: /^https?:\/\//i,
    ALLOW_DATA_ATTR: false,
  });
}

export const FALLBACK_IMAGE_URL =
  'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=900&q=80';

const currencyFormatter = new Intl.NumberFormat('vi-VN');

export function formatCurrency(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return '0 ₫';
  }
  return `${currencyFormatter.format(Math.round(num))} ₫`;
}

export function formatDate(value, fmt = 'DD/MM/YYYY HH:mm') {
  if (!value) return '—';
  const parsed = dayjs(value);
  if (!parsed.isValid()) return '—';
  return parsed.format(fmt);
}

export function formatDateShort(value) {
  return formatDate(value, 'DD/MM/YYYY');
}

const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;
const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

export function computeTimeLeft(endDate, nowMs = Date.now()) {
  if (!endDate) {
    return {
      totalMs: 0,
      expired: true,
      urgent: false,
      withinThreeDays: false,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      compactText: 'Đã kết thúc',
      relativeText: 'Đã kết thúc',
    };
  }

  const endMs = new Date(endDate).getTime();
  if (!Number.isFinite(endMs)) {
    return {
      totalMs: 0,
      expired: true,
      urgent: false,
      withinThreeDays: false,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      compactText: 'Đã kết thúc',
      relativeText: 'Đã kết thúc',
    };
  }

  const diff = endMs - nowMs;
  if (diff <= 0) {
    return {
      totalMs: 0,
      expired: true,
      urgent: false,
      withinThreeDays: false,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      compactText: 'Đã kết thúc',
      relativeText: 'Đã kết thúc',
    };
  }

  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const withinThreeDays = diff < THREE_DAYS_MS;
  const urgent = diff < TWO_HOURS_MS;

  let relativeText;
  if (!withinThreeDays) {
    relativeText = formatDate(endDate, 'DD/MM/YYYY HH:mm');
  } else if (days >= 1) {
    relativeText = `${days} ngày ${hours} giờ nữa`;
  } else if (hours >= 1) {
    relativeText = `${hours} giờ ${minutes} phút nữa`;
  } else if (minutes >= 1) {
    relativeText = `${minutes} phút ${seconds} giây nữa`;
  } else {
    relativeText = `${Math.max(1, seconds)} giây nữa`;
  }

  let compactText;
  if (days >= 1) {
    compactText = `${days} ngày ${String(hours).padStart(2, '0')}g ${String(minutes).padStart(2, '0')}p`;
  } else if (hours >= 1) {
    compactText = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  } else {
    compactText = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  return {
    totalMs: diff,
    expired: false,
    urgent,
    withinThreeDays,
    days,
    hours,
    minutes,
    seconds,
    compactText,
    relativeText,
  };
}

export function resolveImageUrl(url) {
  if (!url || typeof url !== 'string' || !url.trim()) {
    return FALLBACK_IMAGE_URL;
  }
  const trimmed = url.trim();
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/uploads/') ||
    trimmed.startsWith('blob:') ||
    /^data:image\/(png|jpe?g|gif|webp);base64,/i.test(trimmed)
  ) {
    return trimmed;
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  return FALLBACK_IMAGE_URL;
}

export function formatRating(plus = 0, minus = 0) {
  const p = Number(plus || 0);
  const m = Number(minus || 0);
  const total = p + m;
  const percent = total > 0 ? Math.round((p / total) * 100) : null;
  return {
    plus: p,
    minus: m,
    total,
    percent,
    label: total > 0 ? `${percent}% (+${p} / -${m})` : 'Chưa có đánh giá',
  };
}

export const ORDER_STATUS_META = {
  awaiting_payment_details: {
    label: 'Chờ thông tin thanh toán',
    shortLabel: 'Chờ thanh toán',
    description: 'Người thắng cuộc cần cung cấp địa chỉ giao hàng và hóa đơn chuyển khoản.',
    tone: 'amber',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  payment_confirmed_awaiting_delivery: {
    label: 'Đã thanh toán, chờ giao hàng',
    shortLabel: 'Chờ giao hàng',
    description: 'Người bán xác nhận đã nhận tiền và cập nhật mã vận đơn giao hàng.',
    tone: 'blue',
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  delivery_confirmed_ready_to_rate: {
    label: 'Đã nhận hàng, chờ đánh giá',
    shortLabel: 'Chờ đánh giá',
    description: 'Người mua đã nhận hàng. Hai bên có thể gửi đánh giá giao dịch.',
    tone: 'emerald',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  transaction_completed: {
    label: 'Giao dịch hoàn tất',
    shortLabel: 'Hoàn tất',
    description: 'Đơn hàng đã hoàn thành đầy đủ thanh toán, giao nhận và đánh giá.',
    tone: 'emerald',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  canceled_by_seller: {
    label: 'Người bán đã hủy giao dịch',
    shortLabel: 'Đã hủy',
    description: 'Giao dịch đã bị người bán hủy do không hoàn tất thanh toán.',
    tone: 'crimson',
    badgeClass: 'bg-red-50 text-red-800 border-red-200',
  },
};
