const nodemailer = require('nodemailer');
const config = require('../config');
const { getKnex } = require('./shared/dbUtils');

let transporter = null;

function isMailerConfigured() {
  const { host, user, pass, fromAddress } = config.mailer || {};
  return Boolean(host && user && pass && fromAddress);
}

function escapeHtml(value) {
  if (value == null) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: config.mailer.host,
      port: config.mailer.port,
      secure: Boolean(config.mailer.secure),
      auth: {
        user: config.mailer.user,
        pass: config.mailer.pass,
      },
    });
  }
  return transporter;
}

async function logEmailSent({ toUserId = null, subject, body }) {
  try {
    const db = getKnex();
    await db('email_logs').insert({
      to_user_id: toUserId || null,
      subject: String(subject || '(No subject)').slice(0, 500),
      body: body != null ? String(body) : null,
      sent_at: db.fn.now(),
    });
  } catch (error) {
    console.warn('[mailer] Unable to log email into email_logs:', error.message);
  }
}

async function dispatchMail({ to, toUserId = null, message, redactLogBody = false }) {
  const mailTransport = getTransporter();
  await mailTransport.sendMail({
    from: `${config.mailer.fromName} <${config.mailer.fromAddress}>`,
    to,
    subject: message.subject,
    text: message.text,
    html: message.html,
  });

  // Non-blocking audit log into email_logs (redact sensitive OTP/password emails)
  void logEmailSent({
    toUserId,
    subject: message.subject,
    body: redactLogBody ? '[REDACTED SENSITIVE AUTH EMAIL]' : message.text || message.html || '',
  });

  return { success: true };
}

// ========== REGISTRATION OTP ==========

function buildOtpEmail({ otp, name, expiresAt }) {
  const expiresMs = expiresAt instanceof Date ? expiresAt.getTime() : Number(expiresAt);
  const minutesLeft = Number.isFinite(expiresMs)
    ? Math.max(1, Math.round((expiresMs - Date.now()) / 60000))
    : 10;
  const safeName = name || 'bạn';
  const escapedName = escapeHtml(safeName);
  const escapedOtp = escapeHtml(otp);

  return {
    subject: 'Mã OTP xác minh tài khoản Bidder',
    text: `Xin chào ${safeName},\n\nMã OTP của bạn là ${otp}. Mã sẽ hết hạn trong ${minutesLeft} phút.\n\nNếu bạn không yêu cầu đăng ký, hãy bỏ qua email này.`,
    html: `
      <p>Xin chào <strong>${escapedName}</strong>,</p>
      <p>Mã OTP để xác minh tài khoản của bạn là:</p>
      <p style="font-size: 22px; font-weight: bold; letter-spacing: 4px;">${escapedOtp}</p>
      <p>Mã sẽ hết hạn trong ${minutesLeft} phút.</p>
      <p>Nếu bạn không yêu cầu đăng ký, hãy bỏ qua email này.</p>
      <p>Trân trọng,<br/>Đội ngũ Bidder</p>
    `,
  };
}

async function sendOtpEmail({ to, otp, name, expiresAt, toUserId = null }) {
  if (!to || !otp) {
    throw new Error('Missing recipient email or OTP');
  }

  if (!isMailerConfigured()) {
    if (!config.isProduction) {
      console.info('[mailer] SMTP chưa cấu hình, bỏ qua gửi email OTP cho %s. OTP: %s', to, otp);
    } else {
      console.warn('[mailer] SMTP chưa cấu hình, không thể gửi email OTP.');
    }
    return { success: false, skipped: true };
  }

  const message = buildOtpEmail({ otp, name, expiresAt });
  return dispatchMail({ to, toUserId, message, redactLogBody: true });
}

// ========== PASSWORD RESET OTP ==========

function buildPasswordResetOtpEmail({ name, otp, expiresAt }) {
  const expiresMs = expiresAt instanceof Date ? expiresAt.getTime() : Number(expiresAt);
  const minutesLeft = Number.isFinite(expiresMs)
    ? Math.max(1, Math.round((expiresMs - Date.now()) / 60000))
    : 10;
  const safeName = name || 'bạn';
  const escapedName = escapeHtml(safeName);
  const escapedOtp = escapeHtml(otp);

  return {
    subject: 'Mã OTP đặt lại mật khẩu - Auction Web',
    text: `Xin chào ${safeName},\n\nMã OTP đặt lại mật khẩu của bạn là ${otp}. Mã sẽ hết hạn trong ${minutesLeft} phút.\n\nNếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này.\n\nTrân trọng,\nĐội ngũ Auction Web`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #0267c1;">Đặt lại mật khẩu</h2>
        <p>Xin chào <strong>${escapedName}</strong>,</p>
        <p>Bạn vừa yêu cầu đặt lại mật khẩu trên <strong>Auction Web</strong>. Mã OTP xác nhận của bạn là:</p>
        <div style="background: #f8f9fa; border-left: 4px solid #0267c1; padding: 16px; margin: 20px 0;">
          <p style="margin: 0; font-size: 24px; font-weight: bold; letter-spacing: 6px; font-family: monospace;">${escapedOtp}</p>
        </div>
        <p>Mã OTP sẽ hết hạn trong <strong>${minutesLeft} phút</strong>.</p>
        <p>Nếu bạn không thực hiện yêu cầu này, vui lòng bỏ qua email và giữ an toàn cho tài khoản của bạn.</p>
        <hr style="border: none; border-top: 1px solid #e2e6ef; margin: 24px 0;">
        <p style="color: #666; font-size: 13px;">Trân trọng,<br/><strong>Đội ngũ Auction Web</strong></p>
      </div>
    `,
  };
}

async function sendPasswordResetOtpEmail({ to, name, otp, expiresAt, toUserId = null }) {
  if (!to || !otp) {
    throw new Error('Missing recipient email or OTP for password reset');
  }

  if (!isMailerConfigured()) {
    if (!config.isProduction) {
      console.info('[mailer] SMTP chưa cấu hình, bỏ qua gửi email OTP đặt lại mật khẩu cho %s. OTP: %s', to, otp);
    } else {
      console.warn('[mailer] SMTP chưa cấu hình, không thể gửi email OTP đặt lại mật khẩu.');
    }
    return { success: false, skipped: true };
  }

  const message = buildPasswordResetOtpEmail({ name, otp, expiresAt });
  return dispatchMail({ to, toUserId, message, redactLogBody: true });
}

// ========== Q&A NOTIFICATIONS ==========

function buildQuestionNotificationEmail({ sellerName, productTitle, questionText, productUrl, askerName }) {
  const safeSeller = sellerName || 'bạn';
  const safeProduct = productTitle || 'sản phẩm trên Auction Web';
  const safeAsker = askerName || 'Người mua';
  const safeQuestion = questionText || '';
  const link = productUrl || '#';
  const escapedQuestion = escapeHtml(safeQuestion).replace(/\n/g, '<br/>');
  const escapedSeller = escapeHtml(safeSeller);
  const escapedProduct = escapeHtml(safeProduct);
  const escapedAsker = escapeHtml(safeAsker);

  return {
    subject: `Câu hỏi mới về "${safeProduct}"`,
    text: `Xin chào ${safeSeller},\n${safeAsker} vừa đặt câu hỏi về "${safeProduct}":\n"${safeQuestion}"\n\nTrả lời ngay: ${link}\n\nTrân trọng,\nĐội ngũ Auction Web`,
    html: `
      <p>Xin chào <strong>${escapedSeller}</strong>,</p>
      <p><strong>${escapedAsker}</strong> vừa đặt câu hỏi về <em>${escapedProduct}</em>:</p>
      <blockquote style="margin: 0 0 16px 0; padding-left: 12px; border-left: 3px solid #e2e8f0; color: #1f2937;">
        ${escapedQuestion || 'Không có nội dung.'}
      </blockquote>
      <p>
        <a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 18px;border-radius:999px;background:#0f62fe;color:#fff;text-decoration:none;">
          Xem chi tiết sản phẩm & trả lời
        </a>
      </p>
      <p>Trân trọng,<br/>Đội ngũ Auction Web</p>
    `,
  };
}

async function sendQuestionNotificationEmail({
  to,
  sellerName,
  productTitle,
  questionText,
  productUrl,
  askerName,
  toUserId = null,
}) {
  if (!to) {
    throw new Error('Missing recipient email for question notification');
  }

  if (!isMailerConfigured()) {
    console.info('[mailer] SMTP chưa cấu hình, bỏ qua gửi email thông báo câu hỏi cho %s.', to);
    return { success: false, skipped: true };
  }

  const message = buildQuestionNotificationEmail({
    sellerName,
    productTitle,
    questionText,
    productUrl,
    askerName,
  });
  return dispatchMail({ to, toUserId, message });
}

function buildAnswerNotificationEmail({
  recipientName,
  sellerName,
  productTitle,
  questionText,
  answerText,
  productUrl,
}) {
  const safeRecipient = recipientName || 'bạn';
  const safeSeller = sellerName || 'Người bán';
  const safeProduct = productTitle || 'sản phẩm trên Auction Web';
  const safeQuestion = questionText || '';
  const safeAnswer = answerText || '';
  const link = productUrl || '#';

  const escapedRecipient = escapeHtml(safeRecipient);
  const escapedSeller = escapeHtml(safeSeller);
  const escapedProduct = escapeHtml(safeProduct);
  const escapedQuestion = escapeHtml(safeQuestion).replace(/\n/g, '<br/>');
  const escapedAnswer = escapeHtml(safeAnswer).replace(/\n/g, '<br/>');

  return {
    subject: `Phản hồi mới cho câu hỏi về "${safeProduct}"`,
    text: `Xin chào ${safeRecipient},\n\n${safeSeller} vừa trả lời câu hỏi về sản phẩm "${safeProduct}".\n\nCâu hỏi: "${safeQuestion}"\nTrả lời: "${safeAnswer}"\n\nXem chi tiết sản phẩm: ${link}\n\nTrân trọng,\nĐội ngũ Auction Web`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #0f62fe;">💬 Người bán đã trả lời câu hỏi</h2>
        <p>Xin chào <strong>${escapedRecipient}</strong>,</p>
        <p><strong>${escapedSeller}</strong> vừa phản hồi câu hỏi về sản phẩm <em>${escapedProduct}</em>:</p>
        ${
          escapedQuestion
            ? `<div style="margin: 12px 0; padding: 10px 14px; background: #f8fafc; border-left: 3px solid #94a3b8; color: #475569;">
                <p style="margin: 0 0 4px 0; font-size: 12px; font-weight: bold;">Câu hỏi:</p>
                <p style="margin: 0;">${escapedQuestion}</p>
              </div>`
            : ''
        }
        <div style="margin: 12px 0 20px 0; padding: 12px 14px; background: #eff6ff; border-left: 3px solid #0f62fe; color: #1e293b;">
          <p style="margin: 0 0 4px 0; font-size: 12px; font-weight: bold; color: #0f62fe;">Phản hồi từ ${escapedSeller}:</p>
          <p style="margin: 0;">${escapedAnswer || 'Không có nội dung.'}</p>
        </div>
        <p>
          <a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 18px;border-radius:999px;background:#0f62fe;color:#fff;text-decoration:none;font-weight:bold;">
            Xem chi tiết sản phẩm
          </a>
        </p>
        <hr style="border: none; border-top: 1px solid #e2e6ef; margin: 24px 0;">
        <p style="color: #666; font-size: 13px;">Trân trọng,<br/><strong>Đội ngũ Auction Web</strong></p>
      </div>
    `,
  };
}

async function sendAnswerNotificationEmail({
  to,
  recipientName,
  sellerName,
  productTitle,
  questionText,
  answerText,
  productUrl,
  toUserId = null,
}) {
  if (!to) return { success: false, skipped: true };

  if (!isMailerConfigured()) {
    console.info('[mailer] SMTP chưa cấu hình, bỏ qua gửi email thông báo trả lời cho %s.', to);
    return { success: false, skipped: true };
  }

  const message = buildAnswerNotificationEmail({
    recipientName,
    sellerName,
    productTitle,
    questionText,
    answerText,
    productUrl,
  });
  return dispatchMail({ to, toUserId, message });
}

// ========== BID REQUEST NOTIFICATIONS ==========

function buildBidRequestNotificationEmail({ sellerName, bidderName, productTitle, productUrl, message }) {
  const safeSeller = sellerName || 'bạn';
  const safeBidder = bidderName || 'Một người dùng';
  const safeProduct = productTitle || 'sản phẩm trên Auction Web';
  const link = productUrl || '#';
  const escapedSeller = escapeHtml(safeSeller);
  const escapedBidder = escapeHtml(safeBidder);
  const escapedProduct = escapeHtml(safeProduct);
  const escapedMessage = message ? escapeHtml(message).replace(/\n/g, '<br/>') : '';

  return {
    subject: `Yêu cầu tham gia đấu giá "${safeProduct}"`,
    text: `Xin chào ${safeSeller},\n\n${safeBidder} xin phép được tham gia đấu giá sản phẩm "${safeProduct}".\n\n${message ? `Lời nhắn: "${message}"\n\n` : ''}Vui lòng truy cập trang quản lý tài khoản để chấp thuận hoặc từ chối yêu cầu này.\n\nTrân trọng,\nĐội ngũ Auction Web`,
    html: `
      <p>Xin chào <strong>${escapedSeller}</strong>,</p>
      <p><strong>${escapedBidder}</strong> xin phép được tham gia đấu giá sản phẩm <em>${escapedProduct}</em>.</p>
      ${escapedMessage ? `<blockquote style="margin: 0 0 16px 0; padding-left: 12px; border-left: 3px solid #e2e8f0; color: #1f2937;">${escapedMessage}</blockquote>` : ''}
      <p>
        <a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 18px;border-radius:999px;background:#0f62fe;color:#fff;text-decoration:none;">
          Xem và phản hồi yêu cầu
        </a>
      </p>
      <p>Trân trọng,<br/>Đội ngũ Auction Web</p>
    `,
  };
}

async function sendBidRequestNotificationEmail({
  to,
  sellerName,
  bidderName,
  bidderEmail,
  productTitle,
  productUrl,
  message,
  toUserId = null,
}) {
  if (!to) {
    throw new Error('Missing recipient email for bid request notification');
  }

  if (!isMailerConfigured()) {
    console.info('[mailer] SMTP chưa cấu hình, bỏ qua gửi email thông báo yêu cầu đấu giá cho %s.', to);
    return { success: false, skipped: true };
  }

  const emailContent = buildBidRequestNotificationEmail({
    sellerName,
    bidderName,
    bidderEmail,
    productTitle,
    productUrl,
    message,
  });
  return dispatchMail({ to, toUserId, message: emailContent });
}

function buildBidRequestResponseEmail({ bidderName, productTitle, productUrl, approved, sellerNote }) {
  const safeBidder = bidderName || 'bạn';
  const safeProduct = productTitle || 'sản phẩm trên Auction Web';
  const link = productUrl || '#';
  const escapedBidder = escapeHtml(safeBidder);
  const escapedProduct = escapeHtml(safeProduct);
  const escapedNote = sellerNote ? escapeHtml(sellerNote).replace(/\n/g, '<br/>') : '';

  const statusText = approved ? 'chấp thuận' : 'từ chối';
  const statusColor = approved ? '#22c55e' : '#ef4444';

  return {
    subject: approved
      ? `Yêu cầu đấu giá "${safeProduct}" đã được chấp thuận!`
      : `Yêu cầu đấu giá "${safeProduct}" đã bị từ chối`,
    text: `Xin chào ${safeBidder},\n\nNgười bán đã ${statusText} yêu cầu tham gia đấu giá sản phẩm "${safeProduct}".\n\n${sellerNote ? `Lời nhắn từ người bán: "${sellerNote}"\n\n` : ''}${approved ? 'Bạn có thể đặt giá ngay bây giờ.' : 'Bạn có thể gửi lại yêu cầu với lời nhắn thuyết phục hơn.'}\n\nTrân trọng,\nĐội ngũ Auction Web`,
    html: `
      <p>Xin chào <strong>${escapedBidder}</strong>,</p>
      <p>Người bán đã <strong style="color: ${statusColor};">${statusText}</strong> yêu cầu tham gia đấu giá sản phẩm <em>${escapedProduct}</em>.</p>
      ${escapedNote ? `<blockquote style="margin: 0 0 16px 0; padding-left: 12px; border-left: 3px solid #e2e8f0; color: #1f2937;">Lời nhắn từ người bán: ${escapedNote}</blockquote>` : ''}
      <p>${approved ? 'Bạn có thể đặt giá ngay bây giờ!' : 'Bạn có thể gửi lại yêu cầu với lời nhắn thuyết phục hơn.'}</p>
      <p>
        <a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 18px;border-radius:999px;background:#0f62fe;color:#fff;text-decoration:none;">
          Xem sản phẩm
        </a>
      </p>
      <p>Trân trọng,<br/>Đội ngũ Auction Web</p>
    `,
  };
}

async function sendBidRequestResponseEmail({
  to,
  bidderName,
  productTitle,
  productUrl,
  approved,
  sellerNote,
  toUserId = null,
}) {
  if (!to) {
    throw new Error('Missing recipient email for bid request response');
  }

  if (!isMailerConfigured()) {
    console.info('[mailer] SMTP chưa cấu hình, bỏ qua gửi email phản hồi yêu cầu đấu giá cho %s.', to);
    return { success: false, skipped: true };
  }

  const emailContent = buildBidRequestResponseEmail({
    bidderName,
    productTitle,
    productUrl,
    approved,
    sellerNote,
  });
  return dispatchMail({ to, toUserId, message: emailContent });
}

// ========== BID SUCCESS NOTIFICATIONS ==========

function buildBidSuccessEmailForBidder({ bidderName, productTitle, productUrl, bidAmount }) {
  const safeBidder = bidderName || 'bạn';
  const safeProduct = productTitle || 'sản phẩm';
  const link = productUrl || '#';

  return {
    subject: `Đặt giá thành công: ${safeProduct}`,
    text: `Xin chào ${safeBidder},\n\nBạn đã đặt giá ${bidAmount} cho sản phẩm "${safeProduct}" thành công.\n\nBạn đang là người dẫn đầu! Hãy theo dõi để không bỏ lỡ cơ hội.\n\nXem sản phẩm: ${link}\n\nTrân trọng,\nĐội ngũ Auction Web`,
    html: `
      <p>Xin chào <strong>${escapeHtml(safeBidder)}</strong>,</p>
      <p>Bạn đã đặt giá <strong style="color: #22c55e;">${escapeHtml(bidAmount)}</strong> cho sản phẩm <em>${escapeHtml(safeProduct)}</em> thành công.</p>
      <p>🎉 <strong>Bạn đang là người dẫn đầu!</strong> Hãy theo dõi để không bỏ lỡ cơ hội.</p>
      <p>
        <a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 18px;border-radius:999px;background:#0f62fe;color:#fff;text-decoration:none;">
          Xem sản phẩm
        </a>
      </p>
      <p>Trân trọng,<br/>Đội ngũ Auction Web</p>
    `,
  };
}

function buildBidNotificationForSeller({ sellerName, productTitle, productUrl, bidderName, bidAmount, bidCount }) {
  const safeSeller = sellerName || 'bạn';
  const safeProduct = productTitle || 'sản phẩm';
  const safeBidder = bidderName || 'Người mua';
  const link = productUrl || '#';

  return {
    subject: `Có người đặt giá mới: ${safeProduct}`,
    text: `Xin chào ${safeSeller},\n\n${safeBidder} vừa đặt giá ${bidAmount} cho sản phẩm "${safeProduct}".\n\nTổng số lượt đặt giá: ${bidCount}\n\nXem chi tiết: ${link}\n\nTrân trọng,\nĐội ngũ Auction Web`,
    html: `
      <p>Xin chào <strong>${escapeHtml(safeSeller)}</strong>,</p>
      <p><strong>${escapeHtml(safeBidder)}</strong> vừa đặt giá <strong style="color: #22c55e;">${escapeHtml(bidAmount)}</strong> cho sản phẩm <em>${escapeHtml(safeProduct)}</em>.</p>
      <p>📊 Tổng số lượt đặt giá: <strong>${bidCount}</strong></p>
      <p>
        <a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 18px;border-radius:999px;background:#0f62fe;color:#fff;text-decoration:none;">
          Xem chi tiết sản phẩm
        </a>
      </p>
      <p>Trân trọng,<br/>Đội ngũ Auction Web</p>
    `,
  };
}

function buildOutbidNotificationEmail({ previousBidderName, productTitle, productUrl, newBidAmount, yourBidAmount }) {
  const safeBidder = previousBidderName || 'bạn';
  const safeProduct = productTitle || 'sản phẩm';
  const link = productUrl || '#';

  return {
    subject: `Bạn đã bị vượt giá: ${safeProduct}`,
    text: `Xin chào ${safeBidder},\n\nCó người vừa đặt giá ${newBidAmount} cho sản phẩm "${safeProduct}", vượt qua giá ${yourBidAmount} của bạn.\n\nHãy đặt giá cao hơn để giành lại vị trí dẫn đầu!\n\nXem sản phẩm: ${link}\n\nTrân trọng,\nĐội ngũ Auction Web`,
    html: `
      <p>Xin chào <strong>${escapeHtml(safeBidder)}</strong>,</p>
      <p>⚠️ Có người vừa đặt giá <strong style="color: #ef4444;">${escapeHtml(newBidAmount)}</strong> cho sản phẩm <em>${escapeHtml(safeProduct)}</em>, vượt qua giá <strong>${escapeHtml(yourBidAmount)}</strong> của bạn.</p>
      <p>Hãy đặt giá cao hơn để giành lại vị trí dẫn đầu!</p>
      <p>
        <a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 18px;border-radius:999px;background:#ef4444;color:#fff;text-decoration:none;">
          Đặt giá ngay
        </a>
      </p>
      <p>Trân trọng,<br/>Đội ngũ Auction Web</p>
    `,
  };
}

async function sendBidSuccessEmail({
  to,
  bidderName,
  productTitle,
  productUrl,
  bidAmount,
  toUserId = null,
}) {
  if (!to) return { success: false, skipped: true };

  if (!isMailerConfigured()) {
    console.info('[mailer] SMTP chưa cấu hình, bỏ qua gửi email đặt giá thành công cho %s.', to);
    return { success: false, skipped: true };
  }

  const emailContent = buildBidSuccessEmailForBidder({ bidderName, productTitle, productUrl, bidAmount });
  return dispatchMail({ to, toUserId, message: emailContent });
}

async function sendBidNotificationToSeller({
  to,
  sellerName,
  productTitle,
  productUrl,
  bidderName,
  bidAmount,
  bidCount,
  toUserId = null,
}) {
  if (!to) return { success: false, skipped: true };

  if (!isMailerConfigured()) {
    console.info('[mailer] SMTP chưa cấu hình, bỏ qua gửi email thông báo đặt giá cho seller %s.', to);
    return { success: false, skipped: true };
  }

  const emailContent = buildBidNotificationForSeller({
    sellerName,
    productTitle,
    productUrl,
    bidderName,
    bidAmount,
    bidCount,
  });
  return dispatchMail({ to, toUserId, message: emailContent });
}

async function sendOutbidNotificationEmail({
  to,
  previousBidderName,
  productTitle,
  productUrl,
  newBidAmount,
  yourBidAmount,
  toUserId = null,
}) {
  if (!to) return { success: false, skipped: true };

  if (!isMailerConfigured()) {
    console.info('[mailer] SMTP chưa cấu hình, bỏ qua gửi email thông báo bị vượt giá cho %s.', to);
    return { success: false, skipped: true };
  }

  const emailContent = buildOutbidNotificationEmail({
    previousBidderName,
    productTitle,
    productUrl,
    newBidAmount,
    yourBidAmount,
  });
  return dispatchMail({ to, toUserId, message: emailContent });
}

// ========== ADMIN PASSWORD RESET ==========

function buildPasswordResetEmail({ userName, newPassword }) {
  const safeName = userName || 'bạn';
  const escapedName = escapeHtml(safeName);
  const safePassword = escapeHtml(newPassword);

  return {
    subject: 'Mật khẩu tài khoản của bạn đã được đặt lại - Auction Web',
    text: `Xin chào ${safeName},\n\nMật khẩu tài khoản của bạn trên Auction Web đã được đặt lại bởi quản trị viên.\n\nMật khẩu mới của bạn là: ${newPassword}\n\nVui lòng đăng nhập và đổi mật khẩu ngay để bảo mật tài khoản.\n\nNếu bạn không yêu cầu đặt lại mật khẩu, vui lòng liên hệ với chúng tôi.\n\nTrân trọng,\nĐội ngũ Auction Web`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #0267c1;">Mật khẩu đã được đặt lại</h2>
        <p>Xin chào <strong>${escapedName}</strong>,</p>
        <p>Mật khẩu tài khoản của bạn trên <strong>Auction Web</strong> đã được đặt lại bởi quản trị viên.</p>
        <div style="background: #f8f9fa; border-left: 4px solid #0267c1; padding: 16px; margin: 20px 0;">
          <p style="margin: 0 0 8px 0; font-size: 14px; color: #666;">Mật khẩu mới của bạn:</p>
          <p style="margin: 0; font-size: 20px; font-weight: bold; font-family: monospace; letter-spacing: 2px;">${safePassword}</p>
        </div>
        <p style="color: #dc3545; font-weight: 500;">⚠️ Vui lòng đăng nhập và đổi mật khẩu ngay để bảo mật tài khoản.</p>
        <p>Nếu bạn không yêu cầu đặt lại mật khẩu, vui lòng liên hệ với chúng tôi.</p>
        <hr style="border: none; border-top: 1px solid #e2e6ef; margin: 24px 0;">
        <p style="color: #666; font-size: 13px;">Trân trọng,<br/><strong>Đội ngũ Auction Web</strong></p>
      </div>
    `,
  };
}

async function sendPasswordResetEmail({ to, userName, newPassword, toUserId = null }) {
  if (!to || !newPassword) {
    throw new Error('Missing recipient email or new password');
  }

  if (!isMailerConfigured()) {
    console.info('[mailer] SMTP chưa cấu hình, bỏ qua gửi email reset mật khẩu cho %s.', to);
    return { success: false, skipped: true };
  }

  const message = buildPasswordResetEmail({ userName, newPassword });
  return dispatchMail({ to, toUserId, message, redactLogBody: true });
}

// ========== AUCTION ENDING SOON NOTIFICATION ==========

function buildAuctionEndingSoonEmail({
  bidderName,
  productTitle,
  productUrl,
  endTime,
  currentPrice,
  yourBidAmount,
  isWinning,
}) {
  const safeBidder = escapeHtml(bidderName || 'bạn');
  const safeProduct = escapeHtml(productTitle || 'sản phẩm');
  const link = productUrl || '#';
  const statusText = isWinning ? '🏆 Bạn đang dẫn đầu!' : '⚠️ Bạn đã bị vượt giá!';
  const statusColor = isWinning ? '#22c55e' : '#ef4444';
  const actionText = isWinning ? 'Theo dõi để đảm bảo chiến thắng' : 'Đặt giá ngay để giành lại vị trí!';

  return {
    subject: `Sắp kết thúc: ${productTitle}`,
    text: `Xin chào ${bidderName || 'bạn'},\n\nPhiên đấu giá "${productTitle}" sắp kết thúc vào ${endTime}.\n\n${isWinning ? 'Bạn đang dẫn đầu với giá ' + yourBidAmount : 'Bạn đã bị vượt giá. Giá hiện tại: ' + currentPrice}\n\n${actionText}\n\nXem sản phẩm: ${link}\n\nTrân trọng,\nĐội ngũ Auction Web`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #f59e0b;">⏰ Phiên đấu giá sắp kết thúc!</h2>
        <p>Xin chào <strong>${safeBidder}</strong>,</p>
        <p>Phiên đấu giá <em>${safeProduct}</em> sắp kết thúc vào <strong>${escapeHtml(endTime)}</strong>.</p>
        <div style="background: #f8f9fa; border-left: 4px solid ${statusColor}; padding: 16px; margin: 20px 0;">
          <p style="margin: 0; font-size: 16px; color: ${statusColor}; font-weight: bold;">${statusText}</p>
          <p style="margin: 8px 0 0 0;">Giá hiện tại: <strong>${escapeHtml(currentPrice)}</strong></p>
          ${!isWinning ? `<p style="margin: 4px 0 0 0;">Giá của bạn: ${escapeHtml(yourBidAmount)}</p>` : ''}
        </div>
        <p>${actionText}</p>
        <p>
          <a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:${isWinning ? '#22c55e' : '#ef4444'};color:#fff;text-decoration:none;font-weight:bold;">
            ${isWinning ? 'Theo dõi phiên đấu giá' : 'Đặt giá ngay'}
          </a>
        </p>
        <hr style="border: none; border-top: 1px solid #e2e6ef; margin: 24px 0;">
        <p style="color: #666; font-size: 13px;">Trân trọng,<br/><strong>Đội ngũ Auction Web</strong></p>
      </div>
    `,
  };
}

async function sendAuctionEndingSoonEmail({
  to,
  bidderName,
  productTitle,
  productUrl,
  endTime,
  currentPrice,
  yourBidAmount,
  isWinning,
  toUserId = null,
}) {
  if (!to) return { success: false, skipped: true };

  if (!isMailerConfigured()) {
    console.info('[mailer] SMTP chưa cấu hình, bỏ qua gửi email sắp kết thúc cho %s.', to);
    return { success: false, skipped: true };
  }

  const emailContent = buildAuctionEndingSoonEmail({
    bidderName,
    productTitle,
    productUrl,
    endTime,
    currentPrice,
    yourBidAmount,
    isWinning,
  });
  return dispatchMail({ to, toUserId, message: emailContent });
}

// ========== AUCTION WON NOTIFICATION ==========

function buildAuctionWonEmail({ winnerName, productTitle, productUrl, finalPrice, sellerName }) {
  const safeWinner = escapeHtml(winnerName || 'bạn');
  const safeProduct = escapeHtml(productTitle || 'sản phẩm');
  const safeSeller = escapeHtml(sellerName || 'Người bán');
  const link = productUrl || '#';

  return {
    subject: `🎉 Chúc mừng! Bạn đã thắng đấu giá: ${productTitle}`,
    text: `Xin chào ${winnerName || 'bạn'},\n\nChúc mừng! Bạn đã thắng phiên đấu giá "${productTitle}" với giá ${finalPrice}.\n\nVui lòng liên hệ người bán ${sellerName || 'Người bán'} để hoàn tất giao dịch.\n\nXem chi tiết: ${link}\n\nTrân trọng,\nĐội ngũ Auction Web`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #22c55e;">🎉 Chúc mừng! Bạn đã thắng!</h2>
        <p>Xin chào <strong>${safeWinner}</strong>,</p>
        <p>Bạn đã thắng phiên đấu giá <em>${safeProduct}</em>!</p>
        <div style="background: #ecfdf5; border-left: 4px solid #22c55e; padding: 16px; margin: 20px 0;">
          <p style="margin: 0; font-size: 18px; font-weight: bold; color: #22c55e;">Giá chiến thắng: ${escapeHtml(finalPrice)}</p>
          <p style="margin: 8px 0 0 0;">Người bán: <strong>${safeSeller}</strong></p>
        </div>
        <p>Vui lòng truy cập trang đơn hàng để hoàn tất thanh toán và nhận hàng.</p>
        <p>
          <a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:#22c55e;color:#fff;text-decoration:none;font-weight:bold;">
            Xem đơn hàng
          </a>
        </p>
        <hr style="border: none; border-top: 1px solid #e2e6ef; margin: 24px 0;">
        <p style="color: #666; font-size: 13px;">Trân trọng,<br/><strong>Đội ngũ Auction Web</strong></p>
      </div>
    `,
  };
}

async function sendAuctionWonEmail({
  to,
  winnerName,
  productTitle,
  productUrl,
  finalPrice,
  sellerName,
  toUserId = null,
}) {
  if (!to) return { success: false, skipped: true };

  if (!isMailerConfigured()) {
    console.info('[mailer] SMTP chưa cấu hình, bỏ qua gửi email thắng đấu giá cho %s.', to);
    return { success: false, skipped: true };
  }

  const emailContent = buildAuctionWonEmail({ winnerName, productTitle, productUrl, finalPrice, sellerName });
  return dispatchMail({ to, toUserId, message: emailContent });
}

// ========== AUCTION LOST NOTIFICATION ==========

function buildAuctionLostEmail({ bidderName, productTitle, productUrl, finalPrice, yourBidAmount }) {
  const safeBidder = escapeHtml(bidderName || 'bạn');
  const safeProduct = escapeHtml(productTitle || 'sản phẩm');
  const link = productUrl || '#';

  return {
    subject: `Phiên đấu giá đã kết thúc: ${productTitle}`,
    text: `Xin chào ${bidderName || 'bạn'},\n\nPhiên đấu giá "${productTitle}" đã kết thúc.\n\nRất tiếc, bạn không phải người thắng cuộc. Giá chiến thắng là ${finalPrice}, cao hơn giá tối đa ${yourBidAmount} của bạn.\n\nHãy tham gia các phiên đấu giá khác!\n\nXem sản phẩm khác: ${link}\n\nTrân trọng,\nĐội ngũ Auction Web`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #6b7280;">Phiên đấu giá đã kết thúc</h2>
        <p>Xin chào <strong>${safeBidder}</strong>,</p>
        <p>Phiên đấu giá <em>${safeProduct}</em> đã kết thúc.</p>
        <div style="background: #fef2f2; border-left: 4px solid #ef4444; padding: 16px; margin: 20px 0;">
          <p style="margin: 0; color: #ef4444;">Rất tiếc, bạn không phải người thắng cuộc.</p>
          <p style="margin: 8px 0 0 0;">Giá chiến thắng: <strong>${escapeHtml(finalPrice)}</strong></p>
          <p style="margin: 4px 0 0 0;">Giá tối đa của bạn: ${escapeHtml(yourBidAmount)}</p>
        </div>
        <p>Đừng nản lòng! Hãy khám phá các sản phẩm khác đang được đấu giá.</p>
        <p>
          <a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:#0f62fe;color:#fff;text-decoration:none;font-weight:bold;">
            Xem sản phẩm khác
          </a>
        </p>
        <hr style="border: none; border-top: 1px solid #e2e6ef; margin: 24px 0;">
        <p style="color: #666; font-size: 13px;">Trân trọng,<br/><strong>Đội ngũ Auction Web</strong></p>
      </div>
    `,
  };
}

async function sendAuctionLostEmail({
  to,
  bidderName,
  productTitle,
  productUrl,
  finalPrice,
  yourBidAmount,
  toUserId = null,
}) {
  if (!to) return { success: false, skipped: true };

  if (!isMailerConfigured()) {
    console.info('[mailer] SMTP chưa cấu hình, bỏ qua gửi email thua đấu giá cho %s.', to);
    return { success: false, skipped: true };
  }

  const emailContent = buildAuctionLostEmail({
    bidderName,
    productTitle,
    productUrl,
    finalPrice,
    yourBidAmount,
  });
  return dispatchMail({ to, toUserId, message: emailContent });
}

// ========== AUCTION ENDED NOTIFICATION FOR SELLER ==========

function buildAuctionEndedForSellerEmail({ sellerName, productTitle, productUrl, finalPrice, winnerName, bidCount }) {
  const safeSeller = escapeHtml(sellerName || 'bạn');
  const safeProduct = escapeHtml(productTitle || 'sản phẩm');
  const safeWinner = escapeHtml(winnerName || 'Người thắng');
  const link = productUrl || '#';
  const hasWinner = Number(bidCount || 0) > 0;

  return {
    subject: hasWinner
      ? `🎉 Phiên đấu giá kết thúc thành công: ${productTitle}`
      : `Phiên đấu giá đã kết thúc: ${productTitle}`,
    text: hasWinner
      ? `Xin chào ${sellerName || 'bạn'},\n\nPhiên đấu giá "${productTitle}" đã kết thúc thành công!\n\nGiá bán: ${finalPrice}\nNgười thắng: ${winnerName || 'Người thắng'}\nTổng số lượt đặt giá: ${bidCount}\n\nVui lòng liên hệ người mua để hoàn tất giao dịch.\n\nXem chi tiết: ${link}\n\nTrân trọng,\nĐội ngũ Auction Web`
      : `Xin chào ${sellerName || 'bạn'},\n\nPhiên đấu giá "${productTitle}" đã kết thúc nhưng không có ai đặt giá.\n\nBạn có thể đăng lại sản phẩm hoặc điều chỉnh giá khởi điểm.\n\nXem chi tiết: ${link}\n\nTrân trọng,\nĐội ngũ Auction Web`,
    html: hasWinner
      ? `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #22c55e;">🎉 Phiên đấu giá kết thúc thành công!</h2>
        <p>Xin chào <strong>${safeSeller}</strong>,</p>
        <p>Phiên đấu giá <em>${safeProduct}</em> đã kết thúc thành công!</p>
        <div style="background: #ecfdf5; border-left: 4px solid #22c55e; padding: 16px; margin: 20px 0;">
          <p style="margin: 0; font-size: 18px; font-weight: bold; color: #22c55e;">Giá bán: ${escapeHtml(finalPrice)}</p>
          <p style="margin: 8px 0 0 0;">Người thắng: <strong>${safeWinner}</strong></p>
          <p style="margin: 4px 0 0 0;">Tổng số lượt đặt giá: ${bidCount}</p>
        </div>
        <p>Vui lòng truy cập trang đơn hàng để xử lý giao dịch.</p>
        <p>
          <a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:#22c55e;color:#fff;text-decoration:none;font-weight:bold;">
            Xem đơn hàng
          </a>
        </p>
        <hr style="border: none; border-top: 1px solid #e2e6ef; margin: 24px 0;">
        <p style="color: #666; font-size: 13px;">Trân trọng,<br/><strong>Đội ngũ Auction Web</strong></p>
      </div>
    `
      : `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #6b7280;">Phiên đấu giá đã kết thúc</h2>
        <p>Xin chào <strong>${safeSeller}</strong>,</p>
        <p>Phiên đấu giá <em>${safeProduct}</em> đã kết thúc nhưng <strong>không có ai đặt giá</strong>.</p>
        <p>Bạn có thể:</p>
        <ul>
          <li>Đăng lại sản phẩm với giá khởi điểm thấp hơn</li>
          <li>Cập nhật mô tả và hình ảnh sản phẩm</li>
          <li>Gia hạn thời gian đấu giá</li>
        </ul>
        <p>
          <a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:#0f62fe;color:#fff;text-decoration:none;font-weight:bold;">
            Quản lý sản phẩm
          </a>
        </p>
        <hr style="border: none; border-top: 1px solid #e2e6ef; margin: 24px 0;">
        <p style="color: #666; font-size: 13px;">Trân trọng,<br/><strong>Đội ngũ Auction Web</strong></p>
      </div>
    `,
  };
}

async function sendAuctionEndedForSellerEmail({
  to,
  sellerName,
  productTitle,
  productUrl,
  finalPrice,
  winnerName,
  bidCount,
  toUserId = null,
}) {
  if (!to) return { success: false, skipped: true };

  if (!isMailerConfigured()) {
    console.info('[mailer] SMTP chưa cấu hình, bỏ qua gửi email kết thúc đấu giá cho seller %s.', to);
    return { success: false, skipped: true };
  }

  const emailContent = buildAuctionEndedForSellerEmail({
    sellerName,
    productTitle,
    productUrl,
    finalPrice,
    winnerName,
    bidCount,
  });
  return dispatchMail({ to, toUserId, message: emailContent });
}

// ========== BUY NOW NOTIFICATIONS ==========

function buildBuyNowBuyerEmail({ buyerName, sellerName, productTitle, priceFormatted, productUrl }) {
  const safeBuyer = buyerName || 'bạn';
  const safeSeller = sellerName || 'Người bán';
  const safeProduct = productTitle || 'sản phẩm';
  const link = productUrl || '#';

  return {
    subject: `Xác nhận Mua ngay thành công: ${safeProduct}`,
    text: `Xin chào ${safeBuyer},\n\nBạn đã mua ngay thành công sản phẩm "${safeProduct}" với giá ${priceFormatted}.\n\nNgười bán: ${safeSeller}\nVui lòng truy cập trang đơn hàng để cung cấp thông tin thanh toán và nhận hàng: ${link}\n\nTrân trọng,\nĐội ngũ Auction Web`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #22c55e;">✅ Mua ngay thành công!</h2>
        <p>Xin chào <strong>${escapeHtml(safeBuyer)}</strong>,</p>
        <p>Bạn đã mua ngay sản phẩm <em>${escapeHtml(safeProduct)}</em> thành công.</p>
        <div style="background: #ecfdf5; border-left: 4px solid #22c55e; padding: 16px; margin: 20px 0;">
          <p style="margin: 0; font-size: 18px; font-weight: bold; color: #22c55e;">Giá mua ngay: ${escapeHtml(priceFormatted)}</p>
          <p style="margin: 8px 0 0 0;">Người bán: <strong>${escapeHtml(safeSeller)}</strong></p>
        </div>
        <p>Vui lòng truy cập trang đơn hàng để hoàn tất thông tin thanh toán và địa chỉ giao nhận.</p>
        <p>
          <a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:#22c55e;color:#fff;text-decoration:none;font-weight:bold;">
            Xem chi tiết đơn hàng
          </a>
        </p>
        <hr style="border: none; border-top: 1px solid #e2e6ef; margin: 24px 0;">
        <p style="color: #666; font-size: 13px;">Trân trọng,<br/><strong>Đội ngũ Auction Web</strong></p>
      </div>
    `,
  };
}

function buildBuyNowSellerEmail({ sellerName, buyerName, productTitle, priceFormatted, productUrl }) {
  const safeSeller = sellerName || 'bạn';
  const safeBuyer = buyerName || 'Người mua';
  const safeProduct = productTitle || 'sản phẩm';
  const link = productUrl || '#';

  return {
    subject: `🎉 Sản phẩm đã được Mua ngay: ${safeProduct}`,
    text: `Xin chào ${safeSeller},\n\n${safeBuyer} vừa sử dụng tính năng Mua ngay cho sản phẩm "${safeProduct}" với giá ${priceFormatted}.\n\nPhiên đấu giá đã kết thúc và đơn hàng đã được khởi tạo. Vui lòng theo dõi đơn hàng tại: ${link}\n\nTrân trọng,\nĐội ngũ Auction Web`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #22c55e;">🎉 Sản phẩm đã được Mua ngay!</h2>
        <p>Xin chào <strong>${escapeHtml(safeSeller)}</strong>,</p>
        <p><strong>${escapeHtml(safeBuyer)}</strong> vừa mua ngay sản phẩm <em>${escapeHtml(safeProduct)}</em>.</p>
        <div style="background: #ecfdf5; border-left: 4px solid #22c55e; padding: 16px; margin: 20px 0;">
          <p style="margin: 0; font-size: 18px; font-weight: bold; color: #22c55e;">Giá bán: ${escapeHtml(priceFormatted)}</p>
          <p style="margin: 8px 0 0 0;">Người mua: <strong>${escapeHtml(safeBuyer)}</strong></p>
        </div>
        <p>Đơn hàng đã được khởi tạo. Vui lòng truy cập trang đơn hàng để xác nhận thanh toán và giao hàng.</p>
        <p>
          <a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:#0f62fe;color:#fff;text-decoration:none;font-weight:bold;">
            Quản lý đơn hàng
          </a>
        </p>
        <hr style="border: none; border-top: 1px solid #e2e6ef; margin: 24px 0;">
        <p style="color: #666; font-size: 13px;">Trân trọng,<br/><strong>Đội ngũ Auction Web</strong></p>
      </div>
    `,
  };
}

async function sendBuyNowNotificationEmails({ buyer, seller, productTitle, priceFormatted, productUrl }) {
  const results = {
    buyer: { success: false, skipped: true },
    seller: { success: false, skipped: true },
  };

  if (!isMailerConfigured()) {
    console.info('[mailer] SMTP chưa cấu hình, bỏ qua gửi email Mua ngay cho "%s".', productTitle);
    return results;
  }

  const tasks = [];

  if (buyer?.email) {
    const buyerMessage = buildBuyNowBuyerEmail({
      buyerName: buyer.name,
      sellerName: seller?.name,
      productTitle,
      priceFormatted,
      productUrl,
    });
    tasks.push(
      dispatchMail({ to: buyer.email, toUserId: buyer.id || null, message: buyerMessage })
        .then((res) => {
          results.buyer = res;
        })
        .catch((error) => {
          console.warn('[mailer] Lỗi gửi email Mua ngay cho người mua:', error.message);
          results.buyer = { success: false, error: error.message };
        })
    );
  }

  if (seller?.email) {
    const sellerMessage = buildBuyNowSellerEmail({
      sellerName: seller.name,
      buyerName: buyer?.name,
      productTitle,
      priceFormatted,
      productUrl,
    });
    tasks.push(
      dispatchMail({ to: seller.email, toUserId: seller.id || null, message: sellerMessage })
        .then((res) => {
          results.seller = res;
        })
        .catch((error) => {
          console.warn('[mailer] Lỗi gửi email Mua ngay cho người bán:', error.message);
          results.seller = { success: false, error: error.message };
        })
    );
  }

  await Promise.all(tasks);
  return results;
}

// ========== PRODUCT DESCRIPTION UPDATE NOTIFICATION FOR WATCHERS ==========

function buildProductDescriptionUpdateEmail({ watcherName, sellerName, productTitle, productUrl }) {
  const safeWatcher = escapeHtml(watcherName || 'bạn');
  const safeSeller = escapeHtml(sellerName || 'Người bán');
  const safeProduct = escapeHtml(productTitle || 'Sản phẩm');
  const link = productUrl || '#';

  return {
    subject: `Sản phẩm "${productTitle}" vừa được cập nhật mô tả`,
    text: `Xin chào ${watcherName || 'bạn'},\n\n${sellerName || 'Người bán'} vừa cập nhật mô tả cho sản phẩm "${productTitle}" mà bạn đang theo dõi.\n\nHãy xem thông tin mới ngay: ${link}\n\nTrân trọng,\nĐội ngũ Auction Web`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #0f62fe;">📝 Cập nhật mô tả sản phẩm</h2>
        <p>Xin chào <strong>${safeWatcher}</strong>,</p>
        <p><strong>${safeSeller}</strong> vừa cập nhật mô tả cho sản phẩm <em>${safeProduct}</em> mà bạn đang theo dõi.</p>
        <p>Hãy xem ngay để nắm bắt thông tin mới nhất!</p>
        <p>
          <a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:#0f62fe;color:#fff;text-decoration:none;font-weight:bold;">
            Xem sản phẩm
          </a>
        </p>
        <hr style="border: none; border-top: 1px solid #e2e6ef; margin: 24px 0;">
        <p style="color: #666; font-size: 13px;">Trân trọng,<br/><strong>Đội ngũ Auction Web</strong></p>
      </div>
    `,
  };
}

async function sendProductDescriptionUpdateEmail({
  to,
  watcherName,
  sellerName,
  productTitle,
  productUrl,
  toUserId = null,
}) {
  if (!to) return { success: false, skipped: true };

  if (!isMailerConfigured()) {
    console.info('[mailer] SMTP chưa cấu hình, bỏ qua gửi email thông báo cập nhật mô tả cho %s.', to);
    return { success: false, skipped: true };
  }

  const emailContent = buildProductDescriptionUpdateEmail({
    watcherName,
    sellerName,
    productTitle,
    productUrl,
  });
  return dispatchMail({ to, toUserId, message: emailContent });
}

module.exports = {
  isMailerConfigured,
  logEmailSent,
  sendOtpEmail,
  sendPasswordResetOtpEmail,
  sendQuestionNotificationEmail,
  sendAnswerNotificationEmail,
  sendBidRequestNotificationEmail,
  sendBidRequestResponseEmail,
  sendBidSuccessEmail,
  sendBidNotificationToSeller,
  sendOutbidNotificationEmail,
  sendPasswordResetEmail,
  // Auction lifecycle emails
  sendAuctionEndingSoonEmail,
  sendAuctionWonEmail,
  sendAuctionLostEmail,
  sendAuctionEndedForSellerEmail,
  sendBuyNowNotificationEmails,
  // Product update notification
  sendProductDescriptionUpdateEmail,
};
