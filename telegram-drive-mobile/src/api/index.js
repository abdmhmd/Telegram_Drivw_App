import axios from 'axios';
import Constants from 'expo-constants';
import { getToken, clearAuth as clearStoredAuth } from '../utils/secureStore';

// ---------------------------------------------------------------------------
// BASE_URL resolution
// ---------------------------------------------------------------------------
// 1. EXPO_PUBLIC_API_URL: explicit LAN URL for phone testing, or deployed URL.
// 2. Expo hostUri fallback for dev builds without an .env override.
// 3. localhost fallback (web/emulator running on the same machine).
const debuggerHost =
  Constants.expoConfig?.hostUri ||
  Constants.expoGoConfig?.debuggerHost ||
  Constants.manifest2?.extra?.expoGo?.debuggerHost;

const host = debuggerHost?.split(':')[0];

export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL ||
  (host ? `http://${host}:5000/api` : 'http://localhost:5000/api');

if (__DEV__) {
  console.log('[api] BASE_URL:', API_BASE_URL);
}

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
});

// ---------------------------------------------------------------------------
// Auth-expired signalling
// ---------------------------------------------------------------------------
// The API layer clears credentials and flips a flag on 401; the UI decides how
// to route (e.g. navigate to Login + show a message). This avoids a hard
// dependency from the API layer onto navigation.
let authExpired = false;
const authExpiredListeners = new Set();

export function onAuthExpired(listener) {
  authExpiredListeners.add(listener);
  return () => authExpiredListeners.delete(listener);
}

export function isAuthExpired() {
  return authExpired;
}

export function resetAuthExpired() {
  authExpired = false;
}

function triggerAuthExpired() {
  if (authExpired) return;
  authExpired = true;
  authExpiredListeners.forEach((listener) => {
    try {
      listener();
    } catch (err) {
      console.warn('[api] auth-expired listener threw:', err?.message);
    }
  });
}

// ---------------------------------------------------------------------------
// Interceptors
// ---------------------------------------------------------------------------
api.interceptors.request.use(async (config) => {
  const token = await getToken();
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const status = error.response?.status;
    const data = error.response?.data;

    // Normalize blank error bodies so callers always get a usable message.
    if (error.response) {
      const dataObj = data && typeof data === 'object' ? data : {};
      const hasError = typeof dataObj.error === 'string' && dataObj.error.trim();
      if (!hasError) {
        error.response.data = {
          ...dataObj,
          error:
            (typeof dataObj.message === 'string' && dataObj.message.trim()) ||
            error.response.statusText ||
            'An unexpected error occurred',
        };
      }
    }

    if (status === 401 && !error.config?.skipAuthExpired) {
      await clearStoredAuth();
      triggerAuthExpired();
    }

    return Promise.reject(error);
  }
);

// ---------------------------------------------------------------------------
// Helpers for header-authenticated file URLs (Image / FileSystem downloads)
// ---------------------------------------------------------------------------
export async function getAuthHeader() {
  const token = await getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function fileUrl(kind, fileId) {
  return `${API_BASE_URL}/files/${kind}/${fileId}`;
}

export function shareUrl(token) {
  return `${API_BASE_URL}/shares/${token}`;
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------
export const authApi = {
  sendCode: (data) => api.post('/auth/send-code', data),
  verifyCode: (data) => api.post('/auth/verify-code', data),
  verify2FA: (data) => api.post('/auth/verify-2fa', data),
  login: (data) => api.post('/auth/login', data),
  getAccounts: () => api.get('/auth/accounts'),
  logout: () => api.post('/auth/logout', null, { skipAuthExpired: true }),
  // LOCAL-DEV-ONLY: QR login bypass
  qrStart: (data) => api.post('/auth/qr/start', data),
  qrStatus: (sessionKey) => api.get(`/auth/qr/status/${sessionKey}`),
};

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------
export const filesApi = {
  list: (parentId = null) => api.get('/files', { params: { parent_id: parentId } }),

  // Axios-based multipart upload (expects a FormData). For local file URIs
  // from expo-image-picker / expo-document-picker use src/utils/upload.js.
  upload: (formData, onProgress) =>
    api.post('/files/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: onProgress,
    }),

  // Binary bodies (RN: use with expo-file-system or Image + fileUrl/getAuthHeader).
  download: (fileId) =>
    api.get(`/files/download/${fileId}`, { responseType: 'arraybuffer' }),
  preview: (fileId) =>
    api.get(`/files/preview/${fileId}`, { responseType: 'arraybuffer' }),

  delete: (fileId) => api.delete(`/files/${fileId}`),
  update: (fileId, data) => api.put(`/files/${fileId}`, data),
  rename: (fileId, name) => api.put(`/files/${fileId}`, { name }),
  move: (fileId, parentId) => api.put(`/files/${fileId}`, { parent_id: parentId }),

  createFolder: (name, parentId) =>
    api.post('/folders', { name, parent_id: parentId }),

  share: (fileId, expiresInHours) =>
    api.post(`/files/${fileId}/share`, { expires_in_hours: expiresInHours }),

  // The backend returns stats inside the list payload; derive them here.
  stats: async (parentId = null) => {
    const res = await api.get('/files', { params: { parent_id: parentId } });
    return res.data.stats;
  },
};

export const foldersApi = {
  create: (data) => api.post('/folders', data),
};

export const sharesApi = {
  // Public (no auth) access to a share token; returns the file bytes.
  access: (token) =>
    api.get(`/shares/${token}`, { responseType: 'arraybuffer' }),
};

export default api;
