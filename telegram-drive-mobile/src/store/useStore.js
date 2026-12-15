import { create } from 'zustand';
import { Appearance } from 'react-native';
import { filesApi, onAuthExpired, resetAuthExpired } from '../api';
import {
  getAuth,
  saveAuth,
  clearAuth as clearStoredAuth,
} from '../utils/secureStore';
import { uploadFile } from '../utils/upload';

function messageFromError(err, fallback) {
  return (
    err?.response?.data?.error ||
    err?.data?.error ||
    err?.message ||
    fallback
  );
}

// On a 401 the API layer clears stored creds and flips its auth-expired flag;
// mirror that in state so the UI can route to Login. Routing itself is the UI's
// responsibility (subscribe via onAuthExpired from src/api when screens exist).
let authExpiryBound = false;
function ensureAuthExpiryBinding() {
  if (authExpiryBound) return;
  authExpiryBound = true;
  onAuthExpired(() => {
    useStore.setState({
      token: null,
      phone: null,
      isAuthenticated: false,
      items: [],
      currentFolder: null,
      selectedItem: null,
    });
  });
}

const useStore = create((set, get) => ({
  // Auth
  token: null,
  phone: null,
  isAuthenticated: false,
  accounts: [],

  // Files
  items: [],
  currentFolder: null,
  breadcrumbs: [{ id: 'root', name: 'Root' }],
  stats: { files: 0, folders: 0, usedSpace: 0 },
  selectedItem: null,
  isLoading: false,
  error: null,
  notice: null,

  // Theme (NativeWind applies the class in the UI; store only tracks choice)
  theme: Appearance.getColorScheme() === 'dark' ? 'dark' : 'light',

  // -------------------------------------------------------------------------
  // Auth actions
  // -------------------------------------------------------------------------
  // Call once on app launch to load persisted creds from SecureStore.
  hydrateAuth: async () => {
    ensureAuthExpiryBinding();
    try {
      const { token, phone } = await getAuth();
      set({ token: token || null, phone: phone || null, isAuthenticated: !!token });
    } catch (err) {
      console.warn('[store] hydrateAuth failed:', err?.message);
    }
  },

  setAuth: async (token, phone) => {
    await saveAuth(token, phone);
    resetAuthExpired();
    set({ token, phone, isAuthenticated: true });
  },

  clearAuth: async () => {
    await clearStoredAuth();
    set({
      token: null,
      phone: null,
      isAuthenticated: false,
      items: [],
      currentFolder: null,
      selectedItem: null,
    });
  },

  setAccounts: (accounts) => set({ accounts }),

  // -------------------------------------------------------------------------
  // File actions
  // -------------------------------------------------------------------------
  loadItems: async (parentId = null) => {
    set({ isLoading: true, error: null });
    try {
      const res = await filesApi.list(parentId);
      set({
        items: res.data.items,
        currentFolder: parentId,
        breadcrumbs: res.data.breadcrumbs || [{ id: 'root', name: 'Root' }],
        stats: res.data.stats,
        isLoading: false,
      });
    } catch (err) {
      const msg = messageFromError(err, 'Failed to load files');
      set({ error: msg, isLoading: false });
      get().notify('error', msg);
    }
  },

  // files: Array<{ uri, name, type, size }> from expo-image/document-picker.
  // onProgress(file, { loaded, total, percent }) is called per file.
  uploadFiles: async (files = [], parentId = null, onProgress) => {
    const results = [];
    for (const file of files) {
      try {
        const { promise } = uploadFile(file, parentId, (progress) =>
          onProgress?.(file, progress)
        );
        await promise;
        results.push({ file, success: true });
        get().notify('success', `${file.name} uploaded`);
      } catch (err) {
        const msg = messageFromError(err, `Failed to upload ${file.name}`);
        results.push({ file, success: false, error: msg });
        set({ error: msg });
        get().notify('error', `Upload failed: ${msg}`);
      }
    }
    await get().loadItems(parentId);
    return results;
  },

  deleteItem: async (itemId) => {
    try {
      await filesApi.delete(itemId);
      get().notify('success', 'File deleted');
      await get().loadItems(get().currentFolder);
    } catch (err) {
      const status = err.response?.status;
      let msg = messageFromError(err, 'Failed to delete');
      if (status === 403) msg = 'You do not have permission to delete this file';
      else if (status === 404) msg = 'File not found';
      else if (!err.response && !err.status) msg = 'Delete failed: Network error. Please check your connection.';
      set({ error: msg });
      get().notify('error', msg);
    }
  },

  renameItem: async (itemId, name) => {
    try {
      await filesApi.rename(itemId, name);
      get().notify('success', 'Renamed successfully');
      await get().loadItems(get().currentFolder);
    } catch (err) {
      const status = err.response?.status;
      let msg = messageFromError(err, 'Failed to rename');
      if (status === 403) msg = 'You do not have permission to rename this file';
      else if (status === 404) msg = 'File not found';
      else if (!err.response && !err.status) msg = 'Rename failed: Network error. Please check your connection.';
      set({ error: msg });
      get().notify('error', msg);
    }
  },

  moveItem: async (itemId, parentId) => {
    try {
      await filesApi.move(itemId, parentId);
      get().notify('success', 'Moved successfully');
      await get().loadItems(get().currentFolder);
    } catch (err) {
      const status = err.response?.status;
      let msg = messageFromError(err, 'Failed to move');
      if (status === 403) msg = 'You do not have permission to move this file';
      else if (status === 404) msg = 'File not found';
      else if (!err.response && !err.status) msg = 'Move failed: Network error. Please check your connection.';
      set({ error: msg });
      get().notify('error', msg);
    }
  },

  createFolder: async (name, parentId) => {
    try {
      await filesApi.createFolder(name, parentId);
      get().notify('success', 'Folder created');
      await get().loadItems(parentId);
    } catch (err) {
      const msg = messageFromError(err, 'Failed to create folder');
      set({ error: msg });
      get().notify('error', msg);
    }
  },

  createShareLink: async (fileId, expiresInHours) => {
    try {
      const res = await filesApi.share(fileId, expiresInHours);
      get().notify('success', 'Share link created');
      return res.data;
    } catch (err) {
      const status = err.response?.status;
      let msg = messageFromError(err, 'Failed to create share link');
      if (status === 403) msg = 'You do not have permission to share this file';
      else if (status === 404) msg = 'File not found';
      else if (!err.response && !err.status) msg = 'Share failed: Network error. Please check your connection.';
      set({ error: msg });
      get().notify('error', msg);
      return null;
    }
  },

  // Alias kept for parity with the requested action list.
  shareItem: (fileId, expiresInHours) => get().createShareLink(fileId, expiresInHours),

  // -------------------------------------------------------------------------
  // Navigation / selection
  // -------------------------------------------------------------------------
  navigateToFolder: async (folderId) => {
    if (folderId === 'root' || folderId === null || folderId === undefined) {
      await get().loadItems(null);
    } else {
      await get().loadItems(folderId);
    }
  },

  setCurrentFolder: async (folderId = null) => get().loadItems(folderId),
  setSelectedItem: (item) => set({ selectedItem: item }),

  // -------------------------------------------------------------------------
  // UI feedback (replaces web toasts; screens can render `notice`)
  // -------------------------------------------------------------------------
  notify: (type, message) => set({ notice: { type, message, id: Date.now() } }),
  clearNotice: () => set({ notice: null }),

  toggleTheme: () => set((state) => ({ theme: state.theme === 'light' ? 'dark' : 'light' })),
  setTheme: (theme) => set({ theme }),

  clearError: () => set({ error: null }),
}));

export default useStore;
