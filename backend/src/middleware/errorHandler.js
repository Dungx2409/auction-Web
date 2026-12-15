const multer = require('multer');
const { ApiError } = require('../utils/apiError');
const config = require('../config');

function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    error: `Không tìm thấy đường dẫn ${req.method} ${req.originalUrl}`,
    code: 'NOT_FOUND',
  });
}

function errorHandler(err, req, res, _next) {
  if (res.headersSent) {
    return;
  }

  if (err instanceof ApiError) {
    return res.status(err.statusCode).json({
      success: false,
      error: err.message,
      ...(err.code ? { code: err.code } : {}),
      ...(err.details ? { details: err.details } : {}),
    });
  }

  if (err instanceof multer.MulterError) {
    let message = 'Lỗi khi tải tệp lên.';
    if (err.code === 'LIMIT_FILE_SIZE') {
      message = 'Kích thước tệp vượt quá giới hạn cho phép.';
    } else if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
      message = 'Số lượng tệp tải lên vượt quá giới hạn.';
    }
    return res.status(400).json({
      success: false,
      error: message,
      code: err.code,
    });
  }

  if (err && err.code === 'INVALID_FILE_TYPE') {
    return res.status(400).json({
      success: false,
      error: err.message || 'Định dạng tệp không được hỗ trợ.',
      code: err.code,
    });
  }

  // PostgreSQL unique violation
  if (err && err.code === '23505') {
    return res.status(409).json({
      success: false,
      error: 'Dữ liệu đã tồn tại trong hệ thống.',
      code: 'DUPLICATE_ENTRY',
    });
  }

  // PostgreSQL invalid input syntax (e.g., invalid bigint)
  if (err && err.code === '22P02') {
    return res.status(400).json({
      success: false,
      error: 'Định dạng tham số không hợp lệ.',
      code: 'INVALID_INPUT',
    });
  }

  console.error('[api:error]', err);

  return res.status(err?.statusCode || 500).json({
    success: false,
    error: config.isProduction
      ? 'Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau.'
      : err?.message || 'Đã xảy ra lỗi hệ thống.',
    code: err?.code || 'INTERNAL_SERVER_ERROR',
  });
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
