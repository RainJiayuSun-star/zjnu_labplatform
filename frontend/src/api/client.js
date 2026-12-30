export const SESSION_EXPIRED_EVENT = 'labplatform:session-expired';

function isSessionProbeEndpoint(path) {
  const cleanPath = String(path || '').split('?')[0];
  return cleanPath.endsWith('/auth/login') || cleanPath.endsWith('/auth/me');
}

export class ApiError extends Error {
  constructor(status, message, data = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
    this.detail = data && typeof data === 'object' ? data.detail : null;
  }
}

export function buildQueryString(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return;
    search.set(key, String(value));
  });
  const encoded = search.toString();
  return encoded ? `?${encoded}` : '';
}

function extractErrorMessage(data, status) {
  if (!data) return `Request failed (${status})`;
  if (typeof data === 'string') return data || `Request failed (${status})`;
  if (typeof data.detail === 'string') return data.detail;
  if (Array.isArray(data.detail) && data.detail.length > 0) {
    return data.detail
      .map((item) => item?.msg || item?.message || String(item))
      .join('; ');
  }
  if (typeof data.message === 'string') return data.message;
  return `Request failed (${status})`;
}

function prepareRequestInit(options = {}) {
  const { params, headers: customHeaders, body, ...rest } = options;
  const headers = new Headers(customHeaders || {});

  let finalBody = body;
  if (body instanceof FormData) {
    // Let the browser set multipart/form-data with its boundary.
    headers.delete('Content-Type');
  } else if (body !== undefined && body !== null && typeof body !== 'string' && !(body instanceof Blob)) {
    if (!headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    finalBody = JSON.stringify(body);
  }

  return {
    query: params ? buildQueryString(params) : '',
    init: {
      credentials: 'include',
      ...rest,
      headers,
      body: finalBody,
    },
  };
}

async function parseErrorResponse(response, path = '') {
  const contentType = response.headers.get('Content-Type') || '';
  let data = null;
  try {
    if (contentType.includes('application/json')) {
      data = await response.json();
    } else {
      const text = await response.text();
      data = text ? { detail: text } : null;
    }
  } catch {
    data = null;
  }
  const error = new ApiError(response.status, extractErrorMessage(data, response.status), data);
  if (
    response.status === 401 &&
    !isSessionProbeEndpoint(path) &&
    typeof window !== 'undefined'
  ) {
    window.dispatchEvent(
      new CustomEvent(SESSION_EXPIRED_EVENT, {
        detail: {
          path: String(path || '').split('?')[0],
          message: error.message,
        },
      }),
    );
  }
  return error;
}

/**
 * Send a credentialed request to the backend API and return parsed JSON (or null on 204).
 */
export async function apiRequest(path, options = {}) {
  const { query, init } = prepareRequestInit(options);
  const response = await fetch(`${path}${query}`, init);

  if (!response.ok) {
    throw await parseErrorResponse(response, path);
  }

  if (response.status === 204) {
    return null;
  }

  const contentType = response.headers.get('Content-Type') || '';
  if (contentType.includes('application/json')) {
    return response.json();
  }
  const text = await response.text();
  return text || null;
}

/**
 * Download a binary/text attachment from an API endpoint using session cookies.
 */
export async function apiDownload(path, options = {}) {
  const { query, init } = prepareRequestInit(options);
  const response = await fetch(`${path}${query}`, init);

  if (!response.ok) {
    throw await parseErrorResponse(response, path);
  }

  const disposition = response.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const filename = match ? match[1] : 'download';
  const blob = await response.blob();
  return {
    blob,
    filename,
    contentType: response.headers.get('Content-Type') || 'application/octet-stream',
  };
}
