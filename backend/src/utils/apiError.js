class ApiError extends Error {
  constructor(statusCode, message, { code = null, details = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    Error.captureStackTrace?.(this, this.constructor);
  }
}

function badRequest(message, opts) {
  return new ApiError(400, message, opts);
}

function unauthorized(message = 'Vui lòng đăng nhập để tiếp tục.', opts) {
  return new ApiError(401, message, opts);
}

function forbidden(message = 'Bạn không có quyền thực hiện thao tác này.', opts) {
  return new ApiError(403, message, opts);
}

function notFound(message = 'Không tìm thấy tài nguyên yêu cầu.', opts) {
  return new ApiError(404, message, opts);
}

function conflict(message, opts) {
  return new ApiError(409, message, opts);
}

module.exports = {
  ApiError,
  badRequest,
  unauthorized,
  forbidden,
  notFound,
  conflict,
};
