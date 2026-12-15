import { useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { authApi } from '../api';
import useStore from '../store/useStore';
import { maskPhone } from '../utils/format';

const STEPS = ['Phone', 'Code', '2FA', 'QR'];

function PrimaryButton({ label, onPress, loading = false, disabled = false, variant = 'primary' }) {
  const isSecondary = variant === 'secondary';
  const base = isSecondary ? 'bg-zinc-800 border border-zinc-700' : 'bg-brand-500';
  const stateStyles = loading || disabled ? 'opacity-60' : 'active:opacity-80';
  return (
    <Pressable
      onPress={onPress}
      disabled={loading || disabled}
      className={`mt-4 rounded-xl py-3.5 px-4 flex-row items-center justify-center ${base} ${stateStyles}`}
    >
      {loading ? <ActivityIndicator color={isSecondary ? '#00FF66' : '#09090b'} /> : null}
      <Text
        className={`font-semibold text-base ${isSecondary ? 'text-brand-500' : 'text-zinc-950'} ${loading ? 'ml-2' : ''}`}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export default function SetupScreen({ navigation }) {
  const setAuth = useStore((state) => state.setAuth);
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({ api_id: '', api_hash: '', phone: '', code: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [qrLoading, setQrLoading] = useState(false);
  const [error, setError] = useState('');
  const [qrSessionKey, setQrSessionKey] = useState('');
  const [qrToken, setQrToken] = useState('');
  const [qrStatus, setQrStatus] = useState('');

  const setField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (error) setError('');
  };

  useEffect(() => {
    if (!qrSessionKey) return undefined;
    let cancelled = false;
    let timer;

    const poll = async () => {
      try {
        const res = await authApi.qrStatus(qrSessionKey);
        if (cancelled) return;
        const data = res.data;

        if (data.status === 'authorized') {
          await setAuth(data.token, data.phone);
          return;
        }
        if (data.status === 'error') {
          setError(data.error || 'QR login failed. Please try again.');
          setQrStatus('error');
          return;
        }
        if (data.status === 'expired' || data.status === 'not_found') {
          setError('QR code expired. Please generate a new one.');
          setQrStatus('expired');
          return;
        }
        if (data.token) {
          setQrToken((prev) => (data.token !== prev ? data.token : prev));
        }
        setQrStatus('pending');
      } catch {
        // Ignore transient polling failures and retry.
      }
      if (!cancelled) timer = setTimeout(poll, 2000);
    };

    poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [qrSessionKey, setAuth]);

  const handleBack = () => {
    setError('');
    if (step === 0) {
      navigation.goBack();
    } else if (step === 3) {
      setQrSessionKey('');
      setQrToken('');
      setQrStatus('');
      setStep(0);
    } else {
      setStep((current) => Math.max(0, current - 1));
    }
  };

  const handleSendCode = async () => {
    if (!form.api_id.trim() || !form.api_hash.trim() || !form.phone.trim()) {
      setError('Enter your API ID, API Hash and phone number.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await authApi.sendCode({
        api_id: form.api_id.trim(),
        api_hash: form.api_hash.trim(),
        phone: form.phone.trim(),
      });
      setStep(1);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to send code. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyCode = async () => {
    if (!form.code.trim()) {
      setError('Enter the verification code.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await authApi.verifyCode({ phone: form.phone.trim(), code: form.code.trim() });
      if (res.data.needPassword) {
        setStep(2);
        return;
      }
      await setAuth(res.data.token, res.data.phone);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to verify code. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handle2FA = async () => {
    if (!form.password) {
      setError('Enter your 2FA password.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await authApi.verify2FA({ phone: form.phone.trim(), password: form.password });
      await setAuth(res.data.token, res.data.phone);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to verify 2FA password. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleStartQr = async () => {
    if (!form.api_id.trim() || !form.api_hash.trim()) {
      setError('Enter your API ID and API Hash first.');
      return;
    }
    setQrLoading(true);
    setError('');
    setQrSessionKey('');
    setQrToken('');
    setQrStatus('');
    try {
      const res = await authApi.qrStart({
        api_id: form.api_id.trim(),
        api_hash: form.api_hash.trim(),
      });
      setQrSessionKey(res.data.sessionKey);
      setQrToken(res.data.token || '');
      setQrStatus('pending');
      setStep(3);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to start QR login. Please try again.');
    } finally {
      setQrLoading(false);
    }
  };

  const qrImageUrl = qrToken
    ? `https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=8&data=${encodeURIComponent(`tg://login?token=${qrToken}`)}`
    : null;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#09090b' }} edges={['top', 'bottom']}>
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View className="flex-row items-center px-4 py-2">
          <Pressable
            onPress={handleBack}
            hitSlop={10}
            className="w-10 h-10 items-center justify-center rounded-full active:bg-zinc-800"
            accessibilityLabel="Go back"
          >
            <Ionicons name="chevron-back" size={24} color="#a1a1aa" />
          </Pressable>
          <Text className="text-white text-base font-semibold ml-1">Connect account</Text>
        </View>

        <ScrollView
          className="flex-1"
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32 }}
          keyboardShouldPersistTaps="handled"
        >
          <View className="flex-row items-center justify-between mb-5 mt-2">
            {STEPS.map((label, index) => {
              const active = index === step;
              const done = index < step;
              return (
                <View key={label} className="flex-1 items-center">
                  <View
                    className={`w-8 h-8 rounded-full items-center justify-center ${active ? 'bg-brand-500' : done ? 'bg-brand-500/20' : 'bg-zinc-800'}`}
                  >
                    {done ? (
                      <Ionicons name="checkmark" size={16} color="#00FF66" />
                    ) : (
                      <Text className={`text-sm font-bold ${active ? 'text-zinc-950' : 'text-zinc-400'}`}>
                        {index + 1}
                      </Text>
                    )}
                  </View>
                  <Text className={`text-xs mt-1 ${active ? 'text-brand-500' : 'text-zinc-500'}`}>{label}</Text>
                </View>
              );
            })}
          </View>

          <View className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5">
            {step === 0 ? (
              <>
                <Text className="text-white text-lg font-semibold">Connect your account</Text>
                <Text className="text-zinc-400 text-sm mt-1 mb-4">
                  Use credentials from my.telegram.org to link your Telegram account.
                </Text>

                <Text className="text-zinc-400 text-sm mb-1.5">API ID</Text>
                <TextInput
                  className="bg-zinc-800 border border-zinc-700 text-white rounded-xl px-4 py-3 text-base mb-4"
                  placeholder="From my.telegram.org"
                  placeholderTextColor="#71717a"
                  keyboardType="number-pad"
                  autoCapitalize="none"
                  value={form.api_id}
                  onChangeText={(value) => setField('api_id', value)}
                  editable={!loading && !qrLoading}
                />

                <Text className="text-zinc-400 text-sm mb-1.5">API Hash</Text>
                <TextInput
                  className="bg-zinc-800 border border-zinc-700 text-white rounded-xl px-4 py-3 text-base mb-4"
                  placeholder="From my.telegram.org"
                  placeholderTextColor="#71717a"
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={form.api_hash}
                  onChangeText={(value) => setField('api_hash', value)}
                  editable={!loading && !qrLoading}
                />

                <Text className="text-zinc-400 text-sm mb-1.5">Phone number</Text>
                <TextInput
                  className="bg-zinc-800 border border-zinc-700 text-white rounded-xl px-4 py-3 text-base"
                  placeholder="+1234567890"
                  placeholderTextColor="#71717a"
                  keyboardType="phone-pad"
                  autoCapitalize="none"
                  value={form.phone}
                  onChangeText={(value) => setField('phone', value)}
                  editable={!loading && !qrLoading}
                />

                {error ? <Text className="text-red-400 text-sm mt-3">{error}</Text> : null}

                <PrimaryButton label="Send code" onPress={handleSendCode} loading={loading} />
                <PrimaryButton
                  label="Login via QR Code"
                  onPress={handleStartQr}
                  loading={qrLoading}
                  variant="secondary"
                />
              </>
            ) : null}

            {step === 1 ? (
              <>
                <Text className="text-white text-lg font-semibold">Enter verification code</Text>
                <Text className="text-zinc-400 text-sm mt-1 mb-4">Code sent to {maskPhone(form.phone)}</Text>

                <Text className="text-zinc-400 text-sm mb-1.5">Code</Text>
                <TextInput
                  className="bg-zinc-800 border border-zinc-700 text-white rounded-xl px-4 py-3 text-lg text-center tracking-widest"
                  placeholder="_ _ _ _ _"
                  placeholderTextColor="#71717a"
                  keyboardType="number-pad"
                  value={form.code}
                  onChangeText={(value) => setField('code', value)}
                  editable={!loading}
                  autoFocus
                />

                {error ? <Text className="text-red-400 text-sm mt-3">{error}</Text> : null}

                <PrimaryButton label="Verify" onPress={handleVerifyCode} loading={loading} />
              </>
            ) : null}

            {step === 2 ? (
              <>
                <Text className="text-white text-lg font-semibold">Two-factor authentication</Text>
                <Text className="text-zinc-400 text-sm mt-1 mb-4">
                  Enter your Telegram 2FA password to continue.
                </Text>

                <Text className="text-zinc-400 text-sm mb-1.5">Password</Text>
                <TextInput
                  className="bg-zinc-800 border border-zinc-700 text-white rounded-xl px-4 py-3 text-base"
                  placeholder="Your 2FA password"
                  placeholderTextColor="#71717a"
                  secureTextEntry
                  value={form.password}
                  onChangeText={(value) => setField('password', value)}
                  editable={!loading}
                  autoFocus
                />

                {error ? <Text className="text-red-400 text-sm mt-3">{error}</Text> : null}

                <PrimaryButton label="Verify password" onPress={handle2FA} loading={loading} />
              </>
            ) : null}

            {step === 3 ? (
              <>
                <Text className="text-white text-lg font-semibold">Scan with Telegram</Text>
                <Text className="text-zinc-400 text-sm mt-1 mb-4">
                  Open Telegram on your phone, go to Settings → Devices, and scan this QR code.
                </Text>

                <View className="items-center justify-center bg-white rounded-2xl p-4">
                  {qrImageUrl ? (
                    <Image
                      source={{ uri: qrImageUrl }}
                      style={{
                        width: 220,
                        height: 220,
                        opacity: qrStatus === 'expired' || qrStatus === 'error' ? 0.3 : 1,
                      }}
                      resizeMode="contain"
                    />
                  ) : (
                    <View style={{ width: 220, height: 220 }} className="items-center justify-center">
                      <ActivityIndicator color="#09090b" />
                    </View>
                  )}
                </View>

                {qrStatus === 'pending' ? (
                  <View className="flex-row items-center justify-center mt-4">
                    <ActivityIndicator size="small" color="#00FF66" />
                    <Text className="text-zinc-400 text-sm ml-2">Waiting for scan…</Text>
                  </View>
                ) : null}

                {qrStatus === 'expired' || qrStatus === 'error' ? (
                  <PrimaryButton label="Generate new QR" onPress={handleStartQr} loading={qrLoading} />
                ) : null}

                {error ? <Text className="text-red-400 text-sm mt-3 text-center">{error}</Text> : null}
              </>
            ) : null}
          </View>

          <View className="flex-row items-start bg-zinc-900/60 border border-zinc-800 rounded-xl p-3 mt-4">
            <Ionicons name="shield-checkmark" size={16} color="#00FF66" />
            <Text className="text-zinc-400 text-xs ml-2 flex-1">
              Your files are securely stored in your personal Telegram Saved Messages. We do not store
              your files on our servers.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
