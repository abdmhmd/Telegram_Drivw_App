import { useRef, useState } from 'react';
import { View, Text, Pressable, Modal, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { uploadFile } from '../utils/upload';
import useStore from '../store/useStore';
import { formatSize, formatSpeed, formatEta } from '../utils/format';

export default function UploadSheet({ visible, onClose, parentId = null }) {
  const insets = useSafeAreaInsets();
  const loadItems = useStore((state) => state.loadItems);
  const notify = useStore((state) => state.notify);
  const addOptimisticUpload = useStore((state) => state.addOptimisticUpload);
  const finishOptimisticUpload = useStore((state) => state.finishOptimisticUpload);

  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(null);
  const [speed, setSpeed] = useState(0);
  const [eta, setEta] = useState(null);
  const [error, setError] = useState('');

  const uploadRef = useRef(null);
  const sampleRef = useRef(null);
  const speedRef = useRef(0);

  const reset = () => {
    setFile(null);
    setUploading(false);
    setProgress(null);
    setSpeed(0);
    setEta(null);
    setError('');
    uploadRef.current = null;
    sampleRef.current = null;
    speedRef.current = 0;
  };

  const handleClose = () => {
    if (uploading) return;
    reset();
    onClose();
  };

  const pickFile = async () => {
    if (uploading) return;
    setError('');
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled) return;
      const asset = result.assets?.[0];
      if (!asset) return;
      setFile({
        uri: asset.uri,
        name: asset.name || 'file',
        type: asset.mimeType || 'application/octet-stream',
        size: asset.size,
      });
      setProgress(null);
      setSpeed(0);
      setEta(null);
    } catch {
      setError('Could not open the file picker. Please try again.');
    }
  };

  const handleProgress = (event, fallbackTotal) => {
    const now = Date.now();
    const prev = sampleRef.current;
    if (prev) {
      const dt = (now - prev.time) / 1000;
      if (dt >= 0.3) {
        const instant = (event.loaded - prev.loaded) / dt;
        if (instant >= 0) {
          speedRef.current = speedRef.current ? speedRef.current * 0.7 + instant * 0.3 : instant;
        }
        sampleRef.current = { time: now, loaded: event.loaded };
      }
    } else {
      sampleRef.current = { time: now, loaded: event.loaded };
    }

    const total = event.total || fallbackTotal || 0;
    const currentSpeed = speedRef.current;
    const percent = event.percent ?? (total ? Math.round((event.loaded / total) * 100) : 0);

    setProgress({ loaded: event.loaded, total, percent });
    setSpeed(currentSpeed);
    setEta(currentSpeed > 0 && total > event.loaded ? (total - event.loaded) / currentSpeed : null);
  };

  const startUpload = async () => {
    if (!file || uploading) return;
    setUploading(true);
    setError('');
    if (__DEV__) console.time('[perf] upload');
    const optimistic = addOptimisticUpload(file, parentId);
    setProgress({ loaded: 0, total: file.size || 0, percent: 0 });
    setSpeed(0);
    setEta(null);
    sampleRef.current = null;
    speedRef.current = 0;

    const handle = uploadFile(file, parentId, (event) => handleProgress(event, file.size));
    uploadRef.current = handle;

    try {
      const data = await handle.promise;
      finishOptimisticUpload(optimistic.tempId, data.item, parentId);
      if (__DEV__) console.timeEnd('[perf] upload');
      loadItems(parentId, { force: true });
      notify('success', `${file.name} uploaded`);
      reset();
      onClose();
    } catch (err) {
      optimistic.revert();
      if (__DEV__) console.timeEnd('[perf] upload');
      setUploading(false);
      uploadRef.current = null;
      if (err?.name === 'AbortError') {
        setError('Upload cancelled.');
      } else {
        const message = err?.data?.error || err?.message || 'Upload failed. Please try again.';
        setError(message);
        notify('error', `Upload failed: ${message}`);
      }
    }
  };

  const cancelUpload = () => {
    uploadRef.current?.abort?.();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose}>
      <Pressable className="flex-1 bg-black/60 justify-end" onPress={handleClose}>
        <Pressable
          className="bg-zinc-900 border-t border-zinc-800 rounded-t-3xl px-5 pt-4"
          style={{ paddingBottom: insets.bottom + 20 }}
          onPress={() => {}}
        >
          <View className="items-center mb-2">
            <View className="w-10 h-1 rounded-full bg-zinc-700" />
          </View>

          <View className="flex-row items-center justify-between mb-1">
            <Text className="text-white text-lg font-semibold">Upload file</Text>
            <Pressable
              onPress={handleClose}
              disabled={uploading}
              hitSlop={8}
              accessibilityLabel="Close upload sheet"
            >
              <Ionicons name="close" size={22} color={uploading ? '#3f3f46' : '#a1a1aa'} />
            </Pressable>
          </View>

          {file ? (
            <View className="flex-row items-center bg-zinc-800/60 border border-zinc-700 rounded-xl p-3 mt-3">
              <View className="w-10 h-10 rounded-lg bg-brand-500/10 items-center justify-center">
                <Ionicons name="document" size={20} color="#00FF66" />
              </View>
              <View className="flex-1 mx-3">
                <Text className="text-white text-sm" numberOfLines={1}>
                  {file.name}
                </Text>
                <Text className="text-zinc-500 text-xs">{formatSize(file.size)}</Text>
              </View>
              {!uploading ? (
                <Pressable onPress={pickFile} hitSlop={8}>
                  <Text className="text-brand-500 text-sm font-medium">Change</Text>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <Pressable
              onPress={pickFile}
              className="mt-3 border border-dashed border-zinc-700 rounded-xl py-8 items-center active:bg-zinc-800/40"
            >
              <Ionicons name="cloud-upload-outline" size={32} color="#71717a" />
              <Text className="text-zinc-300 text-sm mt-2">Choose a file</Text>
              <Text className="text-zinc-500 text-xs mt-0.5">Any file type from your device</Text>
            </Pressable>
          )}

          {progress ? (
            <View className="mt-5">
              <View className="flex-row justify-between mb-1.5">
                <Text className="text-zinc-400 text-xs">{progress.percent}%</Text>
                <Text className="text-zinc-400 text-xs">
                  {formatSize(progress.loaded)} / {formatSize(progress.total)}
                </Text>
              </View>
              <View className="h-2 bg-zinc-800 rounded-full overflow-hidden">
                <View
                  className="h-2 bg-brand-500 rounded-full"
                  style={{ width: `${Math.max(0, Math.min(100, progress.percent))}%` }}
                />
              </View>
              <View className="flex-row justify-between mt-1.5">
                <Text className="text-zinc-500 text-xs">{uploading ? formatSpeed(speed) : ''}</Text>
                <Text className="text-zinc-500 text-xs">
                  {uploading && eta != null ? `ETA ${formatEta(eta)}` : ''}
                </Text>
              </View>
            </View>
          ) : null}

          {error ? <Text className="text-red-400 text-sm mt-3">{error}</Text> : null}

          {uploading ? (
            <Pressable
              onPress={cancelUpload}
              className="mt-5 rounded-xl py-3.5 items-center flex-row justify-center bg-red-500/15 border border-red-500/30 active:bg-red-500/25"
            >
              <Ionicons name="close-circle" size={18} color="#f87171" />
              <Text className="text-red-300 font-semibold ml-2">Cancel upload</Text>
            </Pressable>
          ) : (
            <Pressable
              onPress={startUpload}
              disabled={!file}
              className={`mt-5 rounded-xl py-3.5 items-center flex-row justify-center ${file ? 'bg-brand-500 active:bg-brand-600' : 'bg-zinc-800'}`}
            >
              <Ionicons name="cloud-upload" size={18} color={file ? '#09090b' : '#71717a'} />
              <Text className={`font-semibold ml-2 ${file ? 'text-zinc-950' : 'text-zinc-500'}`}>Upload</Text>
            </Pressable>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}
