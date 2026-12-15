import axios from 'axios';

// LOCALHOST-ONLY: reverted for local dev; restore for deploy
const BASE_URL =
  import.meta.env.VITE_API_BASE_URL ||
  'http://localhost:5000/api';

// LOCALHOST-ONLY: exported so XHR-based uploads can build the URL
export const API_BASE_URL = BASE_URL;

// eslint-disable-next-line no-console
console.log('[API] BASE_URL =', BASE_URL);
console.log('[API] VITE_API_BASE_URL =', import.meta.env.VITE_API_BASE_URL);

const api = axios.create({
  baseURL: BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  // Log the exact full URL axios will hit (method + baseURL + relative url).
  console.log(
    `[API REQUEST] ${(config.method || 'GET').toUpperCase()} ${
      config.baseURL || ''
    }${config.url || ''}`
  );
  return config;
});

function getErrorStatusMessage(status) {
  if (status === 403) return 'Forbidden — you do not have permission';
  if (status === 404) return 'Not found';
  if (status === 409) return 'Conflict';
  if (status === 413) return 'File too large';
  if (status === 429) return 'Too many requests';
  return '';
}

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const reqUrl = error.config?.url || '(unknown)';
    const reqMethod = error.config?.method?.toUpperCase() || '?';
    const status = error.response?.status;
    const respData = error.response?.data;

    console.error(
      `[API Error] ${reqMethod} ${reqUrl} → ${status || 'NO RESPONSE'}`,
      {
        url: reqUrl,
        method: reqMethod,
        status,
        statusText: error.response?.statusText,
        responseData: respData,
        message: error.message,
        fullError: error,
      }
    );

    // UX14: never surface a blank error; normalize to a usable message.
    if (error.response) {
      const data = error.response.data;
      const dataObj = data && typeof data === 'object' ? data : {};
      const hasError = typeof dataObj.error === 'string' && dataObj.error.trim();
      if (!hasError) {
        const friendly =
          (typeof dataObj.message === 'string' && dataObj.message.trim()) ||
          error.response.statusText ||
          getErrorStatusMessage(status) ||
          'An unexpected error occurred';
        error.response.data = { ...dataObj, error: friendly };
      }
    }

    // UX3: don't hard-reload. Clear creds once, then let the app toast + route.
    if (status === 401 && !error.config?.skipAuthRedirect && localStorage.getItem('token')) {
      localStorage.removeItem('token');
      localStorage.removeItem('phone');
      window.dispatchEvent(
        new CustomEvent('auth:expired', {
          detail: { returnUrl: window.location.pathname + window.location.search },
        })
      );
    }
    return Promise.reject(error);
  }
);

export const authApi = {
  sendCode: (data) => api.post('/auth/send-code', data),
  verifyCode: (data) => api.post('/auth/verify-code', data),
  verify2FA: (data) => api.post('/auth/verify-2fa', data),
  login: (data) => api.post('/auth/login', data),
  getAccounts: () => api.get('/auth/accounts'),
  logout: () => api.post('/auth/logout', null, { skipAuthRedirect: true }),
  // LOCAL-DEV-ONLY: QR Login bypass
  qrStart: (data) => api.post('/auth/qr/start', data),
  qrStatus: (sessionKey) => api.get(`/auth/qr/status/${sessionKey}`),
};

// A7: fetch protected file bytes via Authorization header (no JWT in URL).
async function fetchProtectedBlobUrl(fileId, kind, { signal } = {}) {
  const token = localStorage.getItem('token');
  const res = await fetch(`${BASE_URL}/files/${kind}/${fileId}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    signal,
  });
  if (!res.ok) {
    let errData;
    try { errData = await res.json(); } catch { errData = { error: res.statusText }; }
    const err = new Error(errData.error || `Failed to load ${kind} (${res.status})`);
    err.status = res.status;
    err.data = errData;
    throw err;
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

// A7: trigger a browser download from a header-authenticated blob (no token in URL).
async function triggerBlobDownload(fileId, fileName) {
  const objectUrl = await fetchProtectedBlobUrl(fileId, 'download');
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = fileName || 'download';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(objectUrl);
}

export const filesApi = {
  list: (parentId = null) => api.get('/files', { params: { parent_id: parentId } }),
  upload: (formData, onProgress) =>
    api.post('/files/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: onProgress,
    }),
  download: (fileId, fileName) => triggerBlobDownload(fileId, fileName),
  preview: (fileId, opts) => fetchProtectedBlobUrl(fileId, 'preview', opts),
  delete: (fileId) => api.delete(`/files/${fileId}`),
  update: (fileId, data) => api.put(`/files/${fileId}`, data),
  share: (fileId, expiresInHours) =>
    api.post(`/files/${fileId}/share`, { expires_in_hours: expiresInHours }),
  async downloadWithError(fileId) {
    const token = localStorage.getItem('token');
    const res = await fetch(`${BASE_URL}/files/download/${fileId}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      let errData;
      try { errData = await res.json(); } catch { errData = { error: res.statusText }; }
      const err = new Error(errData.error || `Download failed (${res.status})`);
      err.status = res.status;
      err.data = errData;
      throw err;
    }
    return res;
  },
};

export const foldersApi = {
  create: (data) => api.post('/folders', data),
};

export default api;
