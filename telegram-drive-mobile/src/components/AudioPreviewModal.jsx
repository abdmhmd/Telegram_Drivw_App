import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Modal, Pressable, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Audio } from 'expo-av';
import { Ionicons } from '@expo/vector-icons';
import { fileUrl, getAuthHeader } from '../api';
import { downloadFile } from '../utils/download';

const AUDIO_EXTENSIONS = ['mp3', 'wav', 'm4a', 'ogg', 'aac'];

function audioExtension(item) {
  const fromName = String(item?.name || '').split('.').pop()?.toLowerCase();
  if (AUDIO_EXTENSIONS.includes(fromName)) return fromName;

  const mime = String(item?.mime_type || '').toLowerCase();
  if (mime.includes('mpeg')) return 'mp3';
  if (mime.includes('wav')) return 'wav';
  if (mime.includes('mp4') || mime.includes('m4a')) return 'm4a';
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('aac')) return 'aac';
  return '';
}

function friendlyAudioError(raw) {
  const message = String(raw || '').toLowerCase();
  if (message.includes('404') || message.includes('not found')) return 'This audio file was not found.';
  if (message.includes('network') || message.includes('timeout') || message.includes('failed to load')) {
    return 'Network error. Check your connection and try again.';
  }
  return 'This audio format could not be played on this device.';
}

function formatTime(milliseconds) {
  const totalSeconds = Math.max(0, Math.floor((milliseconds || 0) / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export default function AudioPreviewModal({ visible, item, onClose }) {
  const insets = useSafeAreaInsets();
  const soundRef = useRef(null);
  const [headers, setHeaders] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [positionMillis, setPositionMillis] = useState(0);
  const [durationMillis, setDurationMillis] = useState(0);
  const [barWidth, setBarWidth] = useState(0);
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [downloadMessage, setDownloadMessage] = useState('');

  const handleStatus = useCallback((status) => {
    if (!status?.isLoaded) {
      setLoading(false);
      setPlaying(false);
      if (status?.error) setError(friendlyAudioError(status.error));
      return;
    }
    setPlaying(Boolean(status.isPlaying));
    setPositionMillis(status.positionMillis || 0);
    setDurationMillis(status.durationMillis || 0);
    if (status.didJustFinish) setPlaying(false);
  }, []);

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
    let sound = null;

    setHeaders(null);
    setLoading(true);
    setError('');
    setPlaying(false);
    setPositionMillis(0);
    setDurationMillis(0);
    setDownloadMessage('');

    (async () => {
      const authHeaders = await getAuthHeader();
      if (!active) return;
      setHeaders(authHeaders);

      const extension = audioExtension(item);
      const source = {
        uri: `${fileUrl('preview', item.id)}?retry=${attempt}`,
        headers: authHeaders,
        ...(extension ? { overrideFileExtensionAndroid: extension } : {}),
      };

      try {
        const result = await Audio.Sound.createAsync(source, { shouldPlay: false }, handleStatus, true);
        sound = result.sound;
        if (!active) {
          await sound.unloadAsync();
          return;
        }
        soundRef.current = sound;
        sound.setOnPlaybackStatusUpdate(handleStatus);
        setLoading(false);
      } catch (err) {
        if (active) {
          setError(friendlyAudioError(err?.message));
          setLoading(false);
        }
      }
    })();

    return () => {
      active = false;
      if (soundRef.current === sound) soundRef.current = null;
      if (sound) sound.unloadAsync().catch(() => {});
    };
  }, [visible, item?.id, attempt, handleStatus]);

  const retry = () => {
    setError('');
    setLoading(true);
    setAttempt((value) => value + 1);
  };

  const togglePlay = async () => {
    const sound = soundRef.current;
    if (!sound || loading || error) return;
    try {
      const status = await sound.getStatusAsync();
      if (!status.isLoaded) throw new Error(status.error || 'Audio not loaded');
      if (status.isPlaying) {
        await sound.pauseAsync();
        return;
      }
      const atEnd =
        (status.durationMillis || 0) > 0 && (status.positionMillis || 0) >= status.durationMillis;
      if (status.didJustFinish || atEnd) await sound.setPositionAsync(0);
      await sound.playAsync();
    } catch (err) {
      setError(friendlyAudioError(err?.message));
      setLoading(false);
    }
  };

  const seekTo = async (event) => {
    const sound = soundRef.current;
    if (!sound || !durationMillis || !barWidth || loading || error) return;
    const ratio = Math.max(0, Math.min(1, event.nativeEvent.locationX / barWidth));
    try {
      await sound.setPositionAsync(Math.round(ratio * durationMillis));
    } catch (err) {
      setError(friendlyAudioError(err?.message));
    }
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

  const progress = durationMillis > 0 ? Math.min(100, (positionMillis / durationMillis) * 100) : 0;

  return (
    <Modal
      visible={visible && !!item}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <SafeAreaView className="flex-1" edges={['bottom']}>
        <Pressable
          className="flex-1 justify-end bg-black/70"
          onPress={onClose}
        >
          <Pressable
            className="bg-zinc-900 border-t border-zinc-800 rounded-t-3xl px-5 pt-4"
            style={{ paddingBottom: insets.bottom + 20 }}
            onPress={() => {}}
          >
            <View className="flex-row items-center">
              <View className="flex-1 mr-3">
                <Text className="text-white text-base font-semibold" numberOfLines={1}>
                  {item?.name}
                </Text>
                <Text className="text-zinc-500 text-xs mt-0.5" numberOfLines={1}>
                  {headers ? 'Audio preview' : 'Loading audio…'}
                </Text>
              </View>
              <Pressable
                onPress={handleDownload}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Download audio"
                className="w-10 h-10 rounded-full items-center justify-center active:bg-zinc-800"
              >
                {downloadBusy ? (
                  <ActivityIndicator size="small" color="#00FF66" />
                ) : (
                  <Ionicons name="cloud-download-outline" size={20} color="#a1a1aa" />
                )}
              </Pressable>
              <Pressable
                onPress={onClose}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Close preview"
                className="w-10 h-10 ml-1 rounded-full items-center justify-center active:bg-zinc-800"
              >
                <Ionicons name="close" size={22} color="#a1a1aa" />
              </Pressable>
            </View>

            <View className="items-center justify-center py-8 min-h-[190px]">
              {error ? (
                <View className="items-center px-4">
                  <View className="w-14 h-14 rounded-full bg-red-500/10 items-center justify-center mb-3">
                    <Ionicons name="alert-circle-outline" size={28} color="#f87171" />
                  </View>
                  <Text className="text-white text-base font-semibold text-center">Audio unavailable</Text>
                  <Text className="text-zinc-400 text-sm text-center mt-2">{error}</Text>
                  <Pressable
                    onPress={retry}
                    className="mt-4 bg-brand-500 rounded-xl px-5 py-2.5 active:bg-brand-600"
                  >
                    <Text className="text-zinc-950 font-semibold">Retry</Text>
                  </Pressable>
                </View>
              ) : loading ? (
                <View className="items-center">
                  <ActivityIndicator size="large" color="#00FF66" />
                  <Text className="text-zinc-400 text-xs mt-3">Loading audio…</Text>
                </View>
              ) : (
                <Pressable
                  onPress={togglePlay}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={playing ? 'Pause' : 'Play'}
                  className="w-20 h-20 rounded-full bg-brand-500 items-center justify-center active:bg-brand-600"
                >
                  <Ionicons name={playing ? 'pause' : 'play'} size={34} color="#09090b" />
                </Pressable>
              )}
            </View>

            {!error ? (
              <View>
                <Pressable
                  onPress={seekTo}
                  onLayout={(event) => setBarWidth(event.nativeEvent.layout.width)}
                  hitSlop={8}
                  className="h-6 justify-center"
                >
                  <View className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                    <View className="h-full bg-brand-500 rounded-full" style={{ width: `${progress}%` }} />
                  </View>
                </Pressable>
                <View className="flex-row justify-between mt-1">
                  <Text className="text-zinc-500 text-xs">{formatTime(positionMillis)}</Text>
                  <Text className="text-zinc-500 text-xs">
                    {durationMillis ? formatTime(durationMillis) : '--:--'}
                  </Text>
                </View>
              </View>
            ) : null}

            {downloadMessage ? (
              <Text className="text-zinc-500 text-xs text-center mt-3">{downloadMessage}</Text>
            ) : null}
          </Pressable>
        </Pressable>
      </SafeAreaView>
    </Modal>
  );
}
