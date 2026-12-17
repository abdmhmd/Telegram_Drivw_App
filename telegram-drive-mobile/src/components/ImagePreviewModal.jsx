import { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, Modal, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { fileUrl, getAuthHeader } from '../api';
import { downloadFile } from '../utils/download';

export default function ImagePreviewModal({ visible, item, onClose }) {
  const [headers, setHeaders] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [downloadMessage, setDownloadMessage] = useState('');

  useEffect(() => {
    if (!visible || !item) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose?.();
      return true;
    });
    return () => subscription.remove();
  }, [visible, item, onClose]);

  useEffect(() => {
    if (!visible || !item) return undefined;
    let active = true;
    setHeaders(null);
    setLoading(true);
    setFailed(false);
    setDownloadMessage('');

    (async () => {
      const authHeaders = await getAuthHeader();
      if (active) setHeaders(authHeaders);
    })();

    return () => {
      active = false;
    };
  }, [visible, item?.id, attempt]);

  const retry = () => {
    setFailed(false);
    setLoading(true);
    setAttempt((value) => value + 1);
  };

  const handleDownload = async () => {
    if (downloadBusy || !item) return;
    setDownloadBusy(true);
    setDownloadMessage('');
    try {
      await downloadFile(item);
      setDownloadMessage('Saved to app storage.');
    } catch (err) {
      setDownloadMessage(err?.message || 'Download failed. Please try again.');
    } finally {
      setDownloadBusy(false);
    }
  };

  const source =
    headers && item
      ? {
          uri: `${fileUrl('preview', item.id)}?retry=${attempt}`,
          headers,
          cacheKey: `preview-${item.id}-${attempt}`,
        }
      : undefined;

  return (
    <Modal visible={visible && !!item} transparent animationType="fade" onRequestClose={onClose}>
      <SafeAreaView className="flex-1 bg-black" edges={['top', 'bottom', 'left', 'right']}>
        <Pressable className="flex-1" onPress={onClose}>
          <View className="flex-row items-center px-4 py-3">
            <Text className="text-white text-base font-semibold flex-1" numberOfLines={1}>
              {item?.name}
            </Text>
            <Pressable
              onPress={(event) => {
                event.stopPropagation();
                handleDownload();
              }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Download image"
              className="w-10 h-10 rounded-full items-center justify-center active:bg-zinc-800"
            >
              {downloadBusy ? (
                <ActivityIndicator size="small" color="#00FF66" />
              ) : (
                <Ionicons name="cloud-download-outline" size={20} color="#a1a1aa" />
              )}
            </Pressable>
            <Pressable
              onPress={(event) => {
                event.stopPropagation();
                onClose?.();
              }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Close preview"
              className="w-10 h-10 ml-1 rounded-full items-center justify-center active:bg-zinc-800"
            >
              <Ionicons name="close" size={22} color="#a1a1aa" />
            </Pressable>
          </View>

          <View className="flex-1 items-center justify-center px-4">
            {failed ? (
              <View className="items-center px-6">
                <View className="w-16 h-16 rounded-full bg-red-500/10 items-center justify-center mb-4">
                  <Ionicons name="alert-circle-outline" size={32} color="#f87171" />
                </View>
                <Text className="text-white text-lg font-semibold">Could not load this image</Text>
                <Text className="text-zinc-400 text-sm text-center mt-2">
                  Check your connection or try again.
                </Text>
                <Pressable
                  onPress={(event) => {
                    event.stopPropagation();
                    retry();
                  }}
                  className="mt-5 bg-brand-500 rounded-xl px-5 py-2.5 active:bg-brand-600"
                >
                  <Text className="text-zinc-950 font-semibold">Retry</Text>
                </Pressable>
              </View>
            ) : (
              <Pressable
                className="w-full h-full items-center justify-center"
                onPress={(event) => event.stopPropagation()}
              >
                {source ? (
                  <Image
                    source={source}
                    style={{ width: '100%', height: '100%' }}
                    contentFit="contain"
                    cachePolicy="memory-disk"
                    transition={200}
                    onLoadStart={() => {
                      setLoading(true);
                      setFailed(false);
                    }}
                    onLoadEnd={() => setLoading(false)}
                    onError={() => {
                      setLoading(false);
                      setFailed(true);
                    }}
                  />
                ) : null}
                {loading ? (
                  <View className="absolute inset-0 items-center justify-center">
                    <ActivityIndicator size="large" color="#00FF66" />
                  </View>
                ) : null}
              </Pressable>
            )}
          </View>

          {downloadMessage ? (
            <View className="items-center pb-3">
              <Text className="text-zinc-400 text-xs">{downloadMessage}</Text>
            </View>
          ) : null}
        </Pressable>
      </SafeAreaView>
    </Modal>
  );
}
