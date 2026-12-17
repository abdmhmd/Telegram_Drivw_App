import { create } from 'zustand';
import { Appearance } from 'react-native';
import { filesApi, onAuthExpired, resetAuthExpired } from '../api';
import {
  getAuth,
  saveAuth,
  clearAuth as clearStoredAuth,
} from '../utils/secureStore';
import { uploadFile } from '../utils/upload';

const FOLDER_CACHE_TTL = 60 * 1000;
const folderCache = new Map();

function folderKey(parentId) {
  return parentId ?? 'root';
}

function cacheGet(parentId) {
  const entry = folderCache.get(folderKey(parentId));
  if (!entry) return null;
  if (Date.now() - entry.time > FOLDER_CACHE_TTL) {
    folderCache.delete(folderKey(parentId));
    return null;
  }
  return entry.data;
}

function cacheSet(parentId, data) {
  folderCache.set(folderKey(parentId), { time: Date.now(), data });
}

function cacheInvalidate(parentId) {
  folderCache.delete(folderKey(parentId));
}

function cacheClear() {
  folderCache.clear();
}

function patchCachedItems(parentId, updater) {
  const entry = folderCache.get(folderKey(parentId));
  if (!entry) return;
  folderCache.set(folderKey(parentId), {
    ...entry,
    data: { ...entry.data, items: updater(entry.data.items) },
  });
}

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
    cacheClear();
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
    cacheClear();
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
  loadItems: async (parentId = null, options = {}) => {
    const { force = false } = options;
    const label = `[perf] loadItems:${folderKey(parentId)}:${Date.now()}`;
    if (__DEV__) console.time(label);
    set({ isLoading: true, error: null });

    const cached = force ? null : cacheGet(parentId);
    if (cached) {
      if (__DEV__) console.timeEnd(label);
      set({
        items: cached.items,
        currentFolder: parentId,
        breadcrumbs: cached.breadcrumbs,
        stats: cached.stats,
        isLoading: false,
      });
      return;
    }

    try {
      const res = await filesApi.list(parentId);
      const data = {
        items: res.data.items,
        breadcrumbs: res.data.breadcrumbs || [{ id: 'root', name: 'Root' }],
        stats: res.data.stats,
      };
      cacheSet(parentId, data);
      set({ ...data, currentFolder: parentId, isLoading: false });
      if (__DEV__) console.timeEnd(label);
    } catch (err) {
      const msg = messageFromError(err, 'Failed to load files');
      if (__DEV__) console.timeEnd(label);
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
    cacheInvalidate(parentId);
    await get().loadItems(parentId, { force: true });
    return results;
  },

  deleteItem: async (itemId) => {
    const parentId = get().currentFolder;
    try {
      await filesApi.delete(itemId);
      cacheInvalidate(parentId);
      get().notify('success', 'File deleted');
      await get().loadItems(parentId, { force: true });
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
      cacheInvalidate(get().currentFolder);
      get().notify('success', 'Renamed successfully');
      await get().loadItems(get().currentFolder, { force: true });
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
      cacheInvalidate(get().currentFolder);
      cacheInvalidate(parentId);
      get().notify('success', 'Moved successfully');
      await get().loadItems(get().currentFolder, { force: true });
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
      cacheInvalidate(parentId);
      get().notify('success', 'Folder created');
      await get().loadItems(parentId, { force: true });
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
  removeItemOptimistically: (itemId) => {
    const parentId = get().currentFolder;
    const previousItems = get().items;
    const previousCached = cacheGet(parentId);
    set({ items: previousItems.filter((item) => String(item.id) !== String(itemId)) });
    patchCachedItems(parentId, (items) =>
      items.filter((item) => String(item.id) !== String(itemId))
    );
    return () => {
      set({ items: previousItems });
      if (previousCached) cacheSet(parentId, previousCached);
    };
  },

  commitOptimisticChange: (parentId = get().currentFolder) => {
    const { items, breadcrumbs, stats } = get();
    cacheSet(parentId, { items, breadcrumbs, stats });
  },

  addOptimisticUpload: (file, parentId = get().currentFolder) => {
    const previousItems = get().items;
    const previousCached = cacheGet(parentId);
    const tempId = `uploading-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const placeholder = {
      id: tempId,
      name: file.name,
      mime_type: file.type,
      size: file.size,
      is_folder: false,
      is_uploading: true,
    };
    set({ items: [placeholder, ...previousItems] });
    patchCachedItems(parentId, (items) => [placeholder, ...items]);
    return {
      tempId,
      revert: () => {
        set({ items: previousItems });
        if (previousCached) cacheSet(parentId, previousCached);
        else cacheInvalidate(parentId);
      },
    };
  },

  finishOptimisticUpload: (tempId, item, parentId = get().currentFolder) => {
    set((state) => ({
      items: state.items.map((entry) => (entry.id === tempId ? item : entry)),
    }));
    patchCachedItems(parentId, (items) =>
      items.map((entry) => (entry.id === tempId ? item : entry))
    );
  },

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
