export class ApiClientError extends Error {
  constructor(message, { status = 500, code = null, details = null } = {}) {
    super(message || 'Đã xảy ra lỗi khi kết nối máy chủ.');
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function buildUrl(path, params) {
  if (!params || typeof params !== 'object') {
    return path;
  }

  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') {
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((item) => {
        if (item !== undefined && item !== null && item !== '') {
          searchParams.append(key, String(item));
        }
      });
    } else {
      searchParams.set(key, String(value));
    }
  });

  const query = searchParams.toString();
  if (!query) return path;
  return path.includes('?') ? `${path}&${query}` : `${path}?${query}`;
}

async function parseResponseSafe(response) {
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }

  try {
    const text = await response.text();
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      return { raw: text };
    }
  } catch {
    return null;
  }
}

async function request(method, path, { params, body, isFormData = false, headers = {}, signal } = {}) {
  const url = buildUrl(path, params);
  const finalHeaders = {
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    ...headers,
  };

  let requestBody;
  if (body !== undefined && body !== null) {
    if (isFormData) {
      requestBody = body;
    } else {
      finalHeaders['Content-Type'] = 'application/json';
      requestBody = JSON.stringify(body);
    }
  }

  let response;
  try {
    response = await fetch(url, {
      method,
      credentials: 'include',
      headers: finalHeaders,
      body: requestBody,
      signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw err;
    }
    throw new ApiClientError('Không thể kết nối tới máy chủ. Vui lòng kiểm tra mạng và thử lại.', {
      status: 0,
      code: 'NETWORK_ERROR',
    });
  }

  const data = await parseResponseSafe(response);

  if (!response.ok || data?.success === false) {
    const message =
      data?.error ||
      data?.message ||
      (response.status === 401
        ? 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
        : response.status === 403
          ? 'Bạn không có quyền thực hiện thao tác này.'
          : response.status === 404
            ? 'Không tìm thấy dữ liệu yêu cầu.'
            : 'Đã xảy ra lỗi hệ thống. Vui lòng thử lại.');

    throw new ApiClientError(message, {
      status: response.status,
      code: data?.code || null,
      details: data?.details || null,
    });
  }

  return data;
}

export const api = {
  get(path, params, options = {}) {
    return request('GET', path, { ...options, params });
  },
  post(path, body, options = {}) {
    return request('POST', path, { ...options, body });
  },
  patch(path, body, options = {}) {
    return request('PATCH', path, { ...options, body });
  },
  put(path, body, options = {}) {
    return request('PUT', path, { ...options, body });
  },
  delete(path, body, options = {}) {
    return request('DELETE', path, { ...options, body });
  },
  upload(path, formData, method = 'POST', options = {}) {
    return request(method, path, { ...options, body: formData, isFormData: true });
  },
};

export default api;
