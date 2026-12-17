import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  FlatList,
  RefreshControl,
  Modal,
  TextInput,
  ActivityIndicator,
  BackHandler,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { authApi, filesApi } from '../api';
import useStore from '../store/useStore';
import AppModal from '../components/AppModal';
import ConfirmModal from '../components/ConfirmModal';
import ImagePreviewModal from '../components/ImagePreviewModal';
import AudioPreviewModal from '../components/AudioPreviewModal';
import UploadSheet from './UploadSheet';
import { downloadFile } from '../utils/download';
import { formatSize, maskPhone } from '../utils/format';

function fileIconName(mimeType, name) {
  const mime = mimeType || '';
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'videocam';
  if (mime.startsWith('audio/')) return 'musical-notes';
  if (mime.includes('pdf') || (name || '').toLowerCase().endsWith('.pdf')) return 'document-text';
  return 'document';
}

function fileExtension(name) {
  return String(name || '').split('.').pop()?.toLowerCase();
}

function isImagePreviewable(item) {
  const mime = String(item?.mime_type || '').toLowerCase();
  return mime.startsWith('image/') || ['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(fileExtension(item?.name));
}

function isAudioPreviewable(item) {
  const mime = String(item?.mime_type || '').toLowerCase();
  return (
    mime.startsWith('audio/') || ['mp3', 'wav', 'm4a', 'ogg', 'aac'].includes(fileExtension(item?.name))
  );
}

function isDeferredPreview(item) {
  const mime = String(item?.mime_type || '').toLowerCase();
  return (
    mime === 'application/pdf' ||
    mime.startsWith('text/') ||
    ['pdf', 'txt', 'md', 'csv', 'json', 'log'].includes(fileExtension(item?.name))
  );
}

function FileRow({ item, onPress, onDownload, onDelete, isDownloading }) {
  return (
    <Pressable
      onPress={!item.is_uploading ? onPress : undefined}
      className={`flex-row items-center px-4 py-3 ${!item.is_uploading ? 'active:bg-zinc-900' : ''}`}
    >
      <View
        className={`w-10 h-10 rounded-xl items-center justify-center ${item.is_folder ? 'bg-amber-500/15' : 'bg-brand-500/10'}`}
      >
        <Ionicons
          name={item.is_folder ? 'folder' : fileIconName(item.mime_type, item.name)}
          size={22}
          color={item.is_folder ? '#f59e0b' : '#00FF66'}
        />
      </View>
      <View className="flex-1 mx-3">
        <Text className="text-white text-base" numberOfLines={1}>
          {item.name}
        </Text>
        <Text className="text-zinc-500 text-xs mt-0.5" numberOfLines={1}>
          {item.is_uploading ? 'Uploading…' : item.is_folder ? 'Folder' : item.mime_type || 'File'}
        </Text>
      </View>
      {!item.is_folder && !item.is_uploading ? (
        <Text className="text-zinc-400 text-xs mr-1">{formatSize(item.size)}</Text>
      ) : null}
      <View className="flex-row items-center ml-2">
        {item.is_uploading ? (
          <View className="w-10 h-10 mr-3 items-center justify-center">
            <ActivityIndicator size="small" color="#00FF66" />
          </View>
        ) : (
          <>
            {!item.is_folder ? (
              isDownloading ? (
                <View className="w-10 h-10 mr-3 items-center justify-center">
                  <ActivityIndicator size="small" color="#00FF66" />
                </View>
              ) : (
                <Pressable
                  onPress={(event) => {
                    event.stopPropagation();
                    onDownload?.();
                  }}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Download ${item.name}`}
                  className="w-10 h-10 mr-3 rounded-full items-center justify-center active:bg-zinc-800"
                >
                  {({ pressed }) => (
                    <Ionicons
                      name="cloud-download-outline"
                      size={20}
                      color={pressed ? '#ffffff' : '#a1a1aa'}
                    />
                  )}
                </Pressable>
              )
            ) : null}
            <Pressable
              onPress={(event) => {
                event.stopPropagation();
                onDelete?.();
              }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`Delete ${item.name}`}
              className="w-10 h-10 rounded-full items-center justify-center active:bg-zinc-800"
            >
              {({ pressed }) => (
                <Ionicons name="trash-outline" size={20} color={pressed ? '#ffffff' : '#a1a1aa'} />
              )}
            </Pressable>
          </>
        )}
      </View>
      {item.is_folder ? (
        <View className="w-5 ml-1 items-end">
          <Ionicons name="chevron-forward" size={16} color="#3f3f46" />
        </View>
      ) : null}
    </Pressable>
  );
}

function EmptyState({ onUpload }) {
  return (
    <View className="items-center justify-center px-8 py-20">
      <View className="w-20 h-20 rounded-full bg-zinc-900 items-center justify-center mb-4">
        <Ionicons name="cloud-upload-outline" size={36} color="#3f3f46" />
      </View>
      <Text className="text-white text-lg font-semibold">No files yet</Text>
      <Text className="text-zinc-500 text-sm text-center mt-1">Upload your first file to get started.</Text>
      <Pressable onPress={onUpload} className="mt-5 bg-brand-500 rounded-xl px-5 py-3 flex-row items-center active:bg-brand-600">
        <Ionicons name="cloud-upload" size={18} color="#09090b" />
        <Text className="text-zinc-950 font-semibold ml-2">Upload a file</Text>
      </Pressable>
    </View>
  );
}

export default function DashboardScreen() {
  const insets = useSafeAreaInsets();
  const items = useStore((state) => state.items);
  const phone = useStore((state) => state.phone);
  const currentFolder = useStore((state) => state.currentFolder);
  const breadcrumbs = useStore((state) => state.breadcrumbs);
  const stats = useStore((state) => state.stats);
  const isLoading = useStore((state) => state.isLoading);
  const error = useStore((state) => state.error);
  const notice = useStore((state) => state.notice);
  const notify = useStore((state) => state.notify);
  const clearError = useStore((state) => state.clearError);
  const clearNotice = useStore((state) => state.clearNotice);
  const loadItems = useStore((state) => state.loadItems);
  const navigateToFolder = useStore((state) => state.navigateToFolder);
  const createFolder = useStore((state) => state.createFolder);
  const removeItemOptimistically = useStore((state) => state.removeItemOptimistically);
  const commitOptimisticChange = useStore((state) => state.commitOptimisticChange);
  const clearAuth = useStore((state) => state.clearAuth);

  const [uploadVisible, setUploadVisible] = useState(false);
  const [newFolderVisible, setNewFolderVisible] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [downloadingId, setDownloadingId] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [logoutVisible, setLogoutVisible] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [imagePreview, setImagePreview] = useState(null);
  const [audioPreview, setAudioPreview] = useState(null);

  useEffect(() => {
    loadItems(null);
  }, [loadItems]);

  useEffect(() => {
    if (notice) {
      const timer = setTimeout(() => clearNotice(), 3500);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [notice, clearNotice]);

  const sortedItems = useMemo(() => {
    return [...items].sort((a, b) => {
      if (a.is_folder !== b.is_folder) return a.is_folder ? -1 : 1;
      return String(a.name).localeCompare(String(b.name));
    });
  }, [items]);

  const currentName = breadcrumbs[breadcrumbs.length - 1]?.name;

  const goBack = useCallback(() => {
    if (breadcrumbs.length <= 1) {
      navigateToFolder(null);
      return;
    }
    const parent = breadcrumbs[breadcrumbs.length - 2];
    navigateToFolder(parent?.id === 'root' ? null : parent?.id);
  }, [breadcrumbs, navigateToFolder]);

  useEffect(() => {
    const onBackPress = () => {
      if (!currentFolder) return false;
      goBack();
      return true;
    };

    const subscription = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => subscription.remove();
  }, [currentFolder, goBack]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadItems(currentFolder, { force: true });
    setRefreshing(false);
  };

  const handleItemPress = (item) => {
    if (!item || item.is_uploading) return;
    if (item.is_folder) {
      navigateToFolder(item.id);
      return;
    }
    if (isImagePreviewable(item)) {
      setImagePreview(item);
      return;
    }
    if (isAudioPreviewable(item)) {
      setAudioPreview(item);
      return;
    }
    if (isDeferredPreview(item)) {
      notify('info', 'Preview not supported yet');
      return;
    }
    handleDownload(item);
  };

  const handleDownload = async (item) => {
    if (downloadingId) return;

    setDownloadingId(item.id);
    try {
      await downloadFile(item);
      setFeedback({
        type: 'success',
        title: 'Download complete',
        message: `${item.name}\nSaved to app storage.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        title: 'Download failed',
        message: err?.message || 'Please try again.',
      });
    } finally {
      setDownloadingId(null);
    }
  };

  const openDelete = (item) => setDeleteTarget(item);

  const closeDelete = () => {
    if (!deleting) setDeleteTarget(null);
  };

  const handleDelete = async () => {
    if (!deleteTarget || deleting) return;
    const target = deleteTarget;
    setDeleting(true);
    if (__DEV__) console.time('[perf] delete');
    let revert = null;
    try {
      revert = removeItemOptimistically(target.id);
      await filesApi.delete(target.id);
      commitOptimisticChange(currentFolder);
      const label = target.is_folder ? 'Folder' : 'File';
      setDeleteTarget(null);
      setFeedback({
        type: 'success',
        title: `${label} deleted`,
        message: `"${target.name}" was deleted successfully.`,
      });
    } catch (err) {
      revert?.();
      const status = err?.response?.status;
      let message =
        err?.response?.data?.error || err?.message || 'Something went wrong. Please try again.';
      if (status === 403) message = 'You do not have permission to delete this item.';
      else if (status === 404) message = 'This item no longer exists.';
      else if (!err?.response) message = 'Network error. Please check your connection.';

      setDeleteTarget(null);
      setFeedback({ type: 'error', title: 'Delete failed', message });
    } finally {
      if (__DEV__) console.timeEnd('[perf] delete');
      setDeleting(false);
    }
  };

  const openNewFolder = () => {
    setFolderName('');
    setNewFolderVisible(true);
  };

  const closeNewFolder = () => {
    if (!creatingFolder) setNewFolderVisible(false);
  };

  const handleCreateFolder = async () => {
    const name = folderName.trim();
    if (!name) return;
    setCreatingFolder(true);
    await createFolder(name, currentFolder);
    setCreatingFolder(false);
    setNewFolderVisible(false);
    setFolderName('');
  };

  const handleLogout = () => setLogoutVisible(true);

  const closeLogout = () => {
    if (!loggingOut) setLogoutVisible(false);
  };

  const confirmLogout = async () => {
    setLoggingOut(true);
    try {
      await authApi.logout();
      await clearAuth();
    } catch (err) {
      if (err.response?.status === 401) {
        await clearAuth();
      } else {
        setFeedback({
          type: 'error',
          title: 'Logout failed',
          message: 'Please try again.',
        });
      }
    } finally {
      setLoggingOut(false);
      setLogoutVisible(false);
    }
  };

  const banner = notice || (error ? { type: 'error', message: error } : null);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#09090b' }} edges={['top', 'left', 'right']}>
      <View className="flex-1">
        <View className="flex-row items-center justify-between px-4 py-3 border-b border-zinc-800">
          <View className="flex-row items-center flex-1">
            {currentFolder ? (
              <Pressable
                onPress={goBack}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Go back"
                className="w-10 h-10 mr-1 rounded-full items-center justify-center active:bg-zinc-800"
              >
                <Ionicons name="chevron-back" size={24} color="#a1a1aa" />
              </Pressable>
            ) : null}
            <View className="w-9 h-9 rounded-xl bg-brand-500 items-center justify-center">
              <Ionicons name="cloud" size={20} color="#09090b" />
            </View>
            <View className="ml-2.5 flex-1">
              <Text className="text-white text-base font-bold">Telegram Drive</Text>
              <Text className="text-zinc-500 text-xs" numberOfLines={1}>
                {maskPhone(phone) || 'Connected'}
              </Text>
            </View>
          </View>
          <Pressable
            onPress={openNewFolder}
            hitSlop={8}
            className="w-10 h-10 rounded-full items-center justify-center active:bg-zinc-800"
            accessibilityLabel="New folder"
          >
            <Ionicons name="folder-open-outline" size={22} color="#a1a1aa" />
          </Pressable>
          <Pressable
            onPress={handleLogout}
            hitSlop={8}
            className="w-10 h-10 rounded-full items-center justify-center active:bg-zinc-800"
            accessibilityLabel="Log out"
          >
            <Ionicons name="log-out-outline" size={22} color="#a1a1aa" />
          </Pressable>
        </View>

        <View className="px-4 pt-2 pb-1">
          <Text className="text-zinc-500 text-xs">
            {stats?.folders ?? 0} folders · {stats?.files ?? 0} files · {formatSize(stats?.usedSpace ?? 0)} used
          </Text>
        </View>

        {banner ? (
          <View
            className={`mx-4 mt-2 rounded-xl px-4 py-2.5 flex-row items-center border ${
              banner.type === 'error'
                ? 'bg-red-500/10 border-red-500/30'
                : 'bg-brand-500/10 border-brand-500/30'
            }`}
          >
            <Ionicons
              name={banner.type === 'error' ? 'alert-circle' : 'checkmark-circle'}
              size={18}
              color={banner.type === 'error' ? '#f87171' : '#00FF66'}
            />
            <Text
              className={`text-sm ml-2 flex-1 ${banner.type === 'error' ? 'text-red-300' : 'text-brand-400'}`}
              numberOfLines={2}
            >
              {banner.message}
            </Text>
            <Pressable
              onPress={() => {
                clearNotice();
                clearError();
              }}
              hitSlop={8}
            >
              <Ionicons name="close" size={18} color={banner.type === 'error' ? '#f87171' : '#00FF66'} />
            </Pressable>
          </View>
        ) : null}

        {currentFolder ? (
          <Pressable
            onPress={goBack}
            className="flex-row items-center px-4 py-2.5 bg-zinc-900/60 border-y border-zinc-800 active:bg-zinc-900"
          >
            <Ionicons name="chevron-back" size={18} color="#00FF66" />
            <Text className="text-zinc-300 text-sm ml-1 flex-1" numberOfLines={1}>
              {currentName || 'Folder'}
            </Text>
          </Pressable>
        ) : null}

        {isLoading && items.length === 0 ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator size="large" color="#00FF66" />
          </View>
        ) : (
          <FlatList
            className="flex-1"
            data={sortedItems}
            keyExtractor={(item) => String(item.id)}
            renderItem={({ item }) => (
              <FileRow
                item={item}
                isDownloading={downloadingId === item.id}
                onPress={() => handleItemPress(item)}
                onDownload={() => handleDownload(item)}
                onDelete={() => openDelete(item)}
              />
            )}
            ItemSeparatorComponent={() => <View className="h-px bg-zinc-800 ml-16" />}
            contentContainerStyle={{ paddingBottom: insets.bottom + 110, flexGrow: 1 }}
            ListEmptyComponent={<EmptyState onUpload={() => setUploadVisible(true)} />}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor="#00FF66"
                colors={['#00FF66']}
                progressBackgroundColor="#18181b"
              />
            }
          />
        )}

        <Pressable
          onPress={() => setUploadVisible(true)}
          className="absolute w-14 h-14 rounded-full bg-brand-500 items-center justify-center active:bg-brand-600"
          style={{
            right: 20,
            bottom: insets.bottom + 24,
            elevation: 8,
            shadowColor: '#000',
            shadowOpacity: 0.45,
            shadowRadius: 10,
            shadowOffset: { width: 0, height: 5 },
          }}
          accessibilityLabel="Upload file"
        >
          <Ionicons name="cloud-upload" size={26} color="#09090b" />
        </Pressable>
      </View>

      <UploadSheet visible={uploadVisible} onClose={() => setUploadVisible(false)} parentId={currentFolder} />

      <ImagePreviewModal
        visible={!!imagePreview}
        item={imagePreview}
        onClose={() => setImagePreview(null)}
      />

      <AudioPreviewModal
        visible={!!audioPreview}
        item={audioPreview}
        onClose={() => setAudioPreview(null)}
      />

      <ConfirmModal
        visible={!!deleteTarget}
        title="Delete item"
        message={`Are you sure you want to delete '${deleteTarget?.name ?? ''}'? This action cannot be undone.`}
        confirmLabel="Delete"
        loadingLabel="Deleting…"
        onConfirm={handleDelete}
        onCancel={closeDelete}
        loading={deleting}
      />

      <ConfirmModal
        visible={logoutVisible}
        title="Log out"
        message="Are you sure you want to log out?"
        confirmLabel="Log out"
        loadingLabel="Logging out…"
        onConfirm={confirmLogout}
        onCancel={closeLogout}
        destructive={false}
        loading={loggingOut}
      />

      <AppModal
        visible={!!feedback}
        title={feedback?.title}
        message={feedback?.message}
        icon={feedback?.type === 'error' ? 'alert-circle' : 'checkmark-circle'}
        iconColor={feedback?.type === 'error' ? '#f87171' : '#00FF66'}
        onClose={() => setFeedback(null)}
        actions={[
          {
            label: 'OK',
            variant: feedback?.type === 'error' ? 'danger' : 'primary',
            onPress: () => setFeedback(null),
          },
        ]}
      />

      <Modal visible={newFolderVisible} transparent animationType="fade" onRequestClose={closeNewFolder}>
        <Pressable className="flex-1 bg-black/60 items-center justify-center px-6" onPress={closeNewFolder}>
          <Pressable className="w-full bg-zinc-900 border border-zinc-800 rounded-2xl p-5" onPress={() => {}}>
            <Text className="text-white text-lg font-semibold mb-4">New folder</Text>
            <TextInput
              className="bg-zinc-800 border border-zinc-700 text-white rounded-xl px-4 py-3 text-base"
              placeholder="Folder name"
              placeholderTextColor="#71717a"
              value={folderName}
              onChangeText={setFolderName}
              autoFocus
              editable={!creatingFolder}
              returnKeyType="done"
              onSubmitEditing={handleCreateFolder}
            />
            <View className="flex-row justify-end items-center mt-5">
              <Pressable onPress={closeNewFolder} disabled={creatingFolder} className="px-4 py-2.5 mr-2">
                <Text className="text-zinc-400 font-medium">Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleCreateFolder}
                disabled={!folderName.trim() || creatingFolder}
                className={`rounded-lg px-4 py-2.5 flex-row items-center ${
                  folderName.trim() && !creatingFolder ? 'bg-brand-500 active:bg-brand-600' : 'bg-zinc-800'
                }`}
              >
                {creatingFolder ? <ActivityIndicator size="small" color="#09090b" /> : null}
                <Text
                  className={`font-semibold ${
                    folderName.trim() && !creatingFolder ? 'text-zinc-950' : 'text-zinc-500'
                  } ${creatingFolder ? 'ml-2' : ''}`}
                >
                  {creatingFolder ? 'Creating…' : 'Create'}
                </Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}
